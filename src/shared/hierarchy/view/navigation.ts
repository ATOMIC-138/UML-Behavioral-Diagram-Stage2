// Owner: A3.
import type { EntityId, HierarchyId } from '../contracts/types';
import type { HierarchyViewState } from '../contracts/view';
import type { HierarchyQueries } from '../core/queries';
import type { Result } from '../validation/diagnostics';

export interface NavigationApi {
  locate(state: HierarchyViewState, id: HierarchyId | null, queries: HierarchyQueries): Result<HierarchyViewState>;
  back(state: HierarchyViewState, queries: HierarchyQueries): Result<HierarchyViewState>;
  path(state: HierarchyViewState, queries: HierarchyQueries): Result<readonly HierarchyId[]>;
  select(state: HierarchyViewState, id: EntityId | null, queries: HierarchyQueries): Result<HierarchyViewState>;
  reconcile(state: HierarchyViewState, queries: HierarchyQueries): HierarchyViewState;
}


const fail = (id: EntityId): Result<never> => ({ ok: false, error: {
  code: 'UNKNOWN_ID', source: 'view', severity: 'error', message: 'Unknown hierarchy navigation target.', ids: [id],
} });
const live = (id: EntityId, q: HierarchyQueries) => q.index.nodesById.has(id as HierarchyId) || q.index.membersById.has(id as import('../contracts/types').MemberId);
export const navigation: NavigationApi = {
  locate(state, id, q) {
    if (id !== null && !q.index.nodesById.has(id)) return fail(id);
    // Reveal the path without discarding unrelated or descendant overrides.
    const expansion = { ...state.expansion };
    if (id !== null) {
      const ancestors = q.ancestors(id);
      if (!ancestors.ok) return ancestors;
      for (const parent of [...ancestors.value, id]) expansion[parent] = true;
    }
    return { ok: true, value: { ...state, currentId: id, selectedId: id, expansion } };
  },
  back(state, q) {
    if (state.currentId === null || !q.index.nodesById.has(state.currentId)) return navigation.locate(state, null, q);
    const parent = q.parent(state.currentId);
    return parent.ok ? navigation.locate(state, parent.value, q) : parent;
  },
  path(state, q) {
    if (state.currentId === null) return { ok: true, value: [] };
    const parents = q.ancestors(state.currentId);
    return parents.ok ? { ok: true, value: [...parents.value, state.currentId] } : parents;
  },
  select(state, id, q) {
    if (id !== null && !live(id, q)) return fail(id);
    // A multiply-owned member has no unique focus; retain current scope.
    return { ok: true, value: { ...state, selectedId: id } };
  },
  reconcile(state, q) {
    return { ...state,
      currentId: state.currentId !== null && q.index.nodesById.has(state.currentId) ? state.currentId : null,
      selectedId: state.selectedId !== null && live(state.selectedId, q) ? state.selectedId : null,
      expansion: Object.fromEntries(Object.entries(state.expansion).filter(([id]) => q.index.nodesById.has(id as HierarchyId))),
    };
  },
};
