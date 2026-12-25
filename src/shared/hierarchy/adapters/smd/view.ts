// Owner: F3.
import { displayModeOf, projectNavigationGraph } from '../../../../model/navigationProjection';
import { projectVisibleGraph } from '../../../../model/visibleProjection';
import type { RegionNode, StateMachineDocument, VisibleGraph } from '../../../../types/graph';
import type { EntityId, HierarchyId, MemberId } from '../../contracts/types';
import type { HierarchyViewState } from '../../contracts/view';
import type { HierarchyQueries } from '../../core/queries';
import { hierarchyExpansion, type ExpansionApi, type ExpansionDefault } from '../../view/expansion';
import type { Visibility } from '../../view/visibility';
import { smdHierarchyId, smdMemberId } from './model';
import { restoreScope, scopeDefaults, visibleBranch } from './scope';

export interface SmdViewAdapter {
  readonly expansion: ExpansionApi;
  read(document: Readonly<StateMachineDocument>): HierarchyViewState;
  defaultFor(queries: HierarchyQueries): ExpansionDefault;
  apply(document: StateMachineDocument, state: HierarchyViewState): StateMachineDocument;
  project(document: StateMachineDocument, state: HierarchyViewState): VisibleGraph;
  visibleHierarchy(document: Readonly<StateMachineDocument>, graph: VisibleGraph): Visibility;
  clearHiddenFocus(state: HierarchyViewState, visible: Visibility, queries: HierarchyQueries): HierarchyViewState;
}

/** Keep native presentation defaults when applying a canvas edit. */
export function restoreSmdCollapseDefaults(previous: StateMachineDocument, edited: StateMachineDocument) {
  const defaults = new Map(previous.regions.map(r => [r.id, r]));
  const regions = edited.regions.map(region => {
    const old = defaults.get(region.id);
    if (!old) return region;
    const next = { ...region, collapsed: old.collapsed };
    if (old.displayMode === undefined) delete next.displayMode;
    else next.displayMode = old.displayMode;
    return next;
  });
  return { ...edited, regions };
}

export const smdViewAdapter: SmdViewAdapter = {
  expansion: hierarchyExpansion,
  read(document) {
    // The loaded document supplies the defaults, including legacy collapsed proxies.
    if (document.navigation) {
      const nav = document.navigation;
      return restoreScope(document, { rootId: nav.rootId, depth: nav.depth,
        depthConvention: nav.depthConvention, showExternalConnections: nav.showExternalConnections,
        expansion: Object.fromEntries(document.regions.filter(r => r.collapsed).map(r => [r.id, false])),
        modes: Object.fromEntries(document.regions.filter(r => r.displayMode).map(r => [r.id, r.displayMode!])),
      });
    }
    return { currentId: null, selectedId: null, expansion: {} };
  },
  defaultFor(queries) {
    return (id) => !(queries.index.nodesById.get(id)?.metadata.region as RegionNode | undefined)?.collapsed;
  },
  apply(document, state) {
    const defaults = state.visibleRoot !== undefined ? scopeDefaults(document, state) : null;
    let changed = false;
    const regions = document.regions.map(region => {
      const id = smdHierarchyId(region.id);
      const chosen = state.expansion[id];
      const mode = state.displayModes?.[region.id] ??
        (chosen !== undefined ? (chosen ? 'expanded' : 'collapsed') :
          defaults ? (defaults(id) ? 'expanded' : 'collapsed') : displayModeOf(region));
      const explicitMode = state.displayModes?.[region.id] !== undefined || region.displayMode !== undefined ||
        state.depthConvention !== undefined;
      if (region.collapsed === (mode === 'collapsed') && (!explicitMode || region.displayMode === mode)) return region;
      changed = true;
      return { ...region, collapsed: mode === 'collapsed', ...(explicitMode ? { displayMode: mode } : {}) };
    });
    return changed ? { ...document, regions } : document;
  },
  project(document, state) {
    const drawing = smdViewAdapter.apply(document, state);
    if (state.visibleRoot && state.showExternalConnections) return projectNavigationGraph(drawing, state.visibleRoot, true);
    return projectVisibleGraph(visibleBranch(drawing, state.visibleRoot));
  },
  visibleHierarchy(document, graph) {
    const hierarchyIds: HierarchyId[] = graph.regions.map(({ id }) => smdHierarchyId(id));
    const memberIds: MemberId[] = [];
    for (const node of graph.nodes) {
      if (node.kind === 'collapsed-region') hierarchyIds.push(smdHierarchyId(node.sourceRegionId ?? node.id));
      else if (!node.external) memberIds.push(smdMemberId(node.id));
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
