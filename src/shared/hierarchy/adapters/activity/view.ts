// Owner: I3.
import type { EntityId, HierarchyId, MemberId } from '../../contracts/types';
import type { HierarchyViewState } from '../../contracts/view';
import { buildHierarchyQueries } from '../../core';
import type { Result } from '../../validation/diagnostics';
import { hierarchyExpansion } from '../../view/expansion';
import { navigation } from '../../view/navigation';
import { visibility } from '../../view/visibility';
import { activitySnapshot, type ActivityDocument } from './model';

export type ActivityViewAction =
  | { readonly kind: 'depth'; readonly depth: number | null }
  | { readonly kind: 'locate' | 'toggle'; readonly id: string }
  | { readonly kind: 'back' | 'reset' };

export interface ActivityViewProjection {
  readonly state: HierarchyViewState;
  readonly currentId: string | null;
  readonly hierarchyIds: readonly string[];
  readonly nodeIds: readonly string[];
  readonly collapsedIds: readonly string[];
  readonly selectionVisible: boolean;
}

const initial: HierarchyViewState = { currentId: null, selectedId: null, expansion: {} };

export function projectActivityView(
  document: ActivityDocument,
  previous: HierarchyViewState | null,
  selection: Readonly<{ kind: 'node' | 'hierarchy'; id: string }> | null,
  action?: ActivityViewAction,
): Result<ActivityViewProjection> {
  const snapshot = activitySnapshot(document, 'activity-view', 'current');
  if (!snapshot.ok) return snapshot;
  const built = buildHierarchyQueries(snapshot.value);
  if (!built.ok) return built;
  const queries = built.value;
  let state = navigation.reconcile(previous ?? initial, queries);
  // The canvas is one level above the top-level subactivities.
  const { depthsById } = queries.index;
  const expandedByDefault = (id: HierarchyId) => {
    const rootLevel = state.currentId === null ? -1 : depthsById.get(state.currentId)!;
    return state.depth == null || depthsById.get(id)! - rootLevel <= state.depth;
  };
  switch (action?.kind) {
    case 'reset':
      state = initial;
      break;
    case 'depth':
      state = { ...state, depth: action.depth };
      break;
    case 'back': {
      const next = navigation.back(state, queries);
      if (!next.ok) return next;
      state = { ...next.value, expansion: state.expansion };
      break;
    }
    case 'locate':
    case 'toggle': {
      const id: HierarchyId = `activity:hierarchy:${action.id}`;
      const next = action.kind === 'locate'
        ? navigation.locate(state, id, queries)
        : hierarchyExpansion.toggle(state, id, queries, expandedByDefault);
      if (!next.ok) return next;
      if (action.kind === 'locate') {
        // Enter the chosen frame without pinning all ancestors open.
        const expansion = { ...state.expansion };
        if (expansion[id] === false) delete expansion[id];
        state = { ...next.value, expansion };
      } else state = next.value;
      break;
    }
  }
  const selectedId: EntityId | null = selection === null ? null : selection.kind === 'hierarchy'
    ? `activity:hierarchy:${selection.id}` as HierarchyId : `activity:member:${selection.id}` as MemberId;
  state = navigation.reconcile({ ...state, selectedId }, queries);
  const projected = visibility.project(state, queries, expandedByDefault);
  if (!projected.ok) return projected;
  const clean = visibility.clearHiddenSelection(state, projected.value);
  const { hierarchyIds, memberIds } = projected.value;
  const nativeHierarchy = (id: HierarchyId) => queries.index.nodesById.get(id)!.nativeId;
  return { ok: true, value: {
    state: clean,
    currentId: clean.currentId === null ? null : nativeHierarchy(clean.currentId),
    hierarchyIds: hierarchyIds.map(nativeHierarchy),
    nodeIds: memberIds.map(id => queries.index.membersById.get(id)!.nativeId),
    collapsedIds: hierarchyIds.filter(id => !hierarchyExpansion.isExpanded(state, id, expandedByDefault)).map(nativeHierarchy),
    selectionVisible: clean.selectedId === selectedId,
  } };
}
