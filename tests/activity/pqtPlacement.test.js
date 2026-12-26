import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib.js';

const M = loadActivityLib('model.js');
const layout = loadActivityLib('layout-engine.js');

function graph(count, assignment, pairs, types = []) {
  return {
    lanes: Array.from({ length: count }, (_, i) => ({ id: 'L' + i })),
    nodes: [...assignment].map((lane, i) => ({
      id: 'N' + i, lane: 'L' + lane, type: types[i] || 'action', label: 'N' + i,
    })),
    edges: pairs.map(([from, to], i) => ({ id: 'E' + i, from: 'N' + from, to: 'N' + to })),
  };
}

it('reduces drawn crossings even when the layered score stays at seven', () => {
  const input = graph(3, '00022020', [
    [0, 5], [1, 4], [2, 6], [3, 7], [0, 7], [1, 5], [0, 6], [2, 4],
  ]);
  const doc = M.prepare(input).doc;
  const disabled = M.normalize(input).doc;
  M.smartLayout(disabled, { crossingReduction: false });
  const metrics = layout.computeMetrics(doc);
  expect(metrics.crossings).toBeLessThan(layout.computeMetrics(disabled).crossings);
  expect(metrics.crossings).toBeLessThanOrEqual(11);
  expect(metrics).toMatchObject({
    nodeOverlaps: 0, edgeNodeIntersections: 0, sourcePenetrations: 0,
    targetPenetrations: 0, nodesOutsideLane: 0, illegalDiagonals: 0,
  });
  expect(doc.edges.map(e => [e.from, e.to])).toEqual(input.edges.map(e => [e.from, e.to]));
  const reopened = M.prepare(JSON.parse(JSON.stringify(doc)));
  expect(reopened.mode).toBe('restored');
  expect(reopened.doc.edges.map(e => e.waypoints)).toEqual(doc.edges.map(e => e.waypoints));
});

it('checks the actual port of a wide fork before leaving a diamond sideways', () => {
  const doc = M.prepare(graph(2, '0001011111', [
    [0, 1], [0, 2], [0, 3], [2, 4], [1, 5], [0, 6], [0, 7],
    [1, 8], [7, 9], [7, 8], [8, 9], [0, 8], [5, 9], [1, 3],
  ], ['join', 'join', 'action', 'action', 'action', 'merge', 'action', 'merge', 'fork', 'final'])).doc;
  const edge = doc.edges.find(e => e.id === 'E9');
  const points = M.edgePoints(doc, edge);
  const source = doc.nodes.find(n => n.id === edge.from);
  const target = doc.nodes.find(n => n.id === edge.to);
  expect(layout.pathHitsBox(points, source)).toBe(false);
  expect(layout.validTerminals(points, source, target, edge.sourcePort, edge.targetPort)).toBe(true);
  expect(layout.computeMetrics(doc)).toMatchObject({
    sourcePenetrations: 0, targetPenetrations: 0, edgeNodeIntersections: 0, illegalDiagonals: 0,
  });
});
