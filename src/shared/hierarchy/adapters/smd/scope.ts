import { isDisplayMode } from '../../../../model/navigationProjection';
import type { StateMachineDocument, SubmachineDisplayMode } from '../../../../types/graph';
import type { Display } from '../../../namedViews/types';
import type { HierarchyViewState } from '../../contracts/view';
import type { HierarchyId } from '../../contracts/types';
import { smdHierarchyId, smdNativeRegionId } from './model';

type Scope = Display['state-machine'];

// Keep focus (keyboard selection) independent from the visible root of the diagram.
export function readScope(doc: StateMachineDocument, view: HierarchyViewState): Scope {
  const expansion: Record<string, boolean> = Object.create(null);
  for (const region of doc.regions) {
    const choice = view.expansion[smdHierarchyId(region.id)];
    if (choice !== undefined) expansion[region.id] = choice;
    else if (view.visibleRoot === undefined && region.collapsed) expansion[region.id] = false;
  }
  const modes: Record<string, SubmachineDisplayMode> = Object.create(null);
  for (const region of doc.regions) {
    const mode = view.displayModes?.[region.id] ?? (view.expansion[smdHierarchyId(region.id)] === undefined &&
      view.visibleRoot === undefined ? region.displayMode : undefined);
    if (mode) modes[region.id] = mode;
  }
  return { rootId: view.visibleRoot ?? null, depth: view.depth ?? null, expansion,
    ...(Object.keys(modes).length ? { modes } : {}),
    ...(view.depthConvention ? { depthConvention: view.depthConvention } : {}),
    ...(view.showExternalConnections !== undefined ? { showExternalConnections: view.showExternalConnections } : {}) };

}

export function restoreScope(doc: StateMachineDocument, scope: Scope): HierarchyViewState {
  const ids = new Set(doc.regions.map(r => r.id));
  if ((scope.rootId !== null && !ids.has(scope.rootId)) ||
      Object.keys(scope.expansion).some(key => !ids.has(key)) ||
      Object.entries(scope.modes ?? {}).some(([key, value]) => !ids.has(key) || !isDisplayMode(value))) throw new Error('指定的區域不存在。');
  return { currentId: null, selectedId: null, visibleRoot: scope.rootId, depth: scope.depth,
    expansion: Object.fromEntries(Object.entries(scope.expansion).map(([id, open]) => [smdHierarchyId(id), open])),
    ...(scope.modes ? { displayModes: scope.modes } : {}),
    ...(scope.depthConvention ? { depthConvention: scope.depthConvention } : {}),
    ...(scope.showExternalConnections !== undefined ? { showExternalConnections: scope.showExternalConnections } : {}) };
}

// Root is level 0. Outside the branch we retain explicit choices but never apply its depth limit.
export function branchLevels(doc: StateMachineDocument, rootId: string | null) {
  const children = new Map<string | null, string[]>();
  for (const r of doc.regions) {
    const group = children.get(r.parentId) ?? [];
    group.push(r.id);
    children.set(r.parentId, group);
  }
  const levels = new Map<string, number>();
  if (rootId !== null) levels.set(rootId, 0);
  const queue: (string | null)[] = [rootId];
  for (let i = 0; i < queue.length; i++) {
    const parent = queue[i];
    for (const child of children.get(parent) ?? []) {
      if (levels.has(child)) continue;
      levels.set(child, parent === null ? 1 : levels.get(parent)! + 1);
      queue.push(child);
    }
  }
  return levels;
}

export function scopeDefaults(doc: StateMachineDocument, view: HierarchyViewState) {
  const levels = branchLevels(doc, view.visibleRoot ?? null);
  return (id: HierarchyId) => {
    const level = levels.get(smdNativeRegionId(id));
    return level === undefined || view.depth == null || (view.depthConvention === 'visible-levels' ? level < view.depth : level <= view.depth);
  };
}

// Only the temporary rendering input is clipped. Edits and snapshots always use the full document.
export function visibleBranch(doc: StateMachineDocument, rootId?: string | null): StateMachineDocument {
  if (rootId == null || !doc.regions.some(r => r.id === rootId)) return doc;
  const levels = branchLevels(doc, rootId);
  const regions = doc.regions.filter(r => levels.has(r.id)).map(r => r.id === rootId
    ? { ...r, parentId: null, role: 'composite' as const, collapsed: false, ...(r.displayMode ? { displayMode: 'expanded' as const } : {}) } : r);
  const nodes = doc.nodes.filter(n => n.regionId !== null && levels.has(n.regionId));
  const ids = new Set([...levels.keys(), ...nodes.map(n => n.id)]);
  return { ...doc, regions, nodes, edges: doc.edges.filter(e => ids.has(e.source) && ids.has(e.target)) };
}
