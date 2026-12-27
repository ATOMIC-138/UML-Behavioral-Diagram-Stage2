import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib.js';

const M = loadActivityLib('model.js');
const L = loadActivityLib('layout-engine.js');

function fixture(lanes, endpoints, types = []) {
  return {
    lanes: Array.from({ length: Math.max(...lanes) + 1 }, (_, i) => ({ id: 'L' + i })),
    nodes: [...lanes].map((l, i) => ({
      id: 'N' + i, label: 'N' + i, type: types[i] || 'action', lane: 'L' + l,
    })),
    edges: endpoints.map(([a, b], i) => ({ id: 'E' + i, from: 'N' + a, to: 'N' + b })),
  };
}

const branch = fixture('02101021', [
  [0,1],[0,2],[2,3],[2,4],[0,5],[3,6],[3,7],[4,6],[1,6],[2,6],
]);
const parallel = fixture('10023102101132', [
  [0,13],[1,10],[2,11],[3,9],[4,12],[5,7],[6,8],[1,8],[2,9],[5,8],[5,10],[3,12],[6,9],[4,11],
]);

it.each([[branch, 0], [parallel, 18]])('compares routed polylines and keeps legal endpoints %#', (input, limit) => {
  const disabled = M.prepare(input, { crossingReduction: false }).doc;
  const doc = M.prepare(input).doc;
  const q = L.computeMetrics(doc);
  expect(q.crossings).toBeLessThanOrEqual(limit);
  expect(q.crossings).toBeLessThan(L.computeMetrics(disabled).crossings);
  expect(q).toMatchObject({ nodeOverlaps: 0, sourcePenetrations: 0, targetPenetrations: 0,
    nodesOutsideLane: 0, edgeNodeIntersections: 0, illegalDiagonals: 0 });
  expect(doc.edges.map(e => [e.from, e.to])).toEqual(input.edges.map(e => [e.from, e.to]));
  expect(doc.nodes.map(n => n.lane)).toEqual(input.nodes.map(n => n.lane));
  const restored = M.prepare(JSON.parse(JSON.stringify(doc)));
  expect(restored.mode).toBe('restored');
  expect(restored.doc.edges.map(e => M.edgePoints(restored.doc, e))).toEqual(doc.edges.map(e => M.edgePoints(doc, e)));
});

it('keeps explicit swimlane order even when reflection would score better', () => {
  const doc = M.prepare(branch, { laneOrder: 'keep' }).doc;
  expect(doc.lanes.map(l => l.id)).toEqual(branch.lanes.map(l => l.id));
  expect(L.computeMetrics(doc).crossings).toBeLessThanOrEqual(1);
});

it('splits parallel arrows from a diamond without turning back into it', () => {
  const input = fixture('1100000100', [
    [0,1],[0,2],[1,3],[1,4],[4,5],[2,6],[6,7],[5,8],[7,9],[8,9],[4,8],[0,7],[5,7],[0,1],
  ], ['merge','join','action','action','final','decision','merge','join','fork','final']);
  const doc = M.prepare(input).doc;
  const paths = doc.edges.filter(e => e.from === 'N0' && e.to === 'N1').map(e => M.edgePoints(doc, e));
  expect(paths.map(p => p.length).sort()).toEqual([2, 4]);
  expect(paths[0][0]).toEqual(paths[1][0]);
  expect(Math.min(...paths.map(p => p[1].y - p[0].y))).toBeLessThanOrEqual(16);
  expect(L.computeMetrics(doc)).toMatchObject({ crossings: 1, sourcePenetrations: 0,
    targetPenetrations: 0, edgeNodeIntersections: 0, illegalDiagonals: 0 });
});

it('checks the final target port for a neighbour in the diamond row', () => {
  const input = fixture('1222112100010111002', [
    [0,2],[2,4],[1,5],[2,6],[0,7],[4,9],[5,10],[10,11],[11,12],[4,14],[12,15],
    [4,16],[5,17],[7,18],[9,16],[15,17],[10,11],[7,13],[6,8],[8,16],[15,16],
  ], ['action','action','decision','action','join','action','merge','fork','merge','action',
    'decision','action','fork','action','merge','action','fork','decision','fork']);
  input.nodes[11].label = 'Act 13xxxxxxxx';
  input.nodes[13].label = 'Act 16xxxxxxxxxxx';
  input.nodes[14].label = 'Act 17xx';
  const doc = M.prepare(input).doc;
  expect(L.computeMetrics(doc)).toMatchObject({ edgeNodeIntersections: 0,
    sourcePenetrations: 0, targetPenetrations: 0, illegalDiagonals: 0 });
});

it('keeps a new parallel arrow distinct after movement and reopen', () => {
  const doc = M.prepare({
    lanes: [{ id: 'lane', width: 400 }],
    nodes: ['a', 'b'].map((id, i) => ({
      id, type: 'action', label: id, x: 60 + i * 200, y: 100 + i * 220, width: 80, height: 40, lane: 'lane',
    })),
    edges: [{ id: 'edge', from: 'a', to: 'b' }],
  }).doc;
  M.addEdge(doc, 'a', 'b');
  const paths = d => d.edges.map(e => M.edgePoints(d, e));
  expect(paths(doc)[0]).not.toEqual(paths(doc)[1]);
  M.moveNode(doc, 'a', 82, 95);
  expect(paths(doc)[0]).not.toEqual(paths(doc)[1]);
  expect(paths(M.prepare(JSON.parse(JSON.stringify(doc))).doc)).toEqual(paths(doc));
  expect(L.computeMetrics(doc)).toMatchObject({ edgeNodeIntersections: 0,
    sourcePenetrations: 0, targetPenetrations: 0, illegalDiagonals: 0 });
});

it('separates a third outgoing branch without altering either existing arrow', () => {
  const doc = M.prepare({
    lanes: [{ id: 'l', width: 400 }, { id: 'r', width: 400 }],
    nodes: [[60, 100], [260, 320], [520, 170], [664, 370]].map(([x, y], i) => ({
      id: 'n' + i, type: 'action', x, y, width: 80, height: 40, lane: i < 2 ? 'l' : 'r',
    })),
    edges: [0, 2].map(i => ({ id: 'e' + i, from: 'n1', to: 'n' + i })),
  }).doc;
  const saved = JSON.stringify(doc.edges);
  const edge = M.addEdge(doc, 'n1', 'n3');
  const existing = doc.edges.slice(0, 2);
  expect(JSON.stringify(existing)).toEqual(saved);
  const line = M.edgePoints(doc, edge);
  expect(line[0].y).not.toBe(M.edgePoints(doc, existing[1])[0].y);
  expect(L.computeMetrics(doc)).toMatchObject({ crossings: 0, edgeNodeIntersections: 0,
    sourcePenetrations: 0, targetPenetrations: 0, illegalDiagonals: 0 });
});
