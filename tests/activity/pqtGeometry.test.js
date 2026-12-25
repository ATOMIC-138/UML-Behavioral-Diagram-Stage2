import { describe, expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';

const M = loadActivityLib('model.js');
const L = loadActivityLib('layout-engine.js');
const samples = loadActivityLib('samples.js');
const small = () => M.prepare(samples.get('small')).doc;
const feedback = {
  lanes: Array.from({ length: 4 }, (_, i) => ({ id: 'L' + i, name: 'Lane ' + i })),
  nodes: Array.from({ length: 8 }, (_, i) => ({ id: 'N' + i, lane: 'L' + (i % 4), label: 'Step ' + i })),
  edges: ['01','12','23','34','45','56','67','63','51','72','30'].map(([s,t],i) =>
    ({ id: 'e' + i, from: 'N' + s, to: 'N' + t })),
};

function move(doc, id, x, y) {
  const before = structuredClone(doc.nodes);
  M.moveNode(doc, id, x, y);
  M.rerouteObstructedEdges(doc, before);
}
function expectOutside(doc, edge, node) {
  const p = M.edgePoints(doc, edge);
  expect(p.length).toBeGreaterThan(1);
  for (let i = 1; i < p.length; i++) {
    const a = p[i-1], b = p[i];
    expect(a.x === b.x || a.y === b.y).toBe(true);
    expect(Math.max(a.x,b.x) > node.x && Math.min(a.x,b.x) < node.x + node.width &&
      Math.max(a.y,b.y) > node.y && Math.min(a.y,b.y) < node.y + node.height).toBe(false);
  }
}

describe('PQT geometry after editing', () => {
  it('PQT-01 handles coincident, short, overlapping and self-loop ports', () => {
    const s = {id:'s', x:120, y:120, width:96, height:40};
    for (const t of [s,...[0,70,96,97,122].map(dx => ({...s, id:'t', x:s.x+dx}))]) {
      const route = L.routeEdge(s,t,[s,t],{sourcePort:{side:'right'},targetPort:{side:'left'}});
      const pts = L.edgePolyline(route,s,t);
      expect(L.validTerminals(pts,s,t,route.sourcePort,route.targetPort,16)).toBe(true);
      expect(pts.length).toBeGreaterThan(1);
    }
  });
  it('PQT-03 counts interior clips and diagonal segments, excluding boundary contact', () => {
    const box = {x:0,y:0,width:20,height:10};
    expect(L.segmentHitsBox({x:-5,y:0},{x:25,y:0},box)).toBe(false);
    expect(L.segmentHitsBox({x:0,y:5},{x:-1,y:5},box)).toBe(false);
    expect(L.segmentHitsBox({x:-5,y:0.1},{x:25,y:0.1},box)).toBe(true);
    const d = small(), e = d.edges[1], [a] = M.edgePoints(d,e);
    e.waypoints[0].x = a.x+0.25;
    expect(L.computeMetrics(d).illegalDiagonals).toBeGreaterThan(0);
  });
  it('PQT-03 retains valid manual tracks through resizing, reordering and self-loop edits', () => {
    const d = small(), edge = d.edges[1], drag = M.beginSegmentDrag(d,edge,1);
    M.dragSegment(edge,drag,191);
    M.endSegmentDrag(edge,drag);
    const y = edge.waypoints[0].y;
    M.resizeLane(d,'a',255);
    M.reorderLanes(d,['b','a']);
    expect(edge.manual).toBe(true);
    expect(edge.waypoints[0].y).toBe(y);
    const loop = M.addEdge(d,'login','login');
    loop.manual = true;
    const n = M.nodeById(d,'login');
    move(d,'login',n.x-12,n.y+3);
    expectOutside(d,loop,n);
    expect(loop.manual).toBe(true);
    expect(L.computeMetrics(d)).toMatchObject({sourcePenetrations:0,targetPenetrations:0,illegalDiagonals:0});
  });
  it('PQT-05 handles tall labels, inserted nodes and manual dimensions in the saved geometry', () => {
    const d = small(), n = d.nodes[1];
    M.addNode(d,{x:n.x,y:n.y,lane:n.lane});
    expect(L.computeMetrics(d).nodeOverlaps).toBe(0);
    for (const props of [{height:450},{label:'測試 Long text '.repeat(35)},{type:'decision'}]) {
      M.updateNode(d,n.id,props);
      expect(L.computeMetrics(d)).toMatchObject({nodeOverlaps:0,nodesOutsideLane:0,illegalDiagonals:0});
      expect(M.prepare(M.serialize(d)).doc.nodes).toEqual(d.nodes);
    }
  });
  it('PQT-08 separates nonincident runs after the dense N11 drag', () => {
    const d = M.prepare({...feedback,nodes:Array.from({length:12},(_,i) =>
      ({id:'N'+i,lane:'L'+(i%4),label:'Step '+i})), edges:Array.from({length:32},(_,i) =>
      ({id:'e'+i,from:'N'+Math.floor(i/4),to:'N'+(4+4*Math.floor(i/16)+i%4)}))}).doc;
    move(d,'N11',69,162);
    let shared = 0;
    for (const [i,e] of d.edges.entries()) for (const f of d.edges.slice(i+1)) {
      if ([e.from,e.to].some(id => id === f.from || id === f.to)) continue;
      const p = M.edgePoints(d,e), q = M.edgePoints(d,f);
      for (let j=1;j<p.length;j++) for (let k=1;k<q.length;k++) {
        const pts = [p[j-1],p[j],q[k-1],q[k]];
        for (const axis of ['x','y']) {
          if (!pts.every(a => a[axis] === pts[0][axis])) continue;
          const [a,b,c,h] = pts.map(pt => pt[axis === 'x' ? 'y' : 'x']);
          const len = Math.min(Math.max(a,b),Math.max(c,h))-Math.max(Math.min(a,b),Math.min(c,h));
          if (len > 4) shared += len;
        }
      }
    }
    expect(shared).toBeLessThanOrEqual(204);
    expect(L.computeMetrics(d).edgeNodeIntersections).toBe(0);
  });
  it('PQT-01 rejects the feedback e9 detour through the entire target', () => {
    const d = M.prepare(feedback).doc;
    move(d, 'N3', 487, 646);
    const e = d.edges.find(e => e.id === 'e9');
    expectOutside(d, e, M.nodeById(d, 'N2'));
    expectOutside(d, e, M.nodeById(d, 'N7'));
  });
  it('PQT-03 detects inward stubs, then repairs the historical manual route locally', () => {
    const d = small(), e = d.edges[1];
    Object.assign(d.nodes[1], { x:65, y:189, width:114, height:46 });
    Object.assign(d.nodes[2], { x:239, y:244 });
    Object.assign(e, { manual:true, sourcePort:{side:'bottom',ratio:66/114},
      targetPort:{side:'top',ratio:50/101}, waypoints:[{x:131,y:225},{x:289,y:225}] });
    expect(L.computeMetrics(d).sourcePenetrations).toBeGreaterThan(0);
    M.updateEdgesForNode(d, 'login');
    expectOutside(d, e, d.nodes[1]);
    expectOutside(d, e, d.nodes[2]);
    expect(e.manual).toBe(true);
    expect(M.edgePoints(d,e)[1].y).toBeGreaterThan(235);
  });
  it('PQT-04 packs concurrent nodes and reroutes the affected lanes', () => {
    for (const sample of samples.list) {
      for (const lane of sample.lanes) {
        const d = M.prepare(samples.get(sample.name)).doc;
        M.resizeLane(d, lane.id, 0);
        expect(L.computeMetrics(d)).toMatchObject({nodeOverlaps:0,edgeNodeIntersections:0,
          sourcePenetrations:0,targetPenetrations:0,illegalDiagonals:0,nodesOutsideLane:0});
      }
    }
  });
  it('PQT-05 fits resized nodes and counts partial overflow', () => {
    const d = small();
    d.nodes[1].width = 150;
    expect(L.computeMetrics(d).nodesOutsideLane).toBe(1);
    M.updateNode(d, 'login', { width:300 });
    expect(L.computeMetrics(d).nodesOutsideLane).toBe(0);
  });
  it('PQT-06 finds a usable port in a narrow gap', () => {
    const d = small();
    move(d, 'menu', 204, 168);
    expect(L.computeMetrics(d).edgeNodeIntersections).toBe(0);
  });
  it('PQT-10 diagnoses missing lanes, bad port ratios and duplicate edge IDs', () => {
    const d = small();
    d.nodes[1].lane = 'other';
    d.edges[1].sourcePort.ratio = 3;
    d.edges.push(structuredClone(d.edges[0]));
    const result = M.prepare(d);
    expect(result.warnings.length).toBeGreaterThanOrEqual(3);
    expect(result.doc.edges[1].sourcePort.ratio).toBeLessThanOrEqual(1);
    expect(L.computeMetrics(result.doc).nodesOutsideLane).toBe(0);
  });
});
