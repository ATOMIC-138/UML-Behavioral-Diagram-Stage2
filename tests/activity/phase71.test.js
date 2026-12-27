import { it,expect } from 'vitest';
import { weakPlan,confirmOrder } from '../../src/activity/weakPlan';
import { weakGraph } from '../../src/activity/weakSequence';
import { generateActivityProjection,verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { checkProcessDocument } from '../../src/conversion/processDocument';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { loadActivityLib } from './loadActivityLib';
import example from '../../examples/group-c-libraries/LibraryExample.json';
import order from '../../fixtures/rs-order-conversion.smd.json';
const uml=loadActivityLib('uml-bridge.js'),model=loadActivityLib('model.js');
const cases=[
 ['i1 seq i2',['p','p'],['01']],
 ['i1 seq (i2 par i3)',['p,q','p','r'],['01']],
 ['(i1 par i2) seq i3',['p','r','p'],['02']],
 ['(i1 par i2) seq (i3 par i4)',['p','r','p','r'],['02','13']],
 ['i1 seq i2 seq i3',['p','r','p'],['02']],
 ['i1 seq (i2 seq i3)',['p','p','p'],['01','02','12']],
 ['(i1 seq i2) par i3',['p','p','p'],['01']],
 ['i1 seq i1',['A','B'],[]],
];
it.each(cases)('retains operands and exact action order in %s',(source,values,want)=>{
  const plan=weakPlan(source,{}),weakSequence=confirmOrder(plan,values);
  const {ast,sites}=weakGraph(source,weakSequence);
  expect(sites.map(s=>source.slice(s.start,s.end))).toEqual(source.match(/i\d/g));
  expect(checkProcessDocument(source,'AD').compatible).toBe(false);
  const project={name:'Order',source,context:{weakSequence}};
  const shared=JSON.parse(generateProcessDiagram(project,'activity').file);
  const {projection,input}=generateActivityProjection(project,'smart',uml);
  const doc=model.prepare(input).doc;
  for(const snapshot of [shared,JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection)))]){
    const state=restoreActivity(snapshot,uml);
    for(const mode of ['smart','structured']){
      const fresh=model.prepare(freshActivity(state,mode,uml)).doc;
      verifyActivityPreview(fresh,state);
      const restored=fresh.meta.source;
      expect(weakGraph(restored.processAlgebra,restored.context.weakSequence).ast).toEqual(ast);
      const reach=[];
      for(const [i,n] of sites.entries()){
        const seen=new Set([n.id]);
        for(const id of seen)for(const e of fresh.edges)if(e.from===id)seen.add(e.to);
        for(const [j,m] of sites.entries())if(i!==j&&seen.has(m.id))reach.push(String(i)+j);
      }
      expect(reach).toEqual(want);
      expect(uml.exportSVG(model.toDrawing(fresh))).not.toMatch(/NaN|Infinity/);
    }
  }
});
it('uses the actor IDs and never label equality',()=>{
  const source='i1 seq i2',context=structuredClone(order.meta.context);
  context.participants.forEach(p=>p.label='Same');
  const plan=weakPlan(source,context);
  expect(plan.sites[0].participants).toEqual(['OrderService','Billing']);
  expect(()=>confirmOrder(plan,['Same','Same'])).toThrow();
  context.weakSequence=confirmOrder(plan,plan.sites.map(s=>s.participants.join(',')));
  const {input}=generateActivityProjection({name:'PI',source,context},'smart',uml);
  expect(input.nodes[0].label).toBe('Prepare invoice');
  context.interactions.i1.to='Changed';
  expect(()=>generateActivityProjection({name:'PI',source,context},'smart',uml)).toThrow();
});
it('matches shared process occurrences by source span, retains operation and rejects stale site bindings',()=>{
  const library=structuredClone(example);
  const source='i1 seq i2 seq i1';
  library.processes[1].expression=source;
  library.usages[0].sites[1].start=14;library.usages[0].sites[1].end=16;
  library.usages[1].sites[0].start=7;library.usages[1].sites[0].end=9;
  const context={library,processId:'P2',interactions:{}};
  const plan=weakPlan(source,context);
  expect(plan.sites.map(s=>s.siteId)).toEqual(['S1','S2','S3']);
  context.weakSequence=confirmOrder(plan,['left','right','left']);
  const p={name:'IUT',source,context};
  const {input,projection}=generateActivityProjection(p,'smart',uml);
  const doc=model.prepare(input).doc;
  expect(doc.nodes.filter(n=>n.libraryBinding).map(n=>[n.usageId,n.invocation.operationRefId,n.invocation.receiverRoleId]))
    .toEqual([['S1','OP1','left'],['S2','OP1','right'],['S3','OP1','left']]);
  const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection))),uml);
  verifyActivityPreview(model.prepare(freshActivity(saved,'structured',uml)).doc,saved);
  context.weakSequence.sites[1].siteId='S1';
  expect(()=>generateActivityProjection(p,'smart',uml)).toThrow();
});
it('rejects cyclic, stale, missing and contradictory dependencies before generation',()=>{
 const s='i1 seq (i2 par i3)',plan=weakPlan(s,{}),data=confirmOrder(plan,['p','p','q']);
 for(const dependencies of [[[0,1],[1,0]],[[0,2]],[],[[1,2]],[[0,1],[0,1]]])
   expect(()=>weakGraph(s,{...data,dependencies})).toThrow();
 expect(()=>confirmOrder(plan,['p','','q'])).toThrow();
 expect(()=>weakGraph(s+' ',data)).toThrow();
});
