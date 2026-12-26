import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib.js';

const bridge = loadActivityLib('uml-bridge.js');
const ad = bridge.PrettyAD;

it('separates shared guard anchors without moving manual waypoints', () => {
  const m = ad.renderFromProcessAlgebra('(i1 . C) alt [yes, no] (i2 . C)').model;
  const [a,b] = m.edges.filter(e => e.guard);
  a.points = [[150,100],[150,160]];
  b.points = [[150,100],[150,140],[260,140],[260,250],[150,250],[150,310]];
  m.partitions = [{id:'lane',x:0,y:0,w:480,h:420,label:'Lane'}];
  const original = JSON.stringify(m);
  const svg = bridge.exportSVG(m);
  const anchors = [...svg.matchAll(/<text x="([^"]+)" y="([^"]+)"[^>]*>\[(?:yes|no)\]<\/text>/g)];
  expect(anchors).toHaveLength(2);
  expect(anchors[0].slice(1)).not.toEqual(anchors[1].slice(1));
  expect(JSON.stringify(m)).toBe(original);
});

function guardedBranches(firstRoute, guard = '[B]') {
  return {
    nodes: [
      { id: 'decision', kind: 'decision', x: 100, y: 80 },
      { id: 'a', kind: 'action', label: 'A', x: firstRoute.at(-1)[0], y: 285 },
      { id: 'b', kind: 'action', label: 'B', x: 410, y: 365 },
    ],
    edges: [
      { id: 'branch-a', kind: 'control', source: 'decision', target: 'a', guard: '[A]', points: firstRoute },
      { id: 'branch-b', kind: 'control', source: 'decision', target: 'b', guard,
        points: [[100, 94], [100, 150], [260, 150], [260, 250], [330, 250], [330, 300], [410, 300], [410, 345]] },
    ],
  };
}

it.each([250, 210])('places a moved guard after the shared route ends at y=%s', splitY => {
  const model = guardedBranches([[100, 94], [100, 150], [260, 150], [260, splitY], [120, splitY], [120, 265]]);
  const original = JSON.stringify(model);
  const svg = bridge.exportSVG(model);
  const [, x, y] = svg.match(/<text x="([^"]+)" y="([^"]+)"[^>]*>\[B\]<\/text>/);
  expect(Number(x)).toBeGreaterThan(260);
  expect(Number(y) - ad.STYLE.labelSize * 0.35).toBeGreaterThan(splitY + 10);
  if (splitY === 210) expect(Number(y)).toBeLessThan(250);
  expect(JSON.stringify(model)).toBe(original);
});

it.each(['region', 'partition'])('keeps a moved guard clear of a %s heading', kind => {
  const guard = '[Branch B]';
  const model = guardedBranches([[100, 94], [100, 265]], guard);
  if (kind === 'region') {
    model.regions = [{ id: 'area', kind: 'interruptible', label: 'Work area', x: 270, y: 187, w: 195, h: 215 }];
  } else {
    model.partitions = [{ id: 'lane', kind: 'row', label: 'Work area', labelX: 282, x: 270, y: 185, w: 195, h: 215 }];
  }
  const svg = bridge.exportSVG(model);
  const [, guardX, guardY, anchor] = svg.match(/<text x="([^"]+)" y="([^"]+)"[^>]*text-anchor="([^"]+)"[^>]*>\[Branch B\]<\/text>/);
  const [, headingX, headingY] = svg.match(/<text x="([^"]+)" y="([^"]+)"[^>]*>Work area<\/text>/);
  const width = ad.text.textWidth(guard, ad.STYLE.labelSize);
  const right = Number(guardX) + (anchor === 'end' ? 0 : anchor === 'middle' ? width / 2 : width);
  expect(Number(guardY)).toBeGreaterThan(150);
  expect(right <= Number(headingX) || Math.abs(Number(guardY) - Number(headingY)) >= ad.STYLE.labelSize).toBe(true);
});

it.each(['Loop with bounds and guard', 'Interrupt around a loop'])('clears automatic exits and preserves manual points: %s', name => {
  const ex = bridge.examples().find(e => e.name === name);
  const m = ad.renderFromProcessAlgebra(ex.pa, ex.context).model;
  const exit = m.edges.find(e => e.route === 'loopExit');
  const body = m.edges.find(e => e.source === exit.source && e !== exit);
  const labels = ad.renderer.edgeLabels(body);
  expect(labels.length).toBe(body.constraint ? 2 : 1);
  for (const l of labels) {
    expect(exit.points[1][0]).toBeGreaterThan(l.x + ad.text.textWidth(l.text, ad.STYLE.labelSize) + 2);
  }
  exit.points[1][0] += 17;
  exit.points[2][0] += 17;
  const saved = JSON.stringify(exit.points);
  ad.geometry.routeAll(m);
  expect(JSON.stringify(exit.points)).toBe(saved);
});

it.each(['smart','structured'])('keeps colored canvas headers and monochrome SVG in %s mode', layout => {
  const sample = bridge.examples().find(e => e.name.startsWith('Partition dimensions ('));
  const model = loadActivityLib('model.js');
  const doc = model.prepare(bridge.fromProcessAlgebra(sample.pa, sample.context, layout)).doc;
  const drawing = model.toDrawing(doc);
  const canvas = bridge.drawingMarkup(drawing);
  expect(canvas).toContain('#e9eff8');
  expect(canvas).toContain('#e6f4f1');
  const exported = bridge.exportSVG(drawing, 'A & B');
  expect(exported).toContain('<title>A &amp; B</title>');
  expect(exported).not.toMatch(/#e9eff8|#e6f4f1/);
  // Each render allocates a fresh marker ID. Compare its references as well.
  const marker = svg => svg.match(/<marker id="([^"]+)"/)[1];
  expect(exported).toContain(canvas.replaceAll(marker(canvas), marker(exported))
    .replace(/#e9eff8|#e6f4f1/g, '#fff'));
  for (const word of ['Customer','Warehouse','Planning','Delivery']) expect(exported).toContain(word);
});

it('wraps supplementary characters whole even below one em', () => {
  const ideograph = '\u{20000}';
  expect(ad.text.wrapText(ideograph + 'A', 8, 10)).toEqual([ideograph, 'A']);
  expect(ad.text.wrapText('A' + ideograph + 'B', 10, 10)).toEqual(['A', ideograph, 'B']);
});

it('retains word boundaries, explicit lines and full-width characters', () => {
  expect(ad.text.wrapText('hello world\n\u4e2d\u6587\u5b57', 25, 10))
    .toEqual(['hello', 'world', '\u4e2d\u6587', '\u5b57']);
});

it('splits a long identifier without losing or duplicating characters', () => {
  const label = 'W'.repeat(10001);
  const lines = ad.text.wrapText(label, 100, 10);
  expect(lines).toHaveLength(1001);
  expect(lines.join('')).toBe(label);
  expect(lines.every(s => ad.text.textWidth(s, 10) <= 100)).toBe(true);
});
