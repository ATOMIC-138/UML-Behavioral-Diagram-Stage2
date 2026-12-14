import { expect, test } from 'vitest';
import { buildHierarchyQueries } from '../../../src/shared/hierarchy/core';
import { mutations, type HierarchyOperation } from '../../../src/shared/hierarchy/core/mutations';
import type { Result } from '../../../src/shared/hierarchy/validation/diagnostics';
import { diagrams, hierarchyFixture } from './fixtures';

function unwrap<T>(result: Result<T>) {
  if (!result.ok) throw Error(result.error.message);
  return result.value;
}

test.each(diagrams)('%s creates, moves, edits and promotes in one proposal', diagram => {
  const { snapshot, ids } = hierarchyFixture(diagram);
  const base = { ...snapshot, nodes: [] };
  const created = unwrap(mutations.propose({ base, operations: snapshot.nodes.map(node => ({ kind: 'add', node })) }));
  const q = unwrap(buildHierarchyQueries(created));
  expect(unwrap(q.children(ids.sibling))).toEqual([]);
  expect(unwrap(q.ancestors(ids.leaf))).toEqual([ids.outer, ids.middle, ids.inner]);
  const moved = unwrap(mutations.propose({ base: created, operations: [
    { kind: 'reparent', id: ids.inner, parentId: ids.sibling },
    { kind: 'set-membership', id: ids.sibling, add: [ids.loose], remove: [] },
    { kind: 'set-membership', id: ids.inner, add: [], remove: [ids.leaf] },
  ] }));
  const next = unwrap(buildHierarchyQueries(moved));
  expect(unwrap(next.children(ids.middle))).toEqual([]);
  expect(unwrap(next.children(ids.sibling))).toEqual([ids.inner]);
  expect(unwrap(next.memberIds(ids.outer, 'recursive'))).toEqual([ids.first, ids.loose]);
  const promoted = unwrap(mutations.propose({ base: moved, operations: [{ kind: 'ungroup', id: ids.sibling }] }));
  const after = unwrap(buildHierarchyQueries(promoted));
  expect(unwrap(after.parent(ids.inner))).toBe(ids.outer);
  expect(unwrap(after.memberIds(ids.outer, 'direct'))).toEqual([ids.first, ids.loose]);
  expect(promoted.members).toEqual(snapshot.members);
  expect(created).toEqual(snapshot);
  expect(base.nodes).toEqual([]);
});

const { snapshot: base, ids } = hierarchyFixture('activity');
const invalid: HierarchyOperation[] = [
  { kind: 'add', node: base.nodes[0] },
  { kind: 'add', node: { ...base.nodes[0], id: 'smd:hierarchy:other' } },
  { kind: 'ungroup', id: 'activity:hierarchy:unknown' },
  { kind: 'reparent', id: ids.outer, parentId: ids.inner },
  { kind: 'reparent', id: ids.middle, parentId: 'activity:hierarchy:unknown' },
  { kind: 'set-membership', id: ids.inner, add: [ids.leaf], remove: [] },
  { kind: 'set-membership', id: ids.inner, add: ['activity:member:unknown'], remove: [] },
  { kind: 'set-membership', id: ids.middle, add: [], remove: [ids.leaf] },
];
test.each(invalid)('rejects $kind without leaking earlier changes (#$#)', op => {
  const before = structuredClone(base);
  expect(mutations.propose({ base, operations: [{ kind: 'ungroup', id: ids.sibling }, op] }).ok).toBe(false);
  expect(base).toEqual(before);
});
