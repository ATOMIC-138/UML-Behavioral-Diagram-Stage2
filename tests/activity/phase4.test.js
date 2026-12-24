import { it, expect } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';
import example from '../../examples/group-c-libraries/LibraryExample.json';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
function round(source, library, context={}) {
  const {input, projection}=generateActivityProjection({source,context:{interactions:{},library,...context}},'smart',uml);
  const saved=JSON.parse(JSON.stringify(saveActivity(model.serialize(model.prepare(input).doc),projection)));
  return freshActivity(restoreActivity(saved,uml),'structured',uml);
}
const nested='([interrupt[iCancel: iRecover . C]]: ([accept[I1: iHandle . C]]: ([catch["B2": iRefund . C]]: iCheck . iPay . C)))';
it('links nested condition, classifier and non-cancelling event by ID',()=>{
  const options={regionConditions:{iCancel:'C1'}};
  const graph=round(nested,example,{options});
  expect(graph.edges.filter(e=>e.handler).map(e=>e.handler.targetId).sort()).toEqual(['B2','C1','I1']);
  expect(graph.edges.find(e=>e.handler?.kind==='accept').kind).toBe('control');
});
it.each(['B2','I1'])('rejects deleted handler %s',id=>{
  expect(()=>round(nested.replace(id,'iMissing'),example,{options:{regionConditions:{iCancel:'C1'}}})).toThrow();
});

it('resolves an existing exit from an AD usage site',()=>{
  const library=structuredClone(example);
  library.usages[0].sites.push({diagram:'AD',element:'n1',id:'S4'});
  const dataBindings={nodes:[],edges:[],structured:[{id:'group',kind:'interruptible',members:['n1']}],
    interruptBindings:[{regionId:'group',exitEdgeId:'e1',triggerUsageId:'S4'}]};
  const graph=round('i1 . i2 . C',library,{options:{dataBindings}});
  expect(graph.edges.filter(e=>e.kind==='interrupt')).toMatchObject([{id:'e1',from:'n1',to:'n2',triggerUsageId:'S4'}]);
});

function processGraph(library,index=1){
  const p=library.processes[index];
  return round(p.expression,library,{processId:p.id});
}
it('projects StationLab sites independently',()=>{
  const nodes=processGraph(example).nodes.filter(n=>n.libraryBinding);
  expect(nodes.map(n=>[n.usageId,n.invocation.operationRefId,n.invocation.receiverRoleId])).toEqual([
    ['S1','OP1','left'],['S2','OP1','right'],['S3','OP1','left']]);
});
it('navigates the referenced process by stable ID',()=>{
  expect(processGraph(example,0).nodes.find(n=>n.ref)).toMatchObject({targetProcessId:'P2',referenceId:'PR1'});
});
it('imports shared behavior pins and results',()=>{
  const lib=structuredClone(example);
  lib.interactions=[{id:'I1',name:'Read',behavior:{reference:'Acquire'},arguments:['port'],returnValue:'value',
    ad:{inputs:['port : Port'],outputs:['value : Sample']}}];
  const n=processGraph(lib).nodes.find(n=>n.usageId==='S2');
  expect(n.invocation).toMatchObject({kind:'behavior',reference:'Acquire',arguments:['port'],returnValue:'value'});
  expect(n.pins).toHaveLength(2);
});

import { exportProcessBindings } from '../../src/activity/libraryBindings';
it('writes a rebound ref through Group C without mutating the input',()=>{
  const library=structuredClone(example);
  library.processes.push({name:'Next',id:'P3',expression:'i2 . C',references:[]});
  const graph=processGraph(library,0);
  Object.assign(graph.nodes.find(n=>n.ref),{targetProcessId:'P3',ref:'Next'});
  const result=exportProcessBindings(graph,{library,processId:'P1'});
  expect(result.processes[0].expression).toBe('ref Next');
  expect(library.processes[0].expression).toBe('ref Acquire');
  expect(processGraph(result,0).nodes.find(n=>n.ref).targetProcessId).toBe('P3');
});
it('preserves specialized targets and typed outputs',()=>{
  const lib=structuredClone(example);
  lib.interactions=[{id:'I1',name:'Read',receiverTypeId:'B2',ad:{kind:'createObject',outputs:['sensor : Sensor']}}];
  expect(processGraph(lib).nodes.find(n=>n.usageId==='S2').specialAction.target).toBe('B2');
});
it('rejects missing operations',()=>{
  const lib=structuredClone(example);
  lib.interactions[0].operationRefId='B2';
  expect(()=>processGraph(lib)).toThrow(/operation/);
});

it('checks condition IDs independently of clause text and result rebinding',()=>{
  const {source,context}=structuredClone(require('./conditionalSample.cjs'));
  const clauses=context.options.dataBindings.structured[0].conditional.clauses;
  clauses[0].conditionId='C1';
  clauses[1].conditionId='C2';
  clauses[1].bindings[0].result='fee';
  clauses[1].bindings[1].result='price';
  expect(round(source,example,context).regions.find(r=>r.conditional).conditional.clauses).toEqual(clauses);
  clauses[0].conditionId='absent';
  expect(()=>round(source,example,context)).toThrow(/condition/);
});
it('checks feature and element references for multiple boundary collections',()=>{
  const {source,context}=structuredClone(require('./expansionCollections.cjs'));
  const library=structuredClone(example);
  const refs=context.options.dataBindings.collectionRefs={};
  for(const [key,name] of [['items','Order'],['taxes','Tax'],['invoices','Invoice']]){
    const id='type-'+key;
    library.structure.push({id,name,recordFamily:'definitions',kind:'block'},
      {id:key,name:'batch',recordFamily:'features',kind:'value',typeId:id});
    refs[key]={collectionId:key,elementTypeId:id};
  }
  expect(round(source,library,context).nodes.filter(n=>n.boundary?.collectionId)).toHaveLength(3);
  refs.items.elementTypeId='B2';
  expect(()=>round(source,library,context)).toThrow(/collection/);
  refs.items.collectionId='missing';
  expect(()=>round(source,library,context)).toThrow(/collection/);
});

import { inspectWeakOperands } from '../../src/activity/weakSequenceInspection';
import { checkProcess } from '../../src/conversion/processCompatibility';
it('retains real operand boundaries without granting AD compatibility',()=>{
  const source='i1 seq (i1 par i2)';
  expect(inspectWeakOperands(source).map(x=>x.text)).toEqual(['i1','(i1 par i2)']);
  expect(checkProcess(source,'SD').compatible).toBe(true);
  expect(checkProcess(source,'AD').compatible).toBe(false);
  expect(()=>generateActivityProjection({source,context:{}},'smart',uml)).toThrow();
  expect(checkProcess('i1 strict i2','AD').compatible).toBe(true);
  expect(()=>inspectWeakOperands('i1 strict i2')).toThrow();
  expect(()=>inspectWeakOperands('i1 seq')).toThrow();
});

it('rejects swapped ordinals even for identical tokens',()=>{
  const lib=structuredClone(example);
  lib.usages[0].sites.reverse().forEach((s,i)=>s.ordinal=i);
  expect(()=>processGraph(lib)).toThrow(/site/);
});
it('rejects a non-role structure reference',()=>{
  const lib=structuredClone(example);
  lib.usages[0].sites[0].bindings.roleId='B2';
  expect(()=>processGraph(lib)).toThrow(/role/);
});
