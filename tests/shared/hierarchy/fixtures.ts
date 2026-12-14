import type { DiagramKind, HierarchyId, HierarchySnapshot, MemberId } from '../../../src/shared/hierarchy/contracts/types';
import type { HierarchyViewState } from '../../../src/shared/hierarchy/contracts/view';

export const diagrams = ['smd', 'activity', 'sequence'] as const satisfies readonly DiagramKind[];

export function hierarchyFixture(diagram: DiagramKind) {
  const id = (native: string): HierarchyId => `${diagram}:hierarchy:${native}`;
  const member = (native: string): MemberId => `${diagram}:member:${native}`;
  const ids = {
    outer: id('outer'), middle: id('middle'), inner: id('inner'), sibling: id('empty'),
    first: member('outer'), leaf: member('leaf'), loose: member('loose'),
  } as const;
  const snapshot: HierarchySnapshot = {
    diagram, documentKey: `fixture-${diagram}`, revision: '0',
    nodes: [
      { id: ids.outer, nativeId: 'outer', kind: 'container', parentId: null, directMemberIds: [ids.first], metadata: {} },
      { id: ids.middle, nativeId: 'middle', kind: 'container', parentId: ids.outer, directMemberIds: [], metadata: {} },
      { id: ids.inner, nativeId: 'inner', kind: 'container', parentId: ids.middle, directMemberIds: [ids.leaf], metadata: {} },
      { id: ids.sibling, nativeId: 'empty', kind: 'container', parentId: ids.outer, directMemberIds: [], metadata: {} },
    ],
    members: [
      { id: ids.first, nativeId: 'outer', kind: 'element', metadata: {} },
      { id: ids.leaf, nativeId: 'leaf', kind: 'element', metadata: {} },
      { id: ids.loose, nativeId: 'loose', kind: 'element', metadata: {} },
    ],
    capabilities: {
      create: [], reparent: false, editMembership: false, ungroup: false,
      deleteNativeMember: false, nativeCollapse: false, nativeNavigation: false,
    },
    metadata: { fixture: true },
  };

  const view: HierarchyViewState = { currentId: ids.middle, selectedId: ids.leaf, expansion: { [ids.outer]: false } };
  return { ids, snapshot, view };
}
