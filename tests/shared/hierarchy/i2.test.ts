import { expect, test, vi } from 'vitest';
import { createStructure, defaultDiagnostics, structure } from '../../../src/shared/hierarchy/validation/structure';
import { createActivityRules } from '../../../src/shared/hierarchy/adapters/activity/rules';
import { diagrams, hierarchyFixture } from './fixtures';
import { loadActivityLib } from '../../activity/loadActivityLib.js';

const strict = { unrelatedMembership: 'disjoint' } as const;
const partial = { unrelatedMembership: 'forbid-partial-overlap' } as const;
const allow = { unrelatedMembership: 'allow' } as const;

for (const diagram of diagrams) {
  test(diagram + ' validates F1 references and does not mutate a snapshot', () => {
    const { snapshot, ids } = hierarchyFixture(diagram);
    const before = structuredClone(snapshot);
    expect(structure.validate(snapshot, strict).ok).toBe(true);
    const [outer, ...rest] = snapshot.nodes;
    for (const [code, nodes] of [
      ['CYCLE', [{ ...outer, parentId: ids.inner }, ...rest]],
      ['DUPLICATE_ID', [outer, outer]],
      ['UNKNOWN_PARENT', [rest[0]]],
      ['UNKNOWN_MEMBER', [{ ...outer, directMemberIds: [diagram + ':member:unknown' as typeof ids.first] }]],
      ['INVALID_MEMBERSHIP', [{ ...outer, directMemberIds: [ids.first, ids.first] }]],
    ] as const) {
      expect(structure.validate({ ...snapshot, nodes }, allow)).toMatchObject({ ok: false, error: { code } });
    }
    expect(snapshot).toEqual(before);
  });

  test(diagram + ' distinguishes nested, equal and partially overlapping sets', () => {
    const { snapshot, ids } = hierarchyFixture(diagram);
    const [a, b] = snapshot.nodes;
    const left = { ...a, directMemberIds: [ids.first, ids.leaf] };
    const right = { ...b, directMemberIds: [ids.leaf, ids.loose], parentId: null };
    const both = { ...snapshot, nodes: [left, right] };
    expect(structure.validate(both, allow).ok).toBe(true);
    expect(structure.validate(both, partial)).toMatchObject({ error: { code: 'PARTIAL_OVERLAP' } });
    for (const directMemberIds of [[ids.leaf], left.directMemberIds]) {
      const nested = { ...snapshot, nodes: [left, { ...right, directMemberIds }] };
      expect(structure.validate(nested, partial).ok).toBe(true);
      expect(structure.validate(nested, strict).ok).toBe(false);
    }
  });
}

test('strict policy sees a sibling overlap through a grandchild', () => {
  const { snapshot, ids } = hierarchyFixture('activity');
  const nodes = snapshot.nodes.map(n => n.id === ids.sibling ? { ...n, directMemberIds: [ids.leaf] } : n);
  const error = vi.fn(defaultDiagnostics.error);
  const api = createStructure({ diagnostics: { ...defaultDiagnostics, error } });
  expect(api.validate({ ...snapshot, nodes }, strict).ok).toBe(false);
  expect(error).toHaveBeenCalledWith(expect.objectContaining({ source: 'structure', code: 'PARTIAL_OVERLAP' }));
});

test('AD transaction rules reject cross-document and missing entry candidates', () => {
  const { snapshot } = hierarchyFixture('activity');
  const rules = createActivityRules(() => ({ ok: true }));
  const doc = { nodes: [], edges: [] };
  expect(rules.validate(doc, snapshot, snapshot)).toMatchObject({error:{code:'activity:INVALID_ENTRY'}});
  expect(rules.validate(doc, snapshot, { ...snapshot, documentKey: 'other' }))
    .toMatchObject({error:{code:'activity:WRONG_DOCUMENT'}});
});

const H = loadActivityLib('hierarchy.js');
const doc = (type: string) => ({
  nodes: ['a','b','c'].map(id => ({ id, type: 'action' })),
  edges: [{ from: 'a', to: 'b', type: 'control' }, { from: 'c', to: 'b', type }],
  hierarchies: [{ id: 'h', entryNode: 'a', memberNodes: ['a','b'] }],
});
test('AD distinguishes object inputs and invalid control entries', () => {
  expect(H.validateDocument(doc('object')).ok).toBe(true);
  expect(H.validateDocument(doc('control'))).toMatchObject({error:{code:'activity:SIDE_ENTRY'}});
});
test('AD rejects unreachable nodes without changing PA or membership', () => {
  const d = { ...doc('object'), edges: [], meta: { processAlgebraSynchronized: true } };
  const before = structuredClone(d);
  expect(H.validateDocument(d)).toMatchObject({error:{code:'activity:UNREACHABLE'}});
  expect(d).toEqual(before);
});
test('AD checks native containment before converting inclusive memberships', () => {
  const d = doc('object');
  const child = { id: 'k', parentId: 'h', entryNode: 'c', memberNodes: ['c'] };
  expect(H.validateDocument({ ...d, hierarchies: [...d.hierarchies, child] }))
    .toMatchObject({error:{code:'PARENT_BOUNDARY'}});
});
