/**
 * Pointer, keyboard and menu behaviour of the canvas. All document changes go
 * through `backend` or ./editorActions; nothing here ever runs a layout.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { LayoutDirection, Point, StateMachineDocument, VisibleGraph } from '../types/graph';
import { indexSmdHierarchy, smdHierarchyId, smdMemberId } from '../shared/hierarchy/adapters/smd/model';
import { restoreSmdCollapseDefaults, smdViewAdapter } from '../shared/hierarchy/adapters/smd/view';
import { readScope, restoreScope, scopeDefaults, visibleBranch } from '../shared/hierarchy/adapters/smd/scope';
import type { HierarchyViewState } from '../shared/hierarchy/contracts/view';
import type { CreateHierarchyRequest } from '../types/hierarchy';
import { createHierarchyModel, regionValidation } from '../model';
import { createHierarchyFromMenu } from './hierarchyCreation';
import type { useHierarchyModification } from './useHierarchyModification';
import { backend } from './backend';
import type { CanvasHandlers } from './DiagramCanvas';
import {
  countContents,
  createComposite,
  createTransition,
  createVertex,
  deleteElement,
  dragNode,
  insertAt,
  removeAt,
  replaceAt,
  type ElementChoice,
  type ElementKind,
} from './editorActions';
import { drawEdges, fitViewport, nearestSegmentIndex, screenToWorld, zoomAt, type Box, type Viewport } from './geometry';
import { drawnBoxes } from './UmlShapes';
import { pointerDelta, registerEditorKeyboard, selectionIdentity, translateViewport } from './graphicalEditingServices';

export type Mode = 'select' | 'add-state' | 'add-transition';

export type Selection =
  | { type: 'node'; id: string }
  | { type: 'edge'; id: string; waypoint: number | null }
  | { type: 'region'; id: string };

export type ContextMenu =
  | { x: number; y: number; target: 'edge'; edgeId: string }
  | { x: number; y: number; target: 'state'; stateId: string }
  | { x: number; y: number; target: 'region'; regionId: string; outputRegionId: string; collapse: boolean };

export type MenuAction = 'rooted' | 'enclosing' | 'nested' | 'modify' | 'accept' | 'reject' | 'collapse' | 'expand' | 'focus';

export const hierarchyModel = createHierarchyModel(regionValidation);

// `start` is in client coordinates. Edits are applied to the document captured
// when the drag began, so intermediate positions leave no trace.
type Drag = { start: Point; view: Viewport; moved: boolean } & (
  /** A pan that never moves was a click, which selects `clickedRegion`. */
  | { kind: 'pan'; clickedRegion?: string }
  | { kind: 'node'; id: string; origin: Point; doc: StateMachineDocument; nativeDoc: StateMachineDocument }
  | { kind: 'region-circle'; id: string; origin: Point; doc: StateMachineDocument; nativeDoc: StateMachineDocument }
  | { kind: 'waypoint'; edgeId: string; index: number; waypoints: Point[]; doc: StateMachineDocument }
);

const DRAG_THRESHOLD = 3;
const EMPTY_GRAPH: VisibleGraph = { nodes: [], edges: [], regions: [] };
const SHOW_MARGIN = 24;

/** Pan, without zooming, so that the middle of `box` is on a canvas of this size. */
export function showBox(view: Viewport, box: Box, width: number, height: number): Viewport {
  const x = (box.x + box.width / 2) * view.scale + view.x;
  const y = (box.y + box.height / 2) * view.scale + view.y;
  const onCanvas = x > SHOW_MARGIN && x < width - SHOW_MARGIN && y > SHOW_MARGIN && y < height - SHOW_MARGIN;
  return onCanvas ? view : { ...view, x: view.x + width / 2 - x, y: view.y + height / 2 - y };
}

/** Where on the diagram a selection is drawn. */
function selectionBox(graph: VisibleGraph, selection: Selection): Box | undefined {
  const identity = selectionIdentity(selection);
  if (identity?.kind !== 'edge') {
    return [...graph.nodes, ...graph.regions].find((item) => item.id === identity?.id);
  }
  const points = drawEdges(graph).find((item) => item.edge.id === identity.id)?.points;
  if (!points) return undefined;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function useDiagramInteraction(
  doc: StateMachineDocument | null,
  setDoc: (doc: StateMachineDocument) => void,
  notify: (message: string) => void,
  view: HierarchyViewState,
  setView: Dispatch<SetStateAction<HierarchyViewState>>,
  direction: LayoutDirection = 'LR',
  isActive = true,
  modification?: ReturnType<typeof useHierarchyModification>,
) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const draggingDocRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, scale: 1 });
  const [mode, setModeState] = useState<Mode>('select');
  const [pendingSource, setPendingSource] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [menu, setMenu] = useState<ContextMenu | null>(null);
  const [element, setElement] = useState<ElementChoice>('state');
  const index = useMemo(() => doc ? indexSmdHierarchy(doc) : null, [doc]);
  const queries = index?.ok ? index.value : null;
  const activeRegionId = modification?.activeRegionId ?? null;
  const isModifying = activeRegionId !== null;
  const displayView = useMemo(() => {
    if (!queries || !isModifying) return view;
    // A draft can change eligibility anywhere. Keep every candidate reachable until it ends.
    const expansion = Object.fromEntries([...queries.index.nodesById.keys()].map((id) => [id, true]));
    return { ...view, visibleRoot: null, expansion };
  }, [queries, isModifying, view]);
  const viewDocument = useMemo(() => doc ? smdViewAdapter.apply(doc, displayView) : null, [doc, displayView]);
  const graph = useMemo(() => viewDocument
    ? backend.projectVisibleGraph(visibleBranch(viewDocument, displayView.visibleRoot)) : EMPTY_GRAPH,
  [viewDocument, displayView.visibleRoot]);
  const visibleHierarchy = useMemo(() => doc ? smdViewAdapter.visibleHierarchy(doc, graph) : null, [doc, graph]);
  const reconcileHierarchyView = useCallback((state: HierarchyViewState) => {
    if (!doc) {
      const resetView = smdViewAdapter.expansion.reset(state);
      return resetView.currentId === null && resetView.selectedId === null
        ? resetView : { ...resetView, currentId: null, selectedId: null };
    }
    if (!queries || !visibleHierarchy) return state;
    const validRoot = state.visibleRoot == null || queries.index.nodesById.has(smdHierarchyId(state.visibleRoot));
    const reconciled = smdViewAdapter.expansion.reconcile(validRoot ? state : { ...state, visibleRoot: null }, queries);
    return smdViewAdapter.clearHiddenFocus(reconciled, visibleHierarchy, queries);
  }, [doc, queries, visibleHierarchy]);

  useEffect(() => {
    setView(reconcileHierarchyView);
  }, [reconcileHierarchyView, setView]);

  useEffect(() => {
    const visible = new Set([...graph.nodes, ...graph.regions].map(({ id }) => id));
    setSelection((current) => {
      if (!current) return current;
      if (current.type === 'edge') {
        const edge = graph.edges.find(({ id }) => id === current.id);
        if (!edge) return null;
        return edge.isRedirected && current.waypoint !== null ? { ...current, waypoint: null } : current;
      }
      if (!visible.has(current.id)) return null;
      const type = graph.regions.some(({ id }) => id === current.id) ? 'region' : 'node';
      return type === current.type ? current : { type, id: current.id };
    });
    setPendingSource((current) => current !== null && !visible.has(current) ? null : current);
    setMenu((current) => {
      if (!current) return current;
      if (current.target === 'edge') return graph.edges.some(({ id }) => id === current.edgeId) ? current : null;
      const target = current.target === 'state' ? current.stateId : current.outputRegionId;
      return visible.has(target) ? current : null;
    });
  }, [graph]);

  const applyViewEdit = useCallback((edited: StateMachineDocument) => {
    if (doc) setDoc(restoreSmdCollapseDefaults(doc, edited));
  }, [doc, setDoc]);

  const setMode = useCallback((next: Mode) => {
    setModeState(next);
    setPendingSource(null);
    setMenu(null);
  }, []);

  const reset = useCallback(() => {
    drag.current = null;
    draggingDocRef.current = false;
    setIsDragging(false);
    setMode('select');
    setSelection(null);
  }, [setMode]);

  const fitToView = useCallback((target: StateMachineDocument, targetView = view) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return false;
    setViewport(fitViewport(drawnBoxes(smdViewAdapter.project(target, targetView)), rect.width, rect.height));
    return true;
  }, [view]);

  const zoomBy = useCallback((factor: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    const anchor = rect ? { x: rect.width / 2, y: rect.height / 2 } : { x: 400, y: 300 };
    setMenu(null);
    setViewport((view) => zoomAt(view, anchor, factor));
  }, []);

  const deleteWaypoint = useCallback(
    (edgeId: string, index: number) => {
      const drawn = drawEdges(graph).find((item) => item.edge.id === edgeId);
      if (isModifying || !doc || !drawn || drawn.edge.isRedirected) return;
      setDoc(backend.updateEdgeWaypoints(doc, edgeId, removeAt(drawn.waypoints, index)));
      setSelection({ type: 'edge', id: edgeId, waypoint: null });
    },
    [doc, graph, isModifying, setDoc],
  );

  /** Delete an element. A region that still holds something is confirmed first: there is no undo. */
  const remove = useCallback(
    (kind: ElementKind, id: string) => {
      // A drag in progress would put the element back on the next pointer move.
      if (isModifying || !doc || drag.current) return;
      const region = kind === 'region' ? doc.regions.find((item) => item.id === id) : undefined;
      const inside = region ? countContents(doc, id) : 0;
      const question = `確定刪除「${region?.label || id}」及其中的 ${inside} 個項目嗎？`;
      if (inside > 0 && !window.confirm(question)) return;
      setDoc(deleteElement(doc, kind, id));
      setSelection(null);
      // A transition being drawn may have started at what is now gone.
      setMode('select');
      notify('已刪除。');
    },
    [doc, isModifying, setDoc, notify, setMode],
  );

  /** Select an element and make sure it can be seen: expand what hides it, pan to it. */
  const reveal = useCallback(
    (target: Selection) => {
      if (isModifying || !doc || !queries) return;
      const edge = target.type === 'edge' ? doc.edges.find((item) => item.id === target.id) : undefined;
      const ids = edge ? [edge.source, edge.target] : [target.id];
      let next = view.visibleRoot == null ? view : { ...view, visibleRoot: null };
      const fallback = next.visibleRoot === undefined ? smdViewAdapter.defaultFor(queries) : scopeDefaults(doc, next);
      const opened: string[] = [];
      for (const id of ids) {
        const hierarchyId = smdHierarchyId(id);
        const ancestors = queries.ancestors(queries.index.nodesById.has(hierarchyId) ? hierarchyId : smdMemberId(id));
        if (!ancestors.ok) continue;
        for (const ancestor of ancestors.value) {
          if (smdViewAdapter.expansion.isExpanded(next, ancestor, fallback)) continue;
          const toggled = smdViewAdapter.expansion.toggle(next, ancestor, queries, fallback);
          if (!toggled.ok) continue;
          next = toggled.value;
          const region = queries.index.nodesById.get(ancestor);
          if (region) opened.push(doc.regions.find(({ id: nativeId }) => nativeId === region.nativeId)?.label || region.nativeId);
        }
      }
      if (next !== view) setView(next);
      if (opened.length) {
        notify(`已展開「${opened.join('」「')}」以顯示目標。`);
      }
      setMode('select');
      setSelection(target);
      const rect = svgRef.current?.getBoundingClientRect();
      const box = selectionBox(smdViewAdapter.project(doc, next), target);
      if (rect && box) setViewport((previous) => showBox(previous, box, rect.width, rect.height));
    },
    [doc, queries, view, setView, isModifying, notify, setMode],
  );

  // Drags are tracked on window so they continue outside the canvas. (Pointer
  // capture would retarget the click/dblclick events that edges rely on.)
  useEffect(() => {
    const apply = (event: PointerEvent) => {
      const current = drag.current;
      if (!current) return;
      const { x: dx, y: dy } = pointerDelta(current.start, { x: event.clientX, y: event.clientY });
      if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      current.moved = true;
      if (current.kind === 'pan') {
        setViewport(translateViewport(current.view, dx, dy));
        return;
      }
      if (!draggingDocRef.current) {
        draggingDocRef.current = true;
        setIsDragging(true);
      }
      const moved = (point: Point) => ({
        x: point.x + dx / current.view.scale,
        y: point.y + dy / current.view.scale,
      });
      if (current.kind === 'node') {
        const to = moved(current.origin);
        setDoc(restoreSmdCollapseDefaults(current.nativeDoc, dragNode(current.doc, current.id, to.x, to.y)));
      } else if (current.kind === 'region-circle') {
        const to = moved(current.origin);
        setDoc(restoreSmdCollapseDefaults(current.nativeDoc, backend.moveNode(current.doc, current.id, to.x, to.y)));
      } else {
        const waypoints = replaceAt(current.waypoints, current.index, moved(current.waypoints[current.index]));
        setDoc(backend.updateEdgeWaypoints(current.doc, current.edgeId, waypoints));
      }
    };
    const finish = (event: PointerEvent) => {
      apply(event);
      const done = drag.current;
      if (done?.kind === 'pan' && !done.moved && done.clickedRegion) {
        setSelection({ type: 'region', id: done.clickedRegion });
      }
      drag.current = null;
      if (draggingDocRef.current) {
        draggingDocRef.current = false;
        setIsDragging(false);
      }
    };
    const abort = () => {
      drag.current = null;
      if (draggingDocRef.current) {
        draggingDocRef.current = false;
        setIsDragging(false);
      }
    };
    window.addEventListener('pointermove', apply);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', abort);
    return () => {
      window.removeEventListener('pointermove', apply);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', abort);
    };
  }, [setDoc]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isModifying && !menu) modification?.reject();
        reset();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && mode === 'select' && selection) {
        event.preventDefault();
        if (selection.type === 'edge' && selection.waypoint !== null) {
          deleteWaypoint(selection.id, selection.waypoint);
        } else {
          // The circle standing for a collapsed region is selected as a node.
          const collapsed = selection.type === 'node' && doc?.regions.some((item) => item.id === selection.id);
          remove(collapsed ? 'region' : selection.type, selection.id);
        }
      }
    };
    return registerEditorKeyboard({ isActive: () => isActive, handler: onKeyDown });
  }, [doc, mode, selection, deleteWaypoint, remove, reset, isActive, isModifying, menu, modification]);

  // React registers wheel listeners as passive, which cannot stop page scroll/zoom.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      setMenu(null);
      setViewport((view) => zoomAt(view, anchor, Math.exp(-event.deltaY * 0.0015)));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const canvasPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const dragStart = (event: { clientX: number; clientY: number }) => ({
    start: { x: event.clientX, y: event.clientY },
    view: viewport,
    moved: false,
  });

  /** First call picks the source of a new transition, the second the target. */
  const pickEndpoint = (id: string) => {
    if (!doc) return;
    if (!pendingSource) {
      setPendingSource(id);
      return;
    }
    const created = createTransition(doc, pendingSource, id);
    setDoc(created.doc);
    setSelection({ type: 'edge', id: created.id, waypoint: null });
    setMode('select');
  };

  const handlers: CanvasHandlers = {
    onBackgroundPointerDown(event) {
      if (event.button !== 0) return;
      setMenu(null);
      if (!isModifying && mode === 'add-state' && doc) {
        const at = screenToWorld(viewport, canvasPoint(event));
        try {
          const target = viewDocument ?? doc;
          const created = element === 'composite' ? createComposite(target, at) : createVertex(target, at, element, direction);
          applyViewEdit(created.doc);
          setSelection({ type: element === 'composite' ? 'region' : 'node', id: created.id });
          setMode('select');
        } catch (error) {
          // Stay in "add" mode, so that another place can be clicked.
          notify(error instanceof Error ? error.message : String(error));
        }
        return;
      }
      setSelection(null);
      drag.current = { kind: 'pan', ...dragStart(event) };
    },

    onBackgroundContextMenu(event) {
      event.preventDefault();
      setMenu(null);
    },

    onRegionContextMenu(event, regionId) {
      event.preventDefault();
      event.stopPropagation();
      // Structural editing still targets the composite. Visibility belongs to the clicked lane.
      const region = doc?.regions.find((item) => item.id === regionId);
      const target = region?.role === 'orthogonal-region' ? (region.parentId ?? regionId) : regionId;
      setMenu(isModifying && target !== activeRegionId ? null : {
        ...canvasPoint(event), target: 'region', regionId: target, outputRegionId: regionId, collapse: true,
      });
    },

    onRegionPointerDown(event, regionId) {
      if (event.button !== 0) return;
      // When placing an element the click falls through to the canvas.
      if (isModifying || mode === 'add-state') return;
      event.stopPropagation();
      setMenu(null);
      if (mode === 'add-transition') {
        // Transitions join states: a click in a parallel region means its composite state.
        const region = doc?.regions.find((item) => item.id === regionId);
        pickEndpoint(region?.role === 'orthogonal-region' ? (region.parentId ?? regionId) : regionId);
        return;
      }
      setSelection(null);
      drag.current = { kind: 'pan', clickedRegion: regionId, ...dragStart(event) };
    },

    onNodePointerDown(event, node) {
      if (event.button !== 0 || !doc || !viewDocument) return;
      event.stopPropagation();
      setMenu(null);
      if (isModifying || mode === 'add-state') return;
      if (mode === 'add-transition') {
        if (node.kind === 'collapsed-region') {
          notify('請先展開收合的區域，再建立連線。');
        } else {
          pickEndpoint(node.id);
        }
        return;
      }
      setSelection({ type: 'node', id: node.id });
      drag.current =
        node.kind === 'state'
          ? { kind: 'node', id: node.id, origin: { x: node.x, y: node.y }, doc: viewDocument, nativeDoc: doc, ...dragStart(event) }
          : {
              kind: 'region-circle',
              id: node.sourceRegionId ?? node.id,
              origin: { x: node.x, y: node.y },
              doc: viewDocument,
              nativeDoc: doc,
              ...dragStart(event),
            };
    },

    onStateClick(event, stateId) {
      if (!isModifying) return;
      event.stopPropagation();
      modification?.toggle(stateId);
    },

    onNodeContextMenu(event, node) {
      event.preventDefault();
      event.stopPropagation();
      if (isModifying) {
        setMenu(null);
        return;
      }
      const regionId = node.sourceRegionId ?? node.id;
      setMenu(node.kind === 'collapsed-region'
        ? { ...canvasPoint(event), target: 'region', regionId, outputRegionId: regionId, collapse: false }
        : { ...canvasPoint(event), target: 'state', stateId: node.id });
    },

    onEdgePointerDown(event, edge) {
      // In the "add" modes the click falls through to the canvas.
      if (isModifying || event.button !== 0 || mode !== 'select') return;
      event.stopPropagation();
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: null });
      if (edge.isRedirected) notify('此連線因區域收合而重新導向，請先展開區域再編輯路徑。');
    },

    onEdgeContextMenu(event, edge) {
      event.preventDefault();
      event.stopPropagation();
      if (isModifying || !doc || mode !== 'select') return;
      setSelection({ type: 'edge', id: edge.id, waypoint: null });
      setMenu({ ...canvasPoint(event), target: 'edge', edgeId: edge.id });
    },

    onEdgeDoubleClick(event, edge) {
      event.stopPropagation();
      const drawn = drawEdges(graph).find((item) => item.edge.id === edge.id);
      // Editing a redirected edge would overwrite the path Expand has to restore.
      if (isModifying || !doc || !drawn || mode !== 'select' || edge.isRedirected) return;
      const point = screenToWorld(viewport, canvasPoint(event));
      const index = nearestSegmentIndex(drawn.points, point);
      setDoc(backend.updateEdgeWaypoints(doc, edge.id, insertAt(drawn.waypoints, index, point)));
      setSelection({ type: 'edge', id: edge.id, waypoint: index });
    },

    onWaypointPointerDown(event, edge, waypoints, index) {
      if (isModifying || event.button !== 0 || !doc) return;
      event.stopPropagation();
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: index });
      drag.current = { kind: 'waypoint', edgeId: edge.id, index, waypoints, doc, ...dragStart(event) };
    },

    onWaypointContextMenu(event, edge, index) {
      event.preventDefault();
      event.stopPropagation();
      deleteWaypoint(edge.id, index);
    },
  };

  const changeScope = (rootId: string | null, depth = view.depth ?? null) => {
    if (isModifying || !doc) return;
    const next = restoreScope(doc, { ...readScope(doc, view), rootId, depth });
    reset();
    setView(next);
    fitToView(doc, next);
  };

  const toggleCollapse = (regionId: string, collapsed: boolean) => {
    if (isModifying || !queries || !doc) return;
    const id = smdHierarchyId(regionId);
    const fallback = view.visibleRoot === undefined ? smdViewAdapter.defaultFor(queries) : scopeDefaults(doc, view);
    if (view.visibleRoot === regionId && collapsed) {
      const parent = doc.regions.find(r => r.id === regionId)?.parentId ?? null;
      const scope = readScope(doc, view);
      const next = restoreScope(doc, { ...scope, rootId: parent, expansion: { ...scope.expansion, [regionId]: false } });
      setView(next);
      fitToView(doc, next);
      return;
    }
    if (smdViewAdapter.expansion.isExpanded(view, id, fallback) === !collapsed) return;
    const result = smdViewAdapter.expansion.toggle(view, id, queries, fallback);
    if (!result.ok) {
      notify(result.error.message);
      return;
    }
    setView(result.value);
    setMode('select');
  };

  const runMenuAction = (action: MenuAction) => {
    if (!doc || !menu || menu.target === 'edge') return;
    setMenu(null);
    if (isModifying) {
      if (menu.target !== 'region' || menu.regionId !== activeRegionId) return;
      if (action === 'accept') modification?.accept();
      if (action === 'reject') modification?.reject();
      return;
    }
    if (menu.target === 'region') {
      if (action === 'focus') {
        changeScope(menu.outputRegionId);
        return;
      }
      if (action === 'collapse' || action === 'expand') {
        toggleCollapse(menu.outputRegionId, action === 'collapse');
        return;
      }
      if (action === 'modify' && menu.collapse) {
        reset();
        modification?.begin(menu.regionId);
        return;
      }
    }
    let request: CreateHierarchyRequest;
    if (action === 'rooted' && menu.target === 'state') {
      request = { kind: 'rooted', stateId: menu.stateId };
    } else if ((action === 'nested' || action === 'enclosing') && menu.target === 'region') {
      request = { kind: action, regionId: menu.regionId };
    } else {
      return;
    }
    const result = createHierarchyFromMenu(doc, request, hierarchyModel);
    if (!result.ok) {
      notify('Cannot create submachine [' + result.error.code + ']: ' + result.error.message);
      return;
    }
    setDoc(result.value.doc);
    reset();
    notify(['Created submachine ' + result.value.regionId + '.',
      ...(result.diagnostics ?? []).map(({ message }) => message)].join(' '));
  };

  return {
    svgRef,
    graph,
    viewDocument,
    visibleHierarchy,
    reconcileHierarchyView,
    applyViewEdit,
    viewport,
    setViewport,
    isDragging,
    mode,
    setMode,
    element,
    setElement,
    pendingSource,
    selection,
    setSelection,
    menu,
    dismissMenu: () => setMenu(null),
    closeMenu: () => setMenu(null),
    toggleCollapse,
    changeScope,
    runMenuAction,
    remove,
    reveal,
    handlers,
    fitToView,
    zoomBy,
    reset,
  };
}
