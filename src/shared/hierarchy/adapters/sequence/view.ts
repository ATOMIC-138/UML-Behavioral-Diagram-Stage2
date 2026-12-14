// Owner: A3.
import type { SequenceLayoutModel } from '../../../../sequence/types';
import type { HierarchyViewState } from '../../contracts/view';
import type { HierarchyQueries } from '../../core/queries';
import type { NavigationApi } from '../../view/navigation';

export interface SequenceViewAdapter {
  readonly navigation: NavigationApi;
  apply(document: Readonly<SequenceLayoutModel>, state: HierarchyViewState, queries: HierarchyQueries): void;
}


import { navigation } from '../../view/navigation';
import { sequenceFragmentId } from './model';

/** The host owns rendering; this adapter only projects valid selection and focus. */
export function projectSequenceView(state: HierarchyViewState, queries: HierarchyQueries) {
  const reconciled = navigation.reconcile(state, queries);
  const path = navigation.path(reconciled, queries);
  return { state: reconciled, path: path.ok ? path.value : [] };
}
export function sequenceFragmentPath(id: string, queries: HierarchyQueries) {
  const path = navigation.path({ currentId: sequenceFragmentId(id), selectedId: null, expansion: {} }, queries);
  return path.ok ? path.value.map(key => queries.index.nodesById.get(key)!.nativeId) : [];
}
export function createSequenceViewAdapter(onProjection: (projection: ReturnType<typeof projectSequenceView>) => void): SequenceViewAdapter {
  return { navigation, apply(_document, state, queries) { onProjection(projectSequenceView(state, queries)); } };
}
