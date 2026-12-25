import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/assignment2-de-order.json';
import { loadSavedDocument, exportDocument } from '../../src/model/serialization';
import { projectNavigationGraph, nearestRegionBoundary } from '../../src/model/navigationProjection';
import { projectVisibleGraph } from '../../src/model/visibleProjection';
import { smdViewAdapter } from '../../src/shared/hierarchy/adapters/smd/view';
import { readScope, restoreScope } from '../../src/shared/hierarchy/adapters/smd/scope';
import { drawEdges, zoomAt } from '../../src/editor/geometry';
import { exportView, readViewFile } from '../../src/shared/namedViews/portable';
import { capture, emptySession, materialize, saveView } from '../../src/shared/namedViews/store';
import type { Camera } from '../../src/shared/namedViews/types';
import type { SubmachineDisplayMode } from '../../src/types/graph';

const load = () => loadSavedDocument(fixture);
const project = (mode: SubmachineDisplayMode) => {
  const doc=load(), view=restoreScope(doc,{rootId:null,depth:null,expansion:{},modes:{order:mode}});
  return { doc, view, graph:smdViewAdapter.project(doc,view) };
};
const camera: Camera={scale:8,pan:{x:-32,y:57},center:{x:54,y:30.375},canvas:{width:800,height:600},scroll:[]};

describe('D/E Assignment 2 navigation',()=>{
  it('recognizes stable submachine IDs and preserves the expanded source geometry',()=>{
    const doc=load(),before=structuredClone(doc);
    expect(doc.regions.map(r=>r.submachineId)).toEqual(['SM-ORDER','SM-PAYMENT']);
    const graph=projectVisibleGraph(doc);
    expect(graph.nodes).toHaveLength(11); expect(graph.edges).toHaveLength(10);
    expect(graph.regions.every(r=>r.hierarchyBoundary)).toBe(true);
    expect(doc).toEqual(before);
  });
  it.each(['collapsed','hidden'] as const)('%s preserves all six crossing transitions and native identities',mode=>{
    const {doc,graph}=project(mode);
    expect(graph.edges).toHaveLength(6);
    expect(graph.edges.filter(e=>e.displayTarget==='order')).toHaveLength(3);
    expect(graph.edges.filter(e=>e.displaySource==='order')).toHaveLength(3);
    for(const edge of graph.edges){
      const original=doc.edges.find(e=>e.id===edge.id)!;
      expect([edge.originalSource,edge.originalTarget]).toEqual([original.source,original.target]);
    }
    expect(graph.nodes.some(n=>n.id==='validate')).toBe(false);
    expect(graph.regions.some(r=>r.id==='order')).toBe(mode==='hidden');
    if(mode==='hidden') expect(graph.regions[0].width).toBe(doc.regions[0].width);
    else expect(graph.nodes.find(n=>n.id==='order')!.width).toBeLessThan(doc.regions[0].width);
  });
  it('fades interiors but retains geometry, full edge set and solid parent boundary',()=>{
    const {doc,graph}=project('faded');
    expect(graph.nodes).toHaveLength(11); expect(graph.edges).toHaveLength(10);
    expect(graph.nodes.find(n=>n.id==='validate')!.opacity).toBeLessThan(.5);
    expect(graph.nodes.find(n=>n.id==='cart')!.opacity).toBe(1);
    expect(graph.regions[0]).toMatchObject({width:doc.regions[0].width,hierarchyBoundary:false,opacity:1});
    expect(graph.edges.filter(e=>e.opacity!<.5)).toHaveLength(4);
  });
  it('recursively compacts children and scales paths and label geometry without layout regeneration',()=>{
    const doc=load(),before=structuredClone(doc);
    const view=restoreScope(doc,{rootId:null,depth:null,expansion:{},modes:{order:'compact',payment:'compact'}});
    const graph=smdViewAdapter.project(doc,view);
    const first=graph.nodes.find(n=>n.id==='validate')!;
    const leaf=graph.nodes.find(n=>n.regionId==='payment')!;
    expect(leaf.coordinateScale!).toBeLessThan(first.coordinateScale!);
    expect(first.coordinateScale!).toBeLessThan(1);
    expect(graph.regions[0].width).toBeLessThan(doc.regions[0].width);
    expect(graph.nodes).toHaveLength(11); expect(graph.edges).toHaveLength(10);
    const labels=drawEdges(graph).filter(e=>e.edge.coordinateScale!<1 && e.labelBox);
    expect(labels.length).toBeGreaterThan(0);
    expect(doc).toEqual(before);
    const expanded=smdViewAdapter.project(doc,restoreScope(doc,{rootId:null,depth:null,expansion:{},modes:{order:'expanded',payment:'expanded'}}));
    expect(expanded).toEqual(projectVisibleGraph(doc));
  });
  it.each([1,2,3])('depth %i reveals exactly the intended levels',depth=>{
    const doc=load(),view=restoreScope(doc,{rootId:null,depth,depthConvention:'visible-levels',expansion:{}});
    const graph=smdViewAdapter.project(doc,view);
    expect(graph.regions.map(r=>r.id)).toEqual(['order','payment'].slice(0,depth-1));
    expect(graph.nodes.some(n=>n.id==='validate')).toBe(depth>=2);
    expect(graph.nodes.some(n=>n.regionId==='payment'&&n.kind==='state')).toBe(depth>=3);
  });
  it('chooses the nearest of overlapping hit areas independent of paint order',()=>{
    const graph=project('expanded').graph;
    const r=graph.regions[0],other={...r,id:'close',x:r.x+6};
    expect(nearestRegionBoundary([r,other],{x:r.x+1,y:r.y+50},5)).toBe(r.id);
    expect(nearestRegionBoundary([other,r],{x:r.x+5,y:r.y+50},5)).toBe(other.id);
    expect(nearestRegionBoundary([r],{x:r.x+15,y:r.y+50},5)).toBeUndefined();
  });
  it('shows only the focused branch plus six read-only peripheral references',()=>{
    const doc=load(),before=structuredClone(doc);
    const graph=projectNavigationGraph(doc,'order',true);
    const peripheral=graph.nodes.filter(n=>n.external);
    expect(peripheral).toHaveLength(6);
    expect(peripheral.filter(n=>n.external?.direction==='incoming')).toHaveLength(3);
    expect(graph.edges.filter(e=>e.isPeripheral)).toHaveLength(6);
    for(const n of peripheral){
      const e=doc.edges.find(e=>e.id===n.external!.transitionId)!;
      expect(n.external!.endpointId).toBe(n.external!.direction==='incoming'?e.source:e.target);
    }
    expect(graph.regions[0].parentId).toBeNull();
    expect(graph.nodes.some(n=>n.id==='cart')).toBe(false);
    expect(projectNavigationGraph(doc,'payment',true).regions.map(r=>r.id)).toEqual(['payment']);
    expect(projectNavigationGraph(doc,'order',false).nodes.every(n=>!n.external)).toBe(true);
    expect(doc).toEqual(before);
  });
  it('round-trips standalone display, scope, viewport, semantic and layout fields',()=>{
    const doc=load(),view=restoreScope(doc,{rootId:'order',depth:3,expansion:{},modes:{payment:'faded'},showExternalConnections:true,depthConvention:'visible-levels'});
    const serialized=exportDocument({...smdViewAdapter.apply(doc,view),navigation:{rootId:'order',depth:3,showExternalConnections:true,depthConvention:'visible-levels',camera}});
    const opened=loadSavedDocument(serialized);
    expect(opened.navigation?.camera).toEqual(camera);
    expect(opened.nodes).toEqual(doc.nodes);expect(opened.edges).toEqual(doc.edges);
    expect(smdViewAdapter.project(opened,smdViewAdapter.read(opened))).toEqual(smdViewAdapter.project(doc,view));
  });
  it('keeps presentation out of Named View revision content and restores it',()=>{
    const doc=load();const s=emptySession();
    const view=restoreScope(doc,{rootId:'order',depth:3,expansion:{},modes:{payment:'compact'},showExternalConnections:true});
    const snap=capture(s,'state-machine',{...smdViewAdapter.apply(doc,view)},{camera,hierarchy:readScope(doc,view)});
    const saved=saveView(s,snap,'D/E compact');
    const restored=loadSavedDocument(materialize(snap.revision,saved.views[0]));
    expect(saved.views[0].display).toMatchObject({modes:{payment:'compact'},showExternalConnections:true});
    expect((snap.revision.drawing.regions as {displayMode?:string}[]).every(r=>!r.displayMode)).toBe(true);
    expect(restored.regions.find(r=>r.id==='payment')!.displayMode).toBe('compact');
    expect(readViewFile(JSON.parse(exportView(saved,saved.views[0]))).camera.scale).toBe(8);
    expect(zoomAt({x:0,y:0,scale:4},{x:20,y:30},2,4096).scale).toBe(8);
  });
});
