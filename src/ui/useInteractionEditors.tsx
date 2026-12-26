/**
 * Task 4 — the shared interaction editor for the Sequence and Activity workspaces.
 * Each hook gives the option the editor engine takes (`editMessage` / `editInteraction`) and the
 * dialog to render, so the workspaces only add a few lines.
 */
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SequenceMessageEditRequest } from '../sequence/editor/svgEditor.js';
import { interactionEditorDefinition, saveInteractionDefinition, saveMessageUse } from '../sequence/features/interaction/editing';
import { interactionEntry } from '../sequence/features/interaction/model';
import {
  activityLibrary,
  activityNodeDefinition,
  countUsages,
  saveActivityNodeDefinition,
  sequenceLibrary,
  type ActivityDocLike,
  type ActivityNodeLike,
} from '../shared/interaction/diagrams';
import { InteractionEditor } from './InteractionEditor';
import { SharedLibraryContext } from './sharedLibraryContext';
import { sequenceLibraryLink, updateLibraryFromSequence } from '../sequence/features/interaction/libraryEditing';
import { definitionFromDraft, draftFromDefinition } from './interactionDraft';
import type { ActivitySemanticDocument } from '../activity/semanticDocument';
import { actionInput, type ActionInput } from '../activity/semanticActionParameters';

// ---------------------------------------------------------------------------------------------
// Sequence Diagram
// ---------------------------------------------------------------------------------------------

/** `active`: the workspace is the visible one; the dialog closes when it is not. */
export function useSequenceInteractionEditor(active = true): {
  editMessage: (request: SequenceMessageEditRequest) => void;
  close: () => void;
  dialog: ReactNode;
} {
  const shared = useContext(SharedLibraryContext);
  const [request, setRequest] = useState<SequenceMessageEditRequest | null>(null);
  const [scope, setScope] = useState<'use' | 'definition'>('use');
  const editMessage = useCallback((next: SequenceMessageEditRequest) => {
    setScope(next.creating ? 'definition' : 'use');
    setRequest(next);
  }, []);
  const close = useCallback(() => setRequest(null), []);
  useEffect(() => {
    if (!active) setRequest(null);
  }, [active]);

  const view = useMemo(() => {
    if (!request) return null;
    const { model } = request;
    const message = model.messages.find((m) => m.id === request.messageId);
    if (!message) return null;
    const library = Object.fromEntries(Object.entries(sequenceLibrary(model)).map(([id, definition]) => {
      const entry = interactionEntry(model, id);
      return [id, { ...definition,
        arguments: Array.isArray(entry.arguments) ? entry.arguments as string[] : undefined,
        returnValue: typeof entry.returnValue === 'string' ? entry.returnValue : undefined,
      }];
    }));
    return {
      message,
      definition: interactionEditorDefinition(model, message, scope),
      library,
      usages: countUsages(model.messages.map((m) => m.interaction)),
      participants: model.lifelines.map((l) => ({ id: l.id, label: l.label })),
    };
  }, [request, scope]);

  const dialog =
    request && view ? (
      <InteractionEditor
        key={scope}
        diagram="sd" elementId={view.message.id} diagramId={request.model.diagramId}
        idRequired
        sequenceScope={{ value: scope, change: request.creating ? undefined : setScope }}
        elementLabel={request.creating ? 'New UML message' : `Message ${view.message.id}`}
        definition={view.definition}
        library={view.library}
        usages={view.usages}
        participants={view.participants}
        onClose={() => setRequest(null)}
        managedSequenceSite={Boolean(view.message.siteId && sequenceLibraryLink(request.model))}
        onDelete={request.remove}
        onSave={(definition) => {
          const localSite = definition.extra?.librarySiteId && !sequenceLibraryLink(request.model) && !request.creating;
          const save = scope === 'use' || localSite ? saveMessageUse : saveInteractionDefinition;
          const next = save(request.model, view.message.id, definition);
          const link = sequenceLibraryLink(request.model);
          if (link && view.message.siteId && shared?.library.libraryId !== link.libraryId) throw new Error("Load the matching Process/Interaction Library before changing a linked use.");
          const library = link && view.message.siteId && shared
            ? updateLibraryFromSequence(shared.library, request.model, view.message.id, definition, scope) : null;
          if (library && next.meta) {
            next.meta.source = String(library.processes.find(row => row.id === link!.processId)!.expression);
          }
          if (!request.commit(next)) throw Error('Sequence edit was not committed.');
          if (library) shared!.onChange(library);
        }}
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
  semanticDocument?: ActivitySemanticDocument;
  saveAction?(value: ActionInput): void;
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
    for (const item of request.semanticDocument?.interactions ?? []) {
      library[item.id] = { ...library[item.id], ...item, name: item.name ?? item.id };
    }
    const input = request.semanticDocument && actionInput(request.semanticDocument, request.nodeId);
    if (input) {
      const shared = input.definition;
      Object.assign(definition, {
        id: shared.id, name: shared.name ?? shared.id, operation: shared.operation, signature: shared.signature,
        behavior: shared.behavior, arguments: input.arguments, returnValue: input.returnValue, guard: input.guard,
      });
    }
    return {
      node, input,
      // An unlinked node opens with an empty id: saving it then edits only this node.
      definition: node.interaction ? definition : { ...definition, id: '' },
      library,
      usages: countUsages(request.doc.nodes.map((n) => n.interaction)),
    };
  }, [request]);

  const dialog =
    request && view ? (
      <InteractionEditor
        diagram="ad" elementId={view.node.id}
        actionUsage={view.input && { hasEntry: !!view.input.edgeId }}
        elementLabel={`${typeof view.node.type === 'string' ? view.node.type : 'node'} ${view.node.id}`}
        definition={view.definition}
        library={view.library}
        usages={view.usages}
        onClose={() => setRequest(null)}
        onSave={(definition) => {
          // A dialog opened on a diagram that has since been replaced must not write into it.
          if (!request.isCurrent()) throw Error('The Activity diagram has changed.');
          if (typeof definition.extra?.librarySiteId === 'string' && request.saveAction && view.input) {
            request.saveAction({ ...definition, librarySiteId: definition.extra.librarySiteId });
            return;
          }
          if (definition.extra?.librarySiteId) {
            const draft = request.prepareDraft();
            saveActivityNodeDefinition(draft.doc, request.nodeId, definition, draft.updateNode);
            request.commit(draft.doc);
            return;
          }
          if (request.saveAction && view.input) {
            const baseline = definitionFromDraft(view.definition, draftFromDefinition(view.definition), 'ad');
            const supported = ['name', 'operation', 'signature', 'behavior', 'arguments', 'returnValue', 'guard'];
            const changed = Object.keys({ ...baseline, ...definition }).filter(key =>
              JSON.stringify(baseline[key as keyof typeof baseline]) !== JSON.stringify(definition[key as keyof typeof definition]));
            if (changed.every(key => supported.includes(key))) {
              if (!changed.length) return;
              request.saveAction({ ...definition, name: definition.name ?? '',
                arguments: changed.includes('arguments') ? definition.arguments : view.input.arguments });
              return;
            }
            // The legacy adapter writes a shared entry. Never pass it the selected usage's values.
            if (changed.some(key => ['guard', 'arguments', 'returnValue'].includes(key))) {
              throw Error('Save local arguments, return value and guard separately from changes to other interaction fields.');
            }
            const original = activityLibrary(request.doc)[definition.id];
            definition = { ...definition, guard: original?.guard,
              arguments: original?.arguments, returnValue: original?.returnValue };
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
