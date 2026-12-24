import {it,expect} from 'vitest';
import {loadActivityLib} from './loadActivityLib';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {editData,dataGraph} from '../../src/activity/semanticData';
import {saveActivity,restoreActivity,freshActivity} from '../../src/activity/semanticPersistence';
import cases from './phase3Cases.cjs';

const uml=loadActivityLib('uml-bridge.js'),model=loadActivityLib('model.js');
function roundtrip(project,edit){
  const {input,projection}=generateActivityProjection(project,'smart',uml);
  expect(projection.path).toBe('data');
  const doc=model.prepare(input).doc;
  edit(doc,projection);
  const next=editData(projection,doc);
  const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),next))),uml);
  for(const layout of ['smart','structured']){
    const fresh=model.prepare(freshActivity(saved,layout,uml)).doc;
    verifyActivityPreview(fresh,saved);
    expect(dataGraph(fresh)).toEqual(next.graph);
    expect(uml.exportSVG(model.toDrawing(fresh))).not.toContain('NaN');
  }
}
it('keeps behavior calls separate from operations and usage arguments',()=>{
  roundtrip(cases.calls,doc=>{
    const [a,b,c]=doc.nodes.filter(n=>n.invocation);
    expect(b.invocation).toMatchObject({operation:'send',signature:'send(Box)',operationRefId:'op4',receiverRoleId:'desk'});
    b.invocation.operationRefId='op5';
    c.invocation.reference='Next';
    c.invocation.arguments=['other'];
    expect(a.invocation).toMatchObject({reference:'Pack',arguments:['order']});
    expect(b.pins).toHaveLength(2);
  });
});
it('rebinds native calls only to valid AD targets',()=>{
  roundtrip(cases.processRef,(doc,p)=>{
    const call=doc.nodes.find(n=>n.ref==='A');
    call.ref='Missing';
    expect(()=>editData(p,doc)).toThrow(/Missing/);
    call.ref=call.label='B';
  });
});
it('keeps boundary IDs independent of labels',()=>roundtrip(cases.collections,doc=>{
  const b=doc.nodes.find(n=>n.id==='items').boundary;
  expect(b).toMatchObject({collectionId:'orders-id',elementTypeId:'type1'});
  b.collection='Purchases';
  b.elementTypeId='type2';
}));
it.each([['loop','loop'],['conditional','conditional'],['loop','conditional'],['conditional','expansion'],
  ['expansion','expansion'],['interruptible','conditional']])('edits a %s parent of a %s', (parent,child)=>{
  roundtrip(cases.nested(parent,child),(doc,p)=>{
    const r=doc.regions.find(r=>r.id==='outer');
    if(parent==='expansion') r.mode='iterative';
    else r.label='Renamed';
    const next=editData(p,doc);
    expect(next.graph.regions.filter(r=>r.id!=='outer')).toEqual(p.graph.regions.filter(r=>r.id!=='outer'));
    expect(next.graph.nodes).toEqual(p.graph.nodes);
  });
});

it.each(['interruptible','expansion'])('combines %s with accepted partition assignments',kind=>{
  const {input,projection}=generateActivityProjection(cases.partitioned(kind),'smart',uml);
  expect(projection.path).toBe('partitions');
  const doc=model.prepare(input).doc;
  expect(doc.regions[0].kind).toBe(kind);
  const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection))),uml);
  for(const mode of ['smart','structured']){
    const fresh=model.prepare(freshActivity(saved,mode,uml)).doc;
    verifyActivityPreview(fresh,saved);
    const svg=uml.exportSVG(model.toDrawing(fresh));
    expect(svg).toContain('Desk');
    expect(svg).toContain(kind==='interruptible'?'data-kind="interrupt"':'parallel');
  }
});
