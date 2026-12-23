/**
 * Task 4 — the shared interaction editor for the Sequence and Activity workspaces.
 * Each hook gives the option the editor engine takes (`editMessage` / `editInteraction`) and the
 * dialog to render, so the workspaces only add a few lines.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SequenceMessageEditRequest } from '../sequence/editor/svgEditor.js';
import {
  activityLibrary,
  activityNodeDefinition,
  countUsages,
  saveActivityNodeDefinition,
  saveSequenceMessageDefinition,
  sequenceLibrary,
  sequenceMessageDefinition,
  type ActivityDocLike,
  type ActivityNodeLike,
} from '../shared/interaction/diagrams';
import { InteractionEditor } from './InteractionEditor';
import { definitionFromDraft, draftFromDefinition } from './interactionDraft';
import type { ActivityInteractionDefinition } from '../activity/semanticDocument';

// ---------------------------------------------------------------------------------------------
// Sequence Diagram
// ---------------------------------------------------------------------------------------------

/** `active`: the workspace is the visible one; the dialog closes when it is not. */
export function useSequenceInteractionEditor(active = true): {
  editMessage: (request: SequenceMessageEditRequest) => void;
  close: () => void;
  dialog: ReactNode;
} {
  const [request, setRequest] = useState<SequenceMessageEditRequest | null>(null);
  const editMessage = useCallback((next: SequenceMessageEditRequest) => setRequest(next), []);
  const close = useCallback(() => setRequest(null), []);
  useEffect(() => {
    if (!active) setRequest(null);
  }, [active]);

  const view = useMemo(() => {
    if (!request) return null;
    const { model } = request;
    const message = model.messages.find((m) => m.id === request.messageId);
    if (!message) return null;
    return {
      message,
      definition: sequenceMessageDefinition(model, message),
      library: sequenceLibrary(model),
      usages: countUsages(model.messages.map((m) => m.interaction)),
      participants: model.lifelines.map((l) => ({ id: l.id, label: l.label })),
    };
  }, [request]);

  const dialog =
    request && view ? (
      <InteractionEditor
        diagram="sd"
        idRequired
        elementLabel={`Message ${view.message.id}`}
        definition={view.definition}
        library={view.library}
        usages={view.usages}
        participants={view.participants}
        onClose={() => setRequest(null)}
        onDelete={request.remove}
        onSave={(definition) => request.commit(saveSequenceMessageDefinition(request.model, view.message.id, definition))}
      />
    ) : null;

  return { editMessage, close, dialog };
}

// ---------------------------------------------------------------------------------------------
// Activity Diagram
// ---------------------------------------------------------------------------------------------

/** What the AD editor (public/activity-lib/editor.js) passes to `options.editInteraction`. */
export interface ActivityInteractionEditRequest {
  nodeId: string;
  /** Current document for reading the selected node and its definitions. */
  doc: ActivityDocLike;
  /** Prepare a private legacy candidate for unsupported changes. */
  prepareDraft(): { doc: ActivityDocLike; updateNode(id: string, props: Partial<ActivityNodeLike>): void };
  /** Re-render and report the change after the edit. */
  commit(doc: ActivityDocLike): void;
  /** False once another diagram was loaded (or the editor was destroyed) after the dialog opened. */
  isCurrent(): boolean;
  semanticDefinitions?: readonly ActivityInteractionDefinition[];
  renameShared?(name: string): void;
}

/** `active`: the workspace is the visible one; the dialog closes when it is not. */
export function useActivityInteractionEditor(active = true): {
  editInteraction: (request: ActivityInteractionEditRequest) => void;
  close: () => void;
  dialog: ReactNode;
} {
  const [request, setRequest] = useState<ActivityInteractionEditRequest | null>(null);
  const editInteraction = useCallback((next: ActivityInteractionEditRequest) => setRequest(next), []);
  const close = useCallback(() => setRequest(null), []);
  useEffect(() => {
    if (!active) setRequest(null);
  }, [active]);

  const view = useMemo(() => {
    if (!request) return null;
    const node = request.doc.nodes.find((n) => n.id === request.nodeId);
    if (!node) return null;
    const definition = activityNodeDefinition(request.doc, node);
    const library = activityLibrary(request.doc);
    for (const item of request.semanticDefinitions ?? []) {
      library[item.id] = { ...library[item.id], id: item.id, name: item.name ?? item.id };
    }
    if (request.renameShared) definition.name = library[definition.id].name;
    return {
      node,
      // An unlinked node opens with an empty id: saving it then edits only this node.
      definition: node.interaction ? definition : { ...definition, id: '' },
      library,
      usages: countUsages(request.doc.nodes.map((n) => n.interaction)),
    };
  }, [request]);

  const dialog =
    request && view ? (
      <InteractionEditor
        diagram="ad"
        elementLabel={`${typeof view.node.type === 'string' ? view.node.type : 'node'} ${view.node.id}`}
        definition={view.definition}
        library={view.library}
        usages={view.usages}
        onClose={() => setRequest(null)}
        onSave={(definition) => {
          // A dialog opened on a diagram that has since been replaced must not write into it.
          if (!request.isCurrent()) return;
          if (request.renameShared) {
            const { name: _previous, ...baseline } = definitionFromDraft(view.definition, draftFromDefinition(view.definition), 'ad');
            const { name, ...otherFields } = definition;
            if (JSON.stringify(otherFields) === JSON.stringify(baseline)) {
              request.renameShared(name ?? '');
              return;
            }
          }
          const draft = request.prepareDraft();
          saveActivityNodeDefinition(draft.doc, request.nodeId, definition, draft.updateNode);
          request.commit(draft.doc);
        }}
      />
    ) : null;
  // The Activity editor's root is managed by its own script: keep the dialog outside it.
  return { editInteraction, close, dialog: dialog && typeof document !== 'undefined' ? createPortal(dialog, document.body) : null };
}
