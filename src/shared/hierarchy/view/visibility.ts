// Owner: I3.
import type { EntityId, HierarchyId, MemberId } from '../contracts/types';
import type { HierarchyViewState } from '../contracts/view';
import type { HierarchyQueries } from '../core/queries';
import type { Result } from '../validation/diagnostics';
import { hierarchyExpansion, type ExpansionApi, type ExpansionDefault } from './expansion';
import { navigation, type NavigationApi } from './navigation';

export interface Visibility {
  readonly hierarchyIds: readonly HierarchyId[];
  readonly memberIds: readonly MemberId[];
  readonly hiddenIds: readonly EntityId[];
}

export interface VisibilityApi {
  project(state: HierarchyViewState, queries: HierarchyQueries, fallback: ExpansionDefault): Result<Visibility>;
  clearHiddenSelection(state: HierarchyViewState, visible: Visibility): HierarchyViewState;
}

export interface VisibilityDependencies {
  readonly expansion: ExpansionApi;
  readonly navigation: NavigationApi;
}

export function createVisibility({ expansion, navigation: navigator }: VisibilityDependencies): VisibilityApi {
  return {
    project(state, queries, fallback) {
      const { index } = queries;
      const { currentId } = navigator.reconcile(state, queries);
      const visibleHierarchies = new Set<HierarchyId>();
      const visibleMembers = new Set<MemberId>();
      const pending = currentId === null ? [...index.roots] : [currentId];
      if (currentId === null) {
        for (const id of index.membersById.keys()) {
          if (!index.membershipById.get(id)?.length) visibleMembers.add(id);
        }
      }
      while (pending.length) {
        const id = pending.pop()!;
        if (visibleHierarchies.has(id)) continue;
        const node = index.nodesById.get(id);
        if (!node) continue;
        visibleHierarchies.add(id);
        if (!expansion.isExpanded(state, id, fallback)) continue;
        for (const member of node.directMemberIds) visibleMembers.add(member);
        for (const child of index.childrenById.get(id) ?? []) pending.push(child);
      }

      const hierarchyIds: HierarchyId[] = [];
      const memberIds: MemberId[] = [];
      const hiddenIds: EntityId[] = [];
      for (const id of index.nodesById.keys()) {
        if (visibleHierarchies.has(id)) hierarchyIds.push(id);
        else hiddenIds.push(id);
      }
      for (const id of index.membersById.keys()) {
        if (visibleMembers.has(id)) memberIds.push(id);
        else hiddenIds.push(id);
      }
      return { ok: true, value: { hierarchyIds, memberIds, hiddenIds } };
    },
    clearHiddenSelection(state, visible) {
      const { selectedId } = state;
      if (selectedId === null || visible.hierarchyIds.some(id => id === selectedId) ||
          visible.memberIds.some(id => id === selectedId)) return state;
      return { ...state, selectedId: null };
    },
  };
}

export const visibility = createVisibility({ expansion: hierarchyExpansion, navigation });
