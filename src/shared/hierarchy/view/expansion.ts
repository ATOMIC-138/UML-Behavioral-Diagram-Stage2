// Owner: F3.
import type { HierarchyId } from '../contracts/types';
import type { HierarchyViewState } from '../contracts/view';
import type { HierarchyQueries } from '../core/queries';
import type { Result } from '../validation/diagnostics';

export type ExpansionDefault = (id: HierarchyId) => boolean;

export interface ExpansionApi {
  isExpanded(state: HierarchyViewState, id: HierarchyId, fallback: ExpansionDefault): boolean;
  toggle(state: HierarchyViewState, id: HierarchyId, queries: HierarchyQueries, fallback: ExpansionDefault): Result<HierarchyViewState>;
  reset(state: HierarchyViewState): HierarchyViewState;
  reconcile(state: HierarchyViewState, queries: HierarchyQueries): HierarchyViewState;
}


export const hierarchyExpansion: ExpansionApi = {
  isExpanded(state, id, fallback) {
    return Object.hasOwn(state.expansion, id) ? state.expansion[id] ?? fallback(id) : fallback(id);
  },
  toggle(state, id, queries, fallback) {
    if (!queries.index.nodesById.has(id)) {
      return { ok: false, error: {
        code: 'UNKNOWN_ID', source: 'view', severity: 'error',
        message: 'Unknown hierarchy to expand or collapse.', ids: [id],
      } };
    }

    const expanded = !hierarchyExpansion.isExpanded(state, id, fallback);
    const expansion = { ...state.expansion };
    if (expanded === fallback(id)) delete expansion[id];
    else expansion[id] = expanded;
    return { ok: true, value: { ...state, expansion } };
  },
  reset(state) {
    return Object.keys(state.expansion).length === 0 ? state : { ...state, expansion: {} };
  },
  reconcile(state, queries) {
    const entries = Object.entries(state.expansion);
    const live = entries.filter(([id]) => queries.index.nodesById.has(id as HierarchyId));
    return live.length === entries.length ? state : { ...state, expansion: Object.fromEntries(live) };
  },
};
