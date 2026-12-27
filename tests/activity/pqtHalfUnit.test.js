import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib.js';

const M = loadActivityLib('model.js');
const samples = loadActivityLib('samples.js');

it('keeps both vertical terminal legs when adjacent channel columns differ by half a unit', () => {
  const graph = samples.randomDiagram({ nodes: 30, edges: 40, lanes: 4, seed: 20261225 });
  const doc = M.normalize(graph).doc;
  M.smartLayout(doc, { laneOrder: 'keep' });
  const edge = doc.edges.find(e => e.id === 'E22');
  const points = M.edgePoints(doc, edge);
  const first = points[0], last = points.at(-1);
  expect(Math.abs(first.x - last.x)).toBe(0.5);
  expect(points[1].x).toBe(first.x);
  expect(points[1].y).toBeGreaterThan(first.y);
  expect(points.at(-2).x).toBe(last.x);
  expect(points.at(-2).y).toBeLessThan(last.y);
});

it('keeps aligned ports straight across intermediate layers with a half-unit offset', () => {
  const doc = M.normalize(samples.randomDiagram({ nodes: 38, edges: 48, lanes: 4, seed: 20261384 })).doc;
  M.smartLayout(doc);
  const points = M.edgePoints(doc, doc.edges.find(e => e.id === 'E43'));
  expect(points).toHaveLength(2);
  expect(points[0].x).toBe(points[1].x);
  expect(points[1].y).toBeGreaterThan(points[0].y);
});

it('avoids an extra half-unit detour when one horizontal track is enough', () => {
  const doc = M.normalize(samples.randomDiagram({ nodes: 24, edges: 35, lanes: 5, seed: 20261239 })).doc;
  M.smartLayout(doc, { laneOrder: 'keep' });
  const points = M.edgePoints(doc, doc.edges.find(e => e.id === 'E32'));
  expect(points).toHaveLength(4);
  expect(points[0].x).toBe(points[1].x);
  expect(points[1].y).toBe(points[2].y);
  expect(points[2].x).toBe(points[3].x);
});
