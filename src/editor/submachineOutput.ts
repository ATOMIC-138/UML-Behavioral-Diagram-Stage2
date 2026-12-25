import type { StateMachineDocument } from '../types/graph';
import { backend } from './backend';
import { regionSubtreeIds } from './editorActions';

/** Isolate the selected subtree for the existing Stage 2 renderer. */
export function projectSubmachine(doc: StateMachineDocument, regionId: string) {
  const selected = doc.regions.find((region) => region.id === regionId);
  if (!selected) throw new Error('找不到指定的子狀態機。');

  const regionIds = regionSubtreeIds(doc.regions, regionId);
  const regions = doc.regions
    .filter((region) => regionIds.has(region.id))
    .map((region) => region.id === regionId ? { ...region, parentId: null, collapsed: false, ...(region.displayMode ? { displayMode: 'expanded' as const } : {}) } : region);
  const nodes = doc.nodes.filter((node) => node.regionId !== null && regionIds.has(node.regionId));
  // Stage 2 transitions may connect either a vertex or a composite region.
  const endpoints = new Set([...regionIds, ...nodes.map((node) => node.id)]);
  const edges = doc.edges.filter((edge) => endpoints.has(edge.source) && endpoints.has(edge.target));
  return {
    graph: backend.projectVisibleGraph({ ...doc, regions, nodes, edges }),
    name: selected.anonymous ? regionId : selected.label || regionId,
  };
}
