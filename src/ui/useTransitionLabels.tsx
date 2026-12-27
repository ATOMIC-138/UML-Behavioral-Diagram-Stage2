/**
 * Group L transition labels in the State Machine workspace
 * (shibawei0115/dynamic-sequence-diagrams, branch feat/merged-transition-label @ d92c82c).
 *
 * Everything the feature needs at the UI level lives here so StateMachineWorkspace only adds a few
 * hook lines: the label toolbar, the label right-click menu (own state, styled like the existing
 * `.context-menu`), double-click to edit, dragging a label along its transition, and the dialogs.
 * It uses only the public API of useDiagramInteraction, so that shared hook is unchanged.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { drawEdges } from '../editor/geometry';
import { projectToPolyline } from '../editor/transitionLabelGeometry';
import type { useDiagramInteraction } from '../editor/useDiagramInteraction';
import { updateNode } from '../editor/editorActions';
import { triggerLabels } from '../shared/libraries/condition';
import { reconcileHierarchyEdit } from '../model/hierarchyMetadata';
import {
  DEFAULT_LABEL_ANCHOR,
  DEFAULT_LABEL_STYLE,
  getAvailableBehaviorModes,
  getEffectiveBehaviorMode,
  resolveInteraction,
  syncInteractionWithUml,
} from '../model/interactionLabel';
import type { Point, StateMachineDocument, TransitionEdge, VisibleEdge } from '../types/graph';
import type { BehaviorRepresentationKind, LabelLineBreak, LabelStyle } from '../types/transitionLabel';
import {
  applyStateMachineDefinition,
  countUsages,
  stateMachineLibrary,
  stateMachineTransitionAdapter,
  transitionDefinition,
} from '../shared/interaction/diagrams';
import { ownedValues } from '../shared/interaction/share';
import type { InteractionDefinition } from '../shared/interaction/types';
import { InteractionEditor } from './InteractionEditor';
import { BehaviorContextMenu } from './BehaviorContextMenu';
import { LabelFormatPopover } from './LabelFormatPopover';
import './transitionLabels.css';

type Editor = ReturnType<typeof useDiagramInteraction>;
type SetDoc = (update: (prev: StateMachineDocument | null) => StateMachineDocument | null) => void;

const DRAG_THRESHOLD = 3;

export const BEHAVIOR_MODE_LABELS: Record<BehaviorRepresentationKind, string> = {
  name: 'Interaction Name（互動名稱）',
  signature: 'Operation Signature（操作簽章）',
  paRef: 'Process Algebra Reference（PA 參照）',
  paExpression: 'Process Algebra Expression（PA 運算式）',
};

export interface TransitionLabelsOptions {
  doc: StateMachineDocument | null;
  setDoc: SetDoc;
  editor: Editor;
  notify: (message: string) => void;
  /** True while a hierarchy is being modified (FO): label editing is locked like every other edit. */
  isModifying: boolean;
  onRename: (edgeId: string, name: string) => void;
  onOpenReference: (name: string) => void;
}

export interface TransitionLabels {
  /** Pass to <DiagramCanvas handlers>: the editor's handlers plus the label handlers. */
  canvasHandlers: Editor['handlers'];
  /** Close the label dialogs and menu (call when another document is opened). */
  reset(): void;
  /** Render inside the canvas section: label toolbar and label right-click menu. */
  canvasOverlay: ReactNode;
  /** Render once at the end of the workspace: edit / format dialogs. */
  dialogs: ReactNode;
}

export function useTransitionLabels({ doc, setDoc, editor, notify, isModifying, onOpenReference, onRename }: TransitionLabelsOptions): TransitionLabels {
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [formattingEdgeId, setFormattingEdgeId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; edgeId: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [behaviorOpen, setBehaviorOpen] = useState(false);
  const drag = useRef<(() => void) | null>(null);

  const reset = useCallback(() => {
    setEditingEdgeId(null);
    setFormattingEdgeId(null);
    setMenu(null);
  }, []);

  // Same path as every other editor change, so hierarchy metadata stays consistent (FO).
  const updateEdge = useCallback(
    (edgeId: string, updater: (edge: TransitionEdge) => TransitionEdge) => {
      setDoc((prev) =>
        prev ? reconcileHierarchyEdit(prev, { ...prev, edges: prev.edges.map((e) => (e.id === edgeId ? updater(e) : e)) }) : prev,
      );
    },
    [setDoc],
  );

  // --- the label menu closes on any other click, right-click or Escape -----------------------
  useEffect(() => {
    if (!menu) return;
    const close = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMenu(null);
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  useEffect(() => () => drag.current?.(), []);

  // Inspector edits change triggers / guard / effect: bring the interaction in line before paint,
  // so the canvas, print/PDF output and the saved file all agree with the Inspector.
  useLayoutEffect(() => {
    if (!doc || !doc.edges.some((e) => syncInteractionWithUml(e) !== e)) return;
    setDoc((prev) => (prev ? { ...prev, edges: prev.edges.map((e) => syncInteractionWithUml(e)) } : prev));
  }, [doc, setDoc]);

  // Every way of opening another document (and Escape) clears the selection: close the label UI too.
  useEffect(() => {
    if (!editor.selection) reset();
  }, [editor.selection, reset]);

  const canEdit = editor.mode === 'select' && !isModifying && doc !== null;

  // --- edits -----------------------------------------------------------------------------------
  // Saved from the shared interaction editor (Task 4): the definition goes to the document's interaction
  // library and to every transition / state that uses it; an empty id edits this transition only.
  const saveInteraction = (edgeId: string, definition: InteractionDefinition) => {
    setDoc((prev) => {
      if (!prev) return prev;
      const edge = prev.edges.find((e) => e.id === edgeId);
      if (!edge) return prev;
      const label = definition.smd?.smdName || definition.name || edge.label;
      let next: StateMachineDocument;
      if ((definition.extra?.attributes as Record<string,unknown> | undefined)?.librarySiteId) {
        const values = ownedValues(stateMachineTransitionAdapter, definition);
        const updated = { ...stateMachineTransitionAdapter.write(edge, values), label,
          sourceInteractionId: definition.id || undefined };
        if (edge.triggerEvents && JSON.stringify(triggerLabels(edge.triggerEvents)) !== JSON.stringify(definition.smd?.triggers ?? [])) {
          delete updated.triggerEvents;
        }
        next = { ...prev, edges: prev.edges.map(e => e.id === edgeId ? updated : e) };
      } else if (definition.id) {
        const linked = prev.edges.map((e) => (e.id === edgeId ? { ...e, sourceInteractionId: definition.id, label } : e));
        // States of the same interaction are renamed through the editor's own update, so they are resized to fit.
        next = applyStateMachineDefinition({ ...prev, edges: linked }, definition, (d, id, label) => updateNode(d, id, { label }));
      } else {
        const { sourceInteractionId: _unlinked, ...own } = edge;
        const values = ownedValues(stateMachineTransitionAdapter, definition);
        const updated = { ...stateMachineTransitionAdapter.write(own, values), label };
        next = { ...prev, edges: prev.edges.map((e) => (e.id === edgeId ? updated : e)) };
      }
      return reconcileHierarchyEdit(prev, next);
    });
    notify(`Updated the interaction of transition ${edgeId}${definition.id ? ` (shared interaction ${definition.id})` : ''}.（已更新轉移互動）`);
  };

  const changeBehaviorMode = (edgeId: string, mode: BehaviorRepresentationKind) => {
    updateEdge(edgeId, (edge) => ({ ...edge, labelDisplayMode: mode }));
    notify(`Transition ${edgeId} now shows: ${BEHAVIOR_MODE_LABELS[mode]}.（已切換行為顯示）`);
  };

  const changeStyle = (edgeId: string, next: LabelStyle) =>
    updateEdge(edgeId, (edge) => ({ ...edge, labelStyle: { ...DEFAULT_LABEL_STYLE, ...next } }));

  const changeLineBreaks = (edgeId: string, breaks: LabelLineBreak[] | undefined) =>
    updateEdge(edgeId, (edge) => {
      const { labelLineBreaks: _previous, ...rest } = edge;
      // "Auto" removes the field, but keeps the edge on the Group L renderer.
      return breaks ? { ...rest, labelLineBreaks: breaks } : { ...rest, labelStyle: rest.labelStyle ?? {} };
    });

  const resetPosition = (edgeId: string) => {
    updateEdge(edgeId, (edge) => {
      const { labelOffset: _dropped, ...rest } = edge;
      return { ...rest, labelAnchor: { ...DEFAULT_LABEL_ANCHOR } };
    });
    notify(`Reset the label position of transition ${edgeId}.（已重設標籤位置）`);
  };

  const openProcessAlgebra = (edge: TransitionEdge) => {
    const b = resolveInteraction(edge).behavior;
    if (b.paRef?.trim()) { onOpenReference(b.paRef.trim()); return; }
    const target = b.paExpression?.trim();
    notify(
      target
        ? `Process algebra target: ${target}. The PA editor is not integrated yet; the reference / expression is kept.（PA 編輯器尚未整合，已保留參照／運算式）`
        : `Transition ${edge.id} has no PA reference / expression; use Edit Interaction first.（尚未設定 PA 參照／運算式，請先編輯互動）`,
    );
  };

  // --- canvas handlers -------------------------------------------------------------------------
  const startDrag = (event: PointerEvent, edge: VisibleEdge, center: Point) => {
    if (event.button !== 0 || !canEdit || !doc || edge.isPeripheral || (edge.coordinateScale ?? 1) !== 1) return;
    event.stopPropagation();
    editor.dismissMenu();
    setMenu(null);
    editor.setSelection({ type: 'edge', id: edge.id, waypoint: null });
    const points = drawEdges(editor.graph).find((item) => item.edge.id === edge.id)?.points;
    // A redirected edge is drawn on a temporary path; an anchor on it would be lost on Expand.
    if (!points || edge.isRedirected) return;
    const start = { x: event.clientX, y: event.clientY };
    const scale = editor.viewport.scale;
    const base = doc;
    let moved = false;
    const move = (e: globalThis.PointerEvent) => {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      moved = true;
      const labelAnchor = projectToPolyline(points, { x: center.x + dx / scale, y: center.y + dy / scale });
      setDoc(() => ({ ...base, edges: base.edges.map((e2) => (e2.id === edge.id ? { ...e2, labelAnchor } : e2)) }));
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      drag.current = null;
    };
    drag.current?.();
    drag.current = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  const openMenu = (event: MouseEvent, edge: VisibleEdge) => {
    event.preventDefault();
    event.stopPropagation();
    if (!canEdit || edge.isPeripheral) return;
    const rect = editor.svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    editor.dismissMenu();
    editor.setSelection({ type: 'edge', id: edge.id, waypoint: null });
    setBehaviorOpen(false);
    setMenu({ x: event.clientX - rect.left, y: event.clientY - rect.top, edgeId: edge.id });
  };

  const canvasHandlers = useMemo<Editor['handlers']>(
    () => ({
      ...editor.handlers,
      onLabelPointerDown: startDrag,
      onLabelDoubleClick: (event, edge) => {
        event.stopPropagation();
        if (canEdit && !edge.isPeripheral) setEditingEdgeId(edge.id);
      },
      onLabelContextMenu: openMenu,
    }),
    // startDrag / openMenu read the latest props through this render's closure.
    [editor.handlers, editor.graph, editor.viewport, editor.mode, doc, isModifying],
  );

  // --- what the workspace renders --------------------------------------------------------------
  const selected =
    doc && editor.selection?.type === 'edge' ? (doc.edges.find((e) => e.id === editor.selection!.id) ?? null) : null;
  const selectedModes = selected ? getAvailableBehaviorModes(resolveInteraction(selected)) : [];
  const menuEdge = menu && doc ? (doc.edges.find((e) => e.id === menu.edgeId) ?? null) : null;
  const menuModes = menuEdge ? getAvailableBehaviorModes(resolveInteraction(menuEdge)) : [];
  const run = (action: () => void) => {
    setMenu(null);
    action();
  };

  const canvasOverlay = (
    <>
      {selected && !isModifying && (
        <div className="label-inspector-bar" role="region" aria-label="Transition Label Controls">
          <strong>Transition {selected.id}：</strong>
          <button type="button" onClick={() => setEditingEdgeId(selected.id)}>Edit Interaction（編輯互動）</button>
          <button type="button" onClick={() => setFormattingEdgeId(selected.id)}>Format Label（字型與排版）</button>
          <button type="button" onClick={() => resetPosition(selected.id)}>Reset Position（重設標籤位置）</button>
          {selectedModes.length > 1 && (
            <label className="inline-select">
              Show behavior（顯示行為）:
              <select
                value={getEffectiveBehaviorMode(selected)}
                onChange={(e) => changeBehaviorMode(selected.id, e.target.value as BehaviorRepresentationKind)}
              >
                {selectedModes.map((m) => (
                  <option key={m} value={m}>
                    {BEHAVIOR_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {menu && menuEdge && (
        <div
          ref={menuRef}
          className="context-menu label-context-menu"
          role="menu"
          aria-label="Transition Label"
          style={{ left: `min(${menu.x}px, calc(100% - 240px))`, top: `min(${menu.y}px, calc(100% - 230px))` }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <button type="button" role="menuitem" aria-expanded={behaviorOpen} onClick={() => setBehaviorOpen(value => !value)}>
            Behavior
          </button>
          {behaviorOpen && <BehaviorContextMenu embedded key={menuEdge.id} edge={menuEdge} onRename={onRename}
            onClose={() => setMenu(null)} onOpenReference={name => run(() => onOpenReference(name))} />}
          <button type="button" role="menuitem" onClick={() => run(() => setEditingEdgeId(menuEdge.id))}>
            Edit Interaction（編輯互動）…
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => setFormattingEdgeId(menuEdge.id))}>
            Format / Line Breaks（字型、排版與換行）…
          </button>
          {menuModes.length > 1 && (
            <>
              <div className="context-menu-heading">Show Behavior As</div>
              {menuModes.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="menuitemradio"
                  aria-checked={getEffectiveBehaviorMode(menuEdge) === m}
                  onClick={() => run(() => changeBehaviorMode(menuEdge.id, m))}
                >
                  {getEffectiveBehaviorMode(menuEdge) === m ? '● ' : '○ '}
                  {BEHAVIOR_MODE_LABELS[m]}
                </button>
              ))}
            </>
          )}
          <div className="context-menu-divider" role="separator" />
          <button type="button" role="menuitem" onClick={() => run(() => resetPosition(menuEdge.id))}>
            Reset Position（重設標籤位置）
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => openProcessAlgebra(menuEdge))}>
            Open Process Algebra
          </button>
        </div>
      )}
    </>
  );

  const editingEdge = doc && editingEdgeId ? doc.edges.find((e) => e.id === editingEdgeId) : undefined;
  const library = useMemo(() => (doc ? stateMachineLibrary(doc) : {}), [doc]);
  const usages = useMemo(
    () => countUsages([...(doc?.edges ?? []).map((e) => e.sourceInteractionId), ...(doc?.nodes ?? []).map((n) => n.interaction)]),
    [doc],
  );
  // Only recomputed when another transition is opened, so typing in the dialog is not reset.
  const editingDefinition = useMemo(
    () => {
      if (!doc || !editingEdge) return null;
      const definition = transitionDefinition(doc, editingEdge);
      if (editingEdge.triggerEvents?.length) {
        definition.smd = { ...definition.smd, triggers: triggerLabels(editingEdge.triggerEvents) };
      }
      // An unlinked transition opens with an empty id: saving it then edits only this transition.
      return editingEdge.sourceInteractionId ? definition : { ...definition, id: '' };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editingEdgeId],
  );
  const formattingEdge = doc && formattingEdgeId ? (doc.edges.find((e) => e.id === formattingEdgeId) ?? null) : null;

  const dialogs = (
    <div className="sm-transition-label-ui">
      <InteractionEditor
        diagram="smd" typedEvents={editingEdge?.triggerEvents} elementId={editingEdge?.id} diagramId={typeof doc?.metadata?.modelId === 'string' ? doc.metadata.modelId : undefined}
        elementLabel={editingEdge ? `Transition ${editingEdge.id}` : ''}
        definition={editingDefinition}
        library={library}
        usages={usages}
        onClose={() => setEditingEdgeId(null)}
        onSave={(definition) => editingEdge && saveInteraction(editingEdge.id, definition)}
        onOpenProcessAlgebra={(target) => notify(`Process algebra target: ${target}. The PA editor is not integrated yet; the reference / expression is kept.（PA 編輯器尚未整合，已保留參照／運算式）`)}
      />
      <LabelFormatPopover
        edge={formattingEdge}
        onClose={() => setFormattingEdgeId(null)}
        onChangeStyle={changeStyle}
        onChangeLineBreaks={changeLineBreaks}
      />
    </div>
  );

  return { canvasHandlers, reset, canvasOverlay, dialogs };
}
