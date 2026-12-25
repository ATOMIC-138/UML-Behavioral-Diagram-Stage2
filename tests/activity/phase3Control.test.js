import {it,expect} from 'vitest';
import {loadActivityLib} from './loadActivityLib';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {editData,dataGraph} from '../../src/activity/semanticData';
import {saveActivity,restoreActivity,freshActivity} from '../../src/activity/semanticPersistence';
import {checkProcessDocument} from '../../src/conversion/processDocument';
import sample from './structuredSample.cjs';

const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
function start(project){
  const {input,projection}=generateActivityProjection(project,'smart',uml);
  expect(projection.path).toBe('data');
  return {doc:model.prepare(input).doc,projection};
}
function verify({doc,projection}){
  const edited=editData(projection,doc);
  const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),edited))),uml);
  for(const mode of ['smart','structured']){
    const fresh=model.prepare(freshActivity(saved,mode,uml)).doc;
    verifyActivityPreview(fresh,saved);
    expect(dataGraph(fresh)).toEqual(edited.graph);
  }
}
it('generates one root and one nested entry, never cloning on fresh projection',()=>{
  const project=structuredClone(sample);
  project.context.options.dataBindings.structured[1].entry='n2';
  const state=start(project);
  expect(state.doc.nodes.filter(n=>n.type==='initial')).toHaveLength(2);
  state.doc.regions.find(r=>r.id==='inner').label='Renamed';
  verify(state);
  state.doc.nodes.push({id:'duplicate',type:'initial'});
  expect(()=>dataGraph(state.doc)).toThrow(/initial/);
});
it('preserves dependency boundary by refusing unsupported AD seq instead of strict lowering',()=>{
  expect(checkProcessDocument('i1 seq i2','AD').compatible).toBe(false);
  expect(checkProcessDocument('i1 strict i2','AD').compatible).toBe(true);
  expect(()=>generateActivityProjection({source:'i1 seq i2',name:'seq',context:{}},'smart',uml)).toThrow();
});
it.each(['createObject','destroyObject','readVariable','valueSpecification','writeVariable','addVariableValue','removeVariableValue','clearVariableValue'])('keeps typed %s usages local',kind=>{
  const output=['createObject','readVariable','valueSpecification'].includes(kind);
  const state=start({name:'special',source:'iWork . iWork . C',context:{interactions:{
    iWork:{kind,target:'Order',[output?'outputs':'inputs']:['item : Order']}
  }}});
  const [first,second]=state.doc.nodes.filter(n=>n.specialAction);
  second.specialAction.target='next';
  expect(first.specialAction.target).toBe('Order');
  expect(second.specialAction).toMatchObject({libraryId:'iWork',kind,usageId:second.id});
  verify(state);
  expect(uml.exportSVG(model.toDrawing(state.doc))).toContain(kind);
  second.specialAction.pinId='wrong';
  expect(()=>dataGraph(state.doc)).toThrow(/specialized/);
});
it('preserves additional input across reconnection and rejects duplicate or misdirected roles',()=>{
  const source='(i1 . C) alt [yes, else] (i2 . C)';
  const decision=uml.fromProcessAlgebra(source,{},'smart').nodes.find(n=>n.type==='decision');
  const state=start({name:'decision',source,context:{options:{dataBindings:{
    nodes:['a','b'].map(id=>({id,type:'object',label:id})),
    edges:[{id:'aux',from:'a',to:decision.id,decisionInput:true}]
  }}}});
  const e=state.doc.edges.find(e=>e.id==='aux');
  e.from='b';
  verify(state);
  expect(uml.exportSVG(model.toDrawing(state.doc))).toContain('decisionInputFlow');
  state.doc.edges.push({...e,id:'duplicate'});
  expect(()=>dataGraph(state.doc)).toThrow(/unique/);
  state.doc.edges.pop();
  e.to='a';
  expect(()=>dataGraph(state.doc)).toThrow(/decision/);
});
