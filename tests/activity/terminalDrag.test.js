import { it, expect } from 'vitest';
import { loadActivityLib } from './loadActivityLib.js';

const M = loadActivityLib('model.js');
const L = loadActivityLib('layout-engine.js');

it.each([[16, 0], [32, 2], [0, 0]])('keeps the dragged segment when the first turn is at %i and index is %i', (offset, index) => {
  const a = { id:'a', type:'action', x:80, y:212, width:88, height:40 };
  const b = { id:'b', type:'action', x:offset ? 56 : 80, y:offset ? 300 : 284, width:88, height:40 };
  const edge = { id:'e', from:'a', to:'b', sourcePort:{side:'bottom',ratio:0.5}, targetPort:{side:'top',ratio:0.5},
    waypoints:offset ? [{x:124,y:252+offset},{x:100,y:252+offset}] : [] };
  const doc = {nodes:[a,b], edges:[edge], regions:[], lanes:[], meta:{}};
  const before = M.edgePoints(doc,edge);
  const drag = M.beginSegmentDrag(doc,edge,index);
  M.dragSegment(edge,drag,176);
  M.endSegmentDrag(edge,drag);
  const points = M.edgePoints(doc,edge);
  expect(points).not.toEqual(before);
  expect(points.some((p,i)=>i && p.x===176 && points[i-1].x===176 && points[i-1].y!==p.y)).toBe(true);
  expect(L.validTerminals(points,a,b,edge.sourcePort,edge.targetPort)).toBe(true);
});
