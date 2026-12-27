import {libraryContext} from '../../src/activity/libraryBindings';
import { it,expect } from 'vitest';
import { checkProcessDocument,diagramCheckOptions } from '../../src/conversion/processDocument';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { generateActivityProjection,verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity,restoreActivity,saveActivity } from '../../src/activity/semanticPersistence';
import { editData } from '../../src/activity/semanticData';
import { loadActivityLib } from './loadActivityLib';
import fixture from '../../fixtures/rs-order-conversion.smd.json';
import rows from './phase7Cases.cjs';
const uml=loadActivityLib('uml-bridge.js'),model=loadActivityLib('model.js');
function inputFor(source){
 const context=structuredClone(fixture.meta.context);
 if(source.includes('ref Prepare'))context.definitions={Prepare:{kind:'AD',source:'i1 . C'}};
 if(source.includes('i5'))context.interactions.i5='Archive';
 return {source,name:'AD',context};
}
function checkBoth(p,route,check){
 const checked=checkProcessDocument(p.source,'AD',diagramCheckOptions({...p,context:libraryContext(p.context)}));
 expect(checked.compatible).toBe(true);
 const {input,projection}=route==='common'?(()=>{
   const input=JSON.parse(generateProcessDiagram(p,'activity').file);
   return {input,projection:restoreActivity(input,uml)};
 })():generateActivityProjection(p,'smart',uml,{checked});
 const {doc}=model.prepare(input);
 expect(projection.path).not.toBe('legacy');
 verifyActivityPreview(doc,projection);
 check(doc);
 const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection))),uml);
 for(const mode of ['smart','structured']){
   const fresh=model.prepare(freshActivity(saved,mode,uml)).doc;
   verifyActivityPreview(fresh,saved);
   check(fresh);
   expect(fresh.edges.map(e=>[e.id,e.kind,e.from,e.to,e.handler,e.triggerEdgeId,e.interruptRegionId])).toEqual(
     doc.edges.map(e=>[e.id,e.kind,e.from,e.to,e.handler,e.triggerEdgeId,e.interruptRegionId]));
   expect(uml.exportSVG(model.toDrawing(fresh))).not.toMatch(/NaN|Infinity/);
 }
 return {doc,projection};
}
for(const [source,events] of [
 ['([interrupt[i2:i3 . C]]: i1)',['interrupt:i2']],
 ['([interrupt[i2:i3]]: i1)',['interrupt:i2']],
 ['([accept[i2:i3]]: i1)',['control:i2']],
 ['([catch["PaymentError":i3]]: i1)',['exception:PaymentError']],
 ['([interrupt[i2:ref Prepare]]: i1)',['interrupt:i2']],
 ['([catch["E":i2,"F":i3]]: i1)',['exception:E','exception:F']],
 ['([interrupt[i1:i2]]: i1)',['interrupt:i1']],
 ['([interrupt[i2:i3],accept[i4:i5]]: i1)',['control:i4','interrupt:i2']],
 ['([interrupt[i2:i3,i4:i5]]: i1)',['interrupt:i2','interrupt:i4']],
 ['([accept[i2:i3]]: ([catch["PaymentError":i5]]: i1))',['control:i2','exception:PaymentError']],
])it.each(['native','common'])('%s handles '+source,route=>{
 const {projection}=checkBoth(inputFor(source),route,d=>{
   const edges=d.edges.filter(e=>e.handler);
   expect(edges.map(e=>e.kind+':'+e.handler.event).sort()).toEqual(events);
   for(const e of edges){
     if(e.kind==='exception')expect(e.targetPin).toBeTruthy();
     if(e.kind==='interrupt')expect(d.regions.some(r=>r.id===e.interruptRegionId)).toBe(true);
   }
   expect(d.nodes.some(n=>n.interaction==='i1')).toBe(true);
 });
 expect(projection.path).toBe('handlers');
});
for(const source of ['i1 par i1','i1 par 0','ref Prepare par i1','fork(i1,i2) >> join','fork(i1 . 0, i2 . 0)']){
 it.each(['native','common'])('%s keeps fork and final identity in '+source,route=>{
   checkBoth(inputFor(source),route,d=>{
     expect(d.nodes.filter(n=>n.type==='fork')).toHaveLength(1);
     if(source==='i1 par i1')expect(new Set(d.nodes.filter(n=>n.interaction==='i1').map(n=>n.id)).size).toBe(2);
     if(source.includes('ref'))expect(d.nodes.some(n=>n.ref==='Prepare'||n.label==='Prepare')).toBe(true);
     if(source.includes('0'))expect(d.nodes.filter(n=>n.type==='flowFinal')).toHaveLength(source.includes('fork')?2:1);
     if(source.startsWith('fork'))expect(d.nodes.filter(n=>n.type==='join')).toHaveLength(source.includes('join')?1:0);
   });
 });
}
it.each(['common','native'])('%s rejects open continuation arms without synthesizing a join',route=>{
 const p=inputFor('fork(i1 . C,i2 . C)');
 expect(checkProcessDocument(p.source,'AD').compatible).toBe(true);
 expect(()=>route==='common'?generateProcessDiagram(p,'activity'):generateActivityProjection(p,'smart',uml)).toThrow(/unsynchronised fork/);
});
function traversal(id='e1'){
 const p=structuredClone(rows.find(r=>r.id==='8.3'&&r.arm==='B').p);
 const data=p.context.options.dataBindings;
 data.structured[0].members.push('n2');
 data.interruptBindings=[{regionId:'group',exitEdgeId:'e2',triggerEdgeId:id}];
 return p;
}
for(const id of ['e1','e2'])it.each(['common','native'])('%s observes '+id+' and marks only e2',route=>{
 const {doc,projection}=checkBoth(traversal(id),route,d=>{
   expect(d.edges.filter(e=>e.kind==='interrupt').map(e=>[e.id,e.triggerEdgeId])).toEqual([['e2',id]]);
   expect(d.edges.find(e=>e.id==='e1').kind).toBe('control');
 });
 const duplicate={...doc.edges.find(e=>e.id==='e1'),id:'twin',name:'same'};
 doc.edges.find(e=>e.id==='e1').name='same';
 doc.edges.push(duplicate);
 const e=doc.edges.find(e=>e.id==='e2');
 e.triggerEdgeId='twin';
 const next=editData(projection,doc);
 expect(next.graph.edges.find(e=>e.id==='e2').triggerEdgeId).toBe('twin');
 doc.edges=doc.edges.filter(e=>e.id!=='twin');
 expect(()=>editData(next,doc)).toThrow();
});
it.each(['unknown','ambiguous','outside'])('rejects %s traversal bindings',kind=>{
 const p=traversal(kind==='outside'?'e3':kind==='unknown'?'missing':'e1');
 if(kind==='ambiguous')p.context.options.dataBindings.interruptBindings[0].triggerUsageId='S1';
 expect(()=>generateActivityProjection(p,'smart',uml)).toThrow();
});
import {weakPlan,confirmOrder} from '../../src/activity/weakPlan';
import {weakGraph} from '../../src/activity/weakSequence';

for(const [source,values,want] of [
 ['i1 seq (ref Prepare)',['p','p','r'],['01']],
 ['ref Prepare seq ref Prepare',['p','q','q','p'],['03','12']],
 ['i1 seq (i2 >> i3)',['p','p','q'],['01','02','12']],
])it.each(['native','common'])('%s retains all and only reachable pairs in '+source,route=>{
 const context={definitions:{Prepare:{kind:'AD',source:'ref Inner'},Inner:{kind:'AD',source:'i2 par i3'}}};
 const plan=weakPlan(source,context);
 context.weakSequence=confirmOrder(plan,values);
 const project={source,context,name:'Order'};
 const check=d=>{
   const reach=[];
   for(const [i] of plan.sites.entries()){
     const seen=new Set(['a'+i]);
     for(const n of seen)for(const e of d.edges)if(e.from===n)seen.add(e.to);
     for(const [j] of plan.sites.entries())if(i!==j&&seen.has('a'+j))reach.push(String(i)+j);
   }
   expect(reach).toEqual(want);
 };
 const {input,projection}=route==='native'?generateActivityProjection(project,'smart',uml):(()=>{
   const input=JSON.parse(generateProcessDiagram(project,'activity').file);
   return {input,projection:restoreActivity(input,uml)};
 })();
 const doc=model.prepare(input).doc;
 check(doc);
 const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection))),uml);
 for(const mode of ['smart','structured']){
   const fresh=model.prepare(freshActivity(saved,mode,uml)).doc;
   check(fresh);verifyActivityPreview(fresh,saved);
 }
 if(source.startsWith('ref'))expect(plan.sites[0].callPath).not.toEqual(plan.sites[2].callPath);
 if(source.includes('ref')){
   context.definitions.Inner.source='i2 >> i3';
   expect(()=>weakGraph(source,context.weakSequence,context)).toThrow();
 }
});
it.each(['i1 seq (i2 alt[x,y] (i3 . 0))','i1 seq (loop(2,4)[ok]: i2 . 0)','i1 seq ref R','i1 seq (i2 . 0)'])('does not invent conditional events for %s',source=>{
 expect(()=>weakPlan(source,{definitions:{R:{kind:'AD',source:'ref R'}}})).toThrow();
});
