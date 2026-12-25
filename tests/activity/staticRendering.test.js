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
