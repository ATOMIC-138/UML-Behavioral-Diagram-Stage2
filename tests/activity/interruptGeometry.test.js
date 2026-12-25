import { describe, expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const { geometry } = uml.PrettyAD;

function fixture(points) {
  const inner = { id: 'inner', kind: 'interruptible', members: ['work'], x: 25, y: 25, w: 50, h: 50 };
  return {
    version: 1,
    nodes: [
      { id: 'work', kind: 'connector', x: 50, y: 50 },
      { id: 'recover', kind: 'connector', x: points.at(-1)[0], y: points.at(-1)[1] },
      { id: 'next', kind: 'connector', x: 50, y: 150 },
    ],
    regions: [inner, { ...inner, id: 'outer', x: 0, y: 0, w: 100, h: 100 }],
    edges: [
      { id: 'cancel', kind: 'interrupt', source: 'work', target: 'recover', interruptRegionId: 'outer', points },
      { id: 'continue', kind: 'control', source: 'work', target: 'next', points: [[50, 50], [50, 150]] },
    ],
  };
}

// Inspect the exported polyline itself, independent of geometry metadata.
function svgPoints(model, id) {
  const tag = uml.exportSVG(model).match(new RegExp('<path [^>]*data-edge="' + id + '"[^>]*>'))[0];
  return tag.match(/ d="([^"]+)"/)[1].slice(1).split('L').map(pair => pair.split(' ').map(Number));
}

function checkExit(model, expected, segment = 0) {
  geometry.routeAll(model);
  const [exit, normal] = model.edges;
  expect(exit.lightning).toEqual(expected);
  expect(exit.lightningSegment).toBe(segment);
  const points = svgPoints(model, exit.id);
  expect(points).toHaveLength(exit.points.length + 4);
  const [a, b] = points.slice(segment + 2, segment + 4);
  for (const axis of [0, 1]) expect((a[axis] + b[axis]) / 2).toBeCloseTo(expected[axis], 1);
  expect(normal.lightning).toBeUndefined();
  expect(svgPoints(model, normal.id)).toEqual(normal.points);
}

describe('Scenario A interrupt boundary and SVG', () => {
  it.each([
    ['right', [[50, 50], [150, 50]], [100, 50], 0],
    ['left', [[50, 50], [-10, 50]], [0, 50], 0],
    ['top', [[50, 50], [50, -10]], [50, 0], 0],
    ['bottom', [[50, 50], [50, 150]], [50, 100], 0],
    ['diagonal', [[50, 50], [150, 100]], [100, 75], 0],
    ['short segment', [[50, 50], [99, 50], [101, 50]], [100, 50], 1],
    ['bend on corner', [[50, 50], [100, 100], [100, 130]], [100, 100], 1],
    ['touch then return', [[50, 50], [100, 50], [50, 50], [50, 120]], [50, 100], 2],
    ['follow boundary', [[50, 50], [100, 50], [100, 80], [130, 80]], [100, 80], 2],
    ['multiple crossings', [[50, 50], [120, 50], [50, 50], [50, 120]], [100, 50], 0],
  ])('uses the designated outer boundary for %s', (_, points, expected, segment) => {
    checkExit(fixture(points), expected, segment);
  });

  it('recomputes after movement, rerouting both exits and switching the binding', () => {
    const model = fixture([[50, 50], [150, 50]]);
    checkExit(model, [100, 50]);
    model.regions[1].x += 20;
    checkExit(model, [120, 50]);
    const [old, next] = model.edges;
    old.points = [[50, 50], [90, 50], [90, 140]];
    next.points = [[50, 50], [50, 60], [140, 60]];
    checkExit(model, [90, 100], 1);
    old.kind = 'control';
    Object.assign(next, { kind: 'interrupt', interruptRegionId: 'inner' });
    model.edges.reverse();
    checkExit(model, [75, 60], 1);
  });

  it.each(['missing', 'outer'])('does not invent an exit for %s without a crossing', region => {
    const model = fixture([[50, 50], [90, 50]]);
    Object.assign(model.edges[0], { interruptRegionId: region, lightning: [75, 50], lightningSegment: 0 });
    geometry.routeAll(model);
    expect(model.edges[0].lightning).toBeUndefined();
    expect(svgPoints(model, 'cancel')).toEqual(model.edges[0].points);
  });

  it('retains the legacy lookup and distinct exception notation', () => {
    const model = fixture([[50, 50], [150, 50]]);
    delete model.edges[0].interruptRegionId;
    checkExit(model, [75, 50]);
    model.edges[0].kind = 'exception';
    geometry.routeAll(model);
    expect(model.edges[0].lightning).toEqual([100, 50]);
    expect(model.edges[0].lightningSegment).toBeUndefined();
    expect(svgPoints(model, 'cancel')).toHaveLength(6);
  });
});
