import {it,expect} from 'vitest';
import {loadActivityLib} from './loadActivityLib';
import {dataExample} from '../../src/activity/dataExample';
import {selectionBehavior as selection} from '../../src/activity/semanticSelection';
import {applyActivityTransaction} from '../../src/activity/semanticEditing';
import {editPartitions} from '../../src/activity/semanticPartitions';
import {editData} from '../../src/activity/semanticData';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {freshActivity,restoreActivity,saveActivity} from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const binding = {id:'choose-1',reference:'Oldest eligible order'};
const context = {
  interactions:{iStart:{outputs:['item']},iWork:{inputs:['order']}},
  objectFlows:[{from:'iStart',fromPin:'item',to:'iWork',toPin:'order',rateKind:'continuous',units:'Hz'}],
};

it.each(['smart','structured'])('keeps the direct flow identity and rate in %s',layout => {
  const {input,projection} = generateActivityProjection({name:'Test',source:'iStart . iWork . C',context},layout,uml);
  const {doc} = model.prepare(input);
  const edge = doc.edges.find(e => e.kind === 'object');
  const old = structuredClone(edge);
  const commands = selection.update(doc,{kind:'edge',id:edge.id},'edge:'+edge.id,binding);
  const result = applyActivityTransaction(projection.document,commands);
  expect(result.ok).toBe(true);
  const edited = {...projection,document:result.document};
  expect(edge).toEqual({...old,selectionBehavior:binding});
  const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),edited)));
  const restored = restoreActivity(file,uml);
  const fresh = model.prepare(freshActivity(restored,layout,uml)).doc;
  verifyActivityPreview(fresh,edited);
  expect(fresh.edges.find(e => e.id === edge.id)).toMatchObject({selectionBehavior:binding,rateKind:'continuous',units:'Hz'});
  file.edges.find(e => e.id === edge.id).selectionBehavior.id = 'wrong';
  expect(() => restoreActivity(file,uml)).toThrow();
  const clear = selection.update(doc,{kind:'edge',id:edge.id},'',undefined);
  expect(applyActivityTransaction(result.document,clear).document).toEqual(projection.document);
});
it.each(['smart','structured'])('moves the binding from a node to a flow in %s',layout => {
  const {input,projection} = generateActivityProjection({...dataExample,source:dataExample.pa},layout,uml);
  const {doc} = model.prepare(input);
  const owner = {kind:'node',id:'queue'};
  const edge = doc.edges.find(e => e.kind === 'object');
  selection.update(doc,owner,'node:queue',binding);
  const nodeOnly = editData(projection,doc);
  expect(nodeOnly.graph.nodes.find(n => n.id === owner.id).selectionBehavior).toEqual(binding);
  selection.update(doc,owner,'edge:'+edge.id,binding);
  const next = editData(nodeOnly,doc);
  const fresh = model.prepare(freshActivity(next,layout,uml)).doc;
  verifyActivityPreview(fresh,next);
  expect(fresh.nodes.find(n => n.id === owner.id).selectionBehavior).toBeUndefined();
  expect(fresh.edges.filter(e => e.selectionBehavior).map(e => e.id)).toEqual([edge.id]);
});
it('retains the selected flow across swimlane projection',() => {
  const lanes = {name:'Lanes',source:'([swimlanes["A","B"]]: ([inlane["A"]]: iStart . C) >> ([inlane["B"]]: iWork . C))',context};
  const {input,projection} = generateActivityProjection(lanes,'smart',uml);
  const {doc} = model.prepare(input);
  const edge = doc.edges.find(e => e.kind === 'object');
  selection.update(doc,{kind:'edge',id:edge.id},'edge:'+edge.id,binding);
  const next = editPartitions(projection,doc);
  for (const mode of ['smart','structured']) {
    const fresh = model.prepare(freshActivity(next,mode,uml)).doc;
    verifyActivityPreview(fresh,next);
    expect(fresh.edges.find(e => e.id === edge.id).selectionBehavior).toEqual(binding);
  }
});
it('rejects bad references, control flows, actions and occupied destinations atomically',() => {
  const doc = {nodes:[{id:'a',type:'action'},{id:'b',type:'object',selectionBehavior:binding}],
    edges:[{id:'e',kind:'control'},{id:'f',kind:'object',selectionBehavior:{id:'other',reference:'FIFO'}}]};
  const before = structuredClone(doc);
  const selected = {kind:'node',id:'b'};
  for (const target of ['node:a','edge:e','edge:f','node:missing'])
    expect(() => selection.update(doc,selected,target,binding)).toThrow();
  expect(() => selection.update(doc,selected,'node:b',{id:' ',reference:'x'})).toThrow();
  expect(doc).toEqual(before);
  expect(() => restoreActivity({...doc,edges:[{kind:'control',selectionBehavior:binding}]})).toThrow();
});
