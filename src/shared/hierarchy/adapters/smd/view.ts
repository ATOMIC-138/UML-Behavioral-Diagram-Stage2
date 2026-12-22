// Owner: F3.
import { projectVisibleGraph } from '../../../../model/visibleProjection';
import type { RegionNode, StateMachineDocument, VisibleGraph } from '../../../../types/graph';
import type { EntityId, HierarchyId, MemberId } from '../../contracts/types';
import type { HierarchyViewState } from '../../contracts/view';
import type { HierarchyQueries } from '../../core/queries';
import { hierarchyExpansion, type ExpansionApi, type ExpansionDefault } from '../../view/expansion';
import type { Visibility } from '../../view/visibility';
import { smdHierarchyId, smdMemberId } from './model';
import { scopeDefaults, visibleBranch } from './scope';

export interface SmdViewAdapter {
  readonly expansion: ExpansionApi;
  read(document: Readonly<StateMachineDocument>): HierarchyViewState;
  defaultFor(queries: HierarchyQueries): ExpansionDefault;
  apply(document: StateMachineDocument, state: HierarchyViewState): StateMachineDocument;
  project(document: StateMachineDocument, state: HierarchyViewState): VisibleGraph;
  visibleHierarchy(document: Readonly<StateMachineDocument>, graph: VisibleGraph): Visibility;
  clearHiddenFocus(state: HierarchyViewState, visible: Visibility, queries: HierarchyQueries): HierarchyViewState;
}

function mapCollapseFlags(document: StateMachineDocument, collapsed: (region: RegionNode) => boolean) {
  let changed = false;
  const regions = document.regions.map((region) => {
    const next = collapsed(region);
    if (next === region.collapsed) return region;
    changed = true;
    return { ...region, collapsed: next };
  });
  return changed ? { ...document, regions } : document;
}

/** Keep native defaults when applying an edit made against the current canvas view. */
export function restoreSmdCollapseDefaults(previous: StateMachineDocument, edited: StateMachineDocument) {
  const defaults = new Map(previous.regions.map(({ id, collapsed }) => [id, collapsed]));
  return mapCollapseFlags(edited, (region) => defaults.get(region.id) ?? region.collapsed);
}

export const smdViewAdapter: SmdViewAdapter = {
  expansion: hierarchyExpansion,
  read() {
    // The loaded document supplies the defaults, including legacy collapsed proxies.
    return { currentId: null, selectedId: null, expansion: {} };
  },
  defaultFor(queries) {
    return (id) => !(queries.index.nodesById.get(id)?.metadata.region as RegionNode | undefined)?.collapsed;
  },
  apply(document, state) {
    if (state.visibleRoot === undefined && Object.keys(state.expansion).length === 0) return document;
    const defaults = state.visibleRoot !== undefined ? scopeDefaults(document, state) : null;
    return mapCollapseFlags(document, (region) => !hierarchyExpansion.isExpanded(
      state, smdHierarchyId(region.id), defaults ?? (() => !region.collapsed),
    ));
  },
  project(document, state) {
    return projectVisibleGraph(visibleBranch(smdViewAdapter.apply(document, state), state.visibleRoot));
  },
  visibleHierarchy(document, graph) {
    const hierarchyIds: HierarchyId[] = graph.regions.map(({ id }) => smdHierarchyId(id));
    const memberIds: MemberId[] = [];
    for (const node of graph.nodes) {
      if (node.kind === 'collapsed-region') hierarchyIds.push(smdHierarchyId(node.sourceRegionId ?? node.id));
      else memberIds.push(smdMemberId(node.id));
    }
    const visible = new Set<EntityId>([...hierarchyIds, ...memberIds]);
    const hiddenIds = [
      ...document.regions.map(({ id }) => smdHierarchyId(id)),
      ...document.nodes.map(({ id }) => smdMemberId(id)),
    ].filter((id) => !visible.has(id));
    return { hierarchyIds, memberIds, hiddenIds };
  },
  clearHiddenFocus(state, visible, queries) {
    const hierarchy = new Set(visible.hierarchyIds);
    const entities = new Set<EntityId>([...visible.hierarchyIds, ...visible.memberIds]);
    let currentId = state.currentId;
    if (currentId !== null && !hierarchy.has(currentId)) {
      const ancestors = queries.ancestors(currentId);
      currentId = ancestors.ok ? [...ancestors.value].reverse().find((id) => hierarchy.has(id)) ?? null : null;
    }
    const selectedId = state.selectedId !== null && entities.has(state.selectedId) ? state.selectedId : null;
    return currentId === state.currentId && selectedId === state.selectedId
      ? state : { ...state, currentId, selectedId };
  },
};
