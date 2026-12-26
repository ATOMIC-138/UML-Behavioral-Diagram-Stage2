import { it, expect } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { migrateInteractions } from '../../src/shared/libraries/interactionMigration';
import { publishInteraction, linkedDefinition } from '../../src/shared/libraries/interaction';
import { emptyLibrary, readLibrary } from '../../src/shared/libraries/model';
import example from '../../examples/group-c-libraries/LibraryExample.json';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const local = id => ({id:'i1',extra:{librarySiteId:id}});

it('PR46: repeated Station calls retain distinct arguments and results through regeneration',()=>{
  const library = structuredClone(example);
  const [a,b] = library.usages[0].sites;
  Object.assign(a.bindings,{arguments:['sensorA'],returnValue:'outA'});
  Object.assign(b.bindings,{arguments:['sensorB'],returnValue:'outB'});
  const {input,projection} = generateActivityProjection({source:library.processes[1].expression,
    context:{library,processId:'P2',interactions:{}}},'smart',uml);
  function check(doc) {
    for(const [id,suffix] of [['S1','A'],['S3','B']]) {
      expect(doc.nodes.find(n=>n.usageId===id).invocation).toMatchObject({
        operationRefId:'OP1',arguments:['sensor'+suffix],returnValue:'out'+suffix});
    }
  }
  check(input);
  const saved=JSON.parse(JSON.stringify(saveActivity(model.serialize(model.prepare(input).doc),projection)));
  check(freshActivity(restoreActivity(saved,uml),'structured',uml));
});

it.each([
  [{label:'[ready]'},'ready'],
  [{label:' [items[i] > 0] '},'items[i] > 0'],
  [{guard:'explicit',label:'[old]'},'explicit'],
  [{guard:'',label:'[ready]'},'ready'],
  [{label:'descriptive text'},undefined],
])('PR46: migrate incoming AD guard %j', (fields,guard)=>{
  const {library}=migrateInteractions(emptyLibrary(),{activity:{
    nodes:[{id:'n',type:'action',interaction:'i1'}],edges:[{to:'n',...fields}]}});
  expect(library.conditions.map(c=>c.guard)).toEqual(guard ? [guard] : []);
});

it.each(['count > 0', '[count > 0]'])('PR46: migrate a saved Activity guard %s', guard => {
  const { doc } = model.prepare({
    nodes: [{ id: 'decision', type: 'decision' }, { id: 'action', type: 'action', interaction: 'i1' }],
    edges: [{ from: 'decision', to: 'action', guard }],
  });
  const snapshot = model.serialize(doc);
  expect(snapshot.edges[0].label).toBe(guard);
  expect(snapshot.edges[0].guard).toBeUndefined();
  const { library } = migrateInteractions(emptyLibrary(), { activity: snapshot });
  expect(library.conditions.map(condition => condition.guard)).toEqual(['count > 0']);
});

it('PR46: unchecked rename stays local, survives reopen, and can revert to shared name',()=>{
  const lib=readLibrary(example);
  const update=(current,name)=>publishInteraction(current,{...local('S3'),name},'ad','n3','I1','C1').library;
  const saved=readLibrary(JSON.parse(JSON.stringify(update(lib,'Read left sensor'))));
  expect(linkedDefinition(saved,local('S3')).name).toBe('Read left sensor');
  expect(linkedDefinition(saved,local('S1')).name).toBe('Read sensor');
  expect(saved.interactions).toEqual(lib.interactions);
  expect(saved.usages).toHaveLength(2);
  const reverted=update(saved,'Read sensor');
  expect(reverted.usages[0].sites[1].bindings.name).toBeUndefined();
});

it('PR46: updating shared behavior removes the old local override and updates siblings', () => {
  const saved = publishInteraction(readLibrary(example), {...local('S3'), name:'Left'}, 'ad','n3','I1','C1').library;
  const shared = publishInteraction(saved, {...local('S3'), name:'Both'}, 'ad','n3','I1','C1',
    {updateInteraction:true}).library;
  expect(shared.usages[0].sites[1].bindings.name).toBeUndefined();
  for (const id of ['S1','S3']) expect(linkedDefinition(shared,local(id)).name).toBe('Both');
});

it('PR46: missing bindings inherit defaults, never another occurrence’s values', () => {
  const library = structuredClone(example);
  const [a,b] = library.usages[0].sites;
  Object.assign(library.interactions[0],{arguments:['default'],returnValue:'out'});
  Object.assign(a.bindings,{arguments:['sensorA'],returnValue:'outA',name:'Left'});
  delete b.bindings.arguments;
  delete b.bindings.returnValue;
  const {input} = generateActivityProjection({source:library.processes[1].expression,
    context:{library,processId:'P2',interactions:{}}},'smart',uml);
  expect(input.nodes.find(n=>n.usageId==='S1').label).toBe('Left');
  expect(input.nodes.find(n=>n.usageId==='S3')).toMatchObject({
    label:'Read sensor', invocation:{arguments:['default'],returnValue:'out'}});
});
