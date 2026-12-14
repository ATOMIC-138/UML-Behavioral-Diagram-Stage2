import { expect, test } from 'vitest';
import { activitySnapshot, stageActivityEdit } from '../../src/shared/hierarchy/adapters/activity/model';
import { loadActivityLib } from './loadActivityLib.js';

const H = loadActivityLib('hierarchy.js');
const M = loadActivityLib('model.js');

test('legacy AD through create, edit, stage, ungroup and JSON reopen', () => {
  const legacy = {
    meta: {}, lanes: [{ id: 'L', name: 'L', order: 0, width: 300 }],
    nodes: ['A', 'B', 'C', 'X'].map((id, i) => ({
      id, label: id, lane: 'L', type: 'action', x: 100, y: 80 + i * 100, width: 70, height: 35,
    })),
    edges: [['A', 'B'], ['B', 'C'], ['X', 'B', 'objectFlow']].map(([from, to, type], i) =>
      ({ id: 'e' + i, from, to, type, waypoints: [] })),
  };
  const d = M.prepare(JSON.parse(JSON.stringify(legacy))).doc;
  const graph = structuredClone({ nodes: d.nodes, edges: d.edges });
  const middle = H.create(d, 'B');
  const outer = H.create(d, null, 'enclosing', middle.id);
  const inner = H.create(d, null, 'nested', middle.id);
  H.accept(d, inner, ['B']);
  expect(middle.memberNodes).toEqual(['B', 'C']);
  H.accept(d, inner, ['B', 'C']);
  inner.extension = { keep: true };
  inner.interface.custom = 'native';
  inner.boundaryObjectFlows[0].annotation = 'keep';
  const before = structuredClone(d);
  expect(stageActivityEdit(d, { kind: 'remove', id: middle.id }).ok).toBe(true);
  expect(stageActivityEdit(d, { kind: 'remove', id: 'missing' }).ok).toBe(false);
  expect(d).toEqual(before);
  H.remove(d, middle.id);
  expect(outer.childIds).toEqual([inner.id]);
  expect(inner.parentId).toBe(outer.id);
  expect(d.nodes).toEqual(graph.nodes);
  expect(d.edges).toEqual(graph.edges);
  expect(inner.boundaryControlFlows.map(e => e.id)).toEqual(['e0']);
  expect(inner.boundaryObjectFlows[0]).toMatchObject({ id: 'e2', annotation: 'keep' });
  expect(inner.interface.custom).toBe('native');
  expect(inner.extension.keep).toBe(true);
  const loaded = M.normalize(M.serialize(d)).doc;
  expect(loaded.hierarchies).toEqual(d.hierarchies);
  expect(activitySnapshot(loaded, 'doc', '1')).toMatchObject({ ok: true, value: {
    nodes: [{ directMemberIds: [] }, { directMemberIds: ['activity:member:B', 'activity:member:C'] }],
  } });
});
