import { expect, it } from 'vitest';
import { sequenceReferenceGraph } from '../../src/editor/sequenceReferenceGraph';
import { openSmdDefinition } from '../../src/conversion/smdDefinitions';
import { convertDiagram } from '../../src/conversion/convertDiagram';

it('legacy reference retains full augmented interaction metadata', () => {
  const graph = JSON.parse(sequenceReferenceGraph({name:'A',processAlgebra:'(guard[ready], pre["begin()"] post["end()"], name["Check", smd: "Inspect"], behavior[Order.process(In: order)]) >> C'},'m'));
  expect(graph.edges[0].interaction).toMatchObject({condition:{localGuard:'ready',triggers:[]},wrapper:{precode:'begin()',postcode:'end()'},behavior:{name:'Check',smdName:'Inspect',signature:'Order . process ( In : order )'}});
});
it('legacy reference retains trigger list and nested reference', () => {
  const graph = JSON.parse(sequenceReferenceGraph({name:'A',processAlgebra:'(on[signal["start"], after[5]] guard[ready], pre["begin()"] post["end()"], name["Check"], behavior[ref Child]) >> C'},'m'));
  expect(graph.edges[0].interaction).toMatchObject({condition:{localGuard:'ready',triggers:['signal["start"]','after[5]']},wrapper:{precode:'begin()',postcode:'end()'},behavior:{name:'Check',paRef:'Child'}});
});
it('latest shared catalog wins against stale nested catalog', () => {
  const context={interactions:{Old:{label:'Old'},New:{label:'New'}},definitions:{Parent:{kind:'SMD',source:'ref Child >> C',context:{definitions:{Child:{kind:'SMD',source:'Old >> C'}}}},Child:{kind:'SMD',source:'New >> C'}}};
  const parent=openSmdDefinition(context,'Parent')!;
  expect((parent.meta?.context?.definitions as any).Child.source).toBe('New >> C');
});

import { prepareReferenceSession, snapshotReferences, persistReferenceDocument } from '../../src/references/referenceSession';
import { backend } from '../../src/editor/backend';
import { openExternalGraph } from '../../src/editor/session';
import { synchronizeSmdRecords } from '../../src/conversion/smdRecords';
import { resolveSmdDefinition } from '../../src/conversion/smdDefinitions';
import sample from '../../fixtures/rs-order-conversion.smd.json';

const memory = () => {
  const data = new Map<string,string>();
  return {getItem:(key:string)=>data.get(key) ?? null,setItem:(key:string,value:string)=>{data.set(key,value);}};
};
const parent = () => openExternalGraph({
  nodes:[{id:'a',label:'A'},{id:'b',label:'B'}],
  edges:[{id:'edge',source:'a',target:'b'}],
  metadata:{modelId:'same-model',referenceDefinitions:[{name:'Shared',processAlgebra:'i1 . C'}]},
  meta:{context:{interactions:{i1:{label:'Old'},i2:{label:'New'}},definitions:{Shared:{kind:'SMD',source:'i1 . C'}}}},
}).doc;

it('two windows share saved changes; stale handoff cannot overwrite the registry, different revisions cannot see them', () => {
  const storage=memory();
  const root=prepareReferenceSession(parent(),{project:true,storage});
  const old=structuredClone(root.nextDoc);
  const child=prepareReferenceSession(old,{namespace:root.registry.namespace,storage});
  child.registry.update('Shared','i2 . C');
  expect(root.registry.resolve('Shared').processAlgebra).toBe('i2 . C');
  const reopened=prepareReferenceSession(old,{namespace:root.registry.namespace,storage});
  expect(reopened.registry.resolve('Shared').processAlgebra).toBe('i2 . C');
  const snapshot=snapshotReferences(root.nextDoc,root.registry);
  expect(resolveSmdDefinition(snapshot.meta?.context,'Shared')?.source).toBe('i2 . C');
  expect(snapshot.edges).toEqual(old.edges);
  const independent=prepareReferenceSession(old,{project:true,storage});
  expect(independent.registry.resolve('Shared').processAlgebra).toBe('i1 . C');
  const restored=prepareReferenceSession(backend.loadSavedDocument(backend.exportDocument(snapshot)),{project:true,storage:memory()});
  expect(restored.registry.resolve('Shared').processAlgebra).toBe('i2 . C');
  expect(()=>restored.registry.resolve('Missing')).toThrow('Reference "Missing" was not found.');
  expect(()=>restored.registry.create('Shared','i1 . C')).toThrow('already exists');
});

it('saved record-backed child definition survives parent reopen and does not overwrite independent usage bindings', () => {
  const doc = parent();
  doc.meta!.context!.definitions = {Shared:{kind:'SMD',source:'i1 . C', context:{
    smdRecords:{version:1,states:{inner:{label:'Before'}},usages:{i1:{state:'inner'}}},
  }}};
  const storage=memory();
  const root=prepareReferenceSession(doc,{project:true,storage});
  const child=openSmdDefinition(root.nextDoc.meta?.context,'Shared')!;
  const edit={...child,nodes:child.nodes.map(n=>n.id==='state:inner'?{...n,label:'After'}:n)};
  const synced=synchronizeSmdRecords(child,edit)!;
  expect(synced.meta?.sourceStale).toBe(false);
  const prev=root.registry.resolve('Shared');
  persistReferenceDocument(synced,root.registry,'Shared',prev);
  expect(()=>persistReferenceDocument(child,root.registry,'Shared',prev)).toThrow('changed in another window');
  const fresh=snapshotReferences(root.nextDoc,root.registry);
  expect(openSmdDefinition(fresh.meta?.context,'Shared')?.nodes.find(n=>n.id==='state:inner')?.label).toBe('After');
  expect(fresh.edges).toEqual(doc.edges);
  const restored=prepareReferenceSession(backend.loadSavedDocument(backend.exportDocument(fresh)),{project:true,storage:memory()});
  expect(openSmdDefinition(restored.nextDoc.meta?.context,'Shared')?.nodes.find(n=>n.id==='state:inner')?.label).toBe('After');
});

it.each([['sequence','SD'],['activity','AD']] as const)('documents unresolved converted %s definition navigation without modifying converter', (from,kind)=>{
  const result=JSON.parse(convertDiagram({name:'Conversion',source:'ref Prepare',context:{...sample.meta.context,definitions:{Prepare:{kind,source:'i1 . C'}}}},from,'state-machine').file);
  expect(result.nodes.some((node:any)=>node.submachine?.id==='Prepare')).toBe(true);
  expect(result.meta.context.definitions.Prepare.kind).toBe(kind);
  expect(resolveSmdDefinition(result.meta.context,'Prepare')).toBeUndefined();
});

it('persists standalone context-backed definitions across exact source reopen, not another source revision', () => {
  const storage=memory(), input=parent();
  const first=prepareReferenceSession(input,{storage});
  first.registry.update('Shared','i2 . C');
  expect(prepareReferenceSession(input,{storage}).registry.resolve('Shared').processAlgebra).toBe('i2 . C');
  const changed=structuredClone(input);
  changed.meta!.context!.definitions={Shared:{kind:'SMD',source:'i3 . C'}};
  changed.metadata!.referenceDefinitions=[{name:'Shared',processAlgebra:'i3 . C'}];
  expect(prepareReferenceSession(changed,{storage}).registry.resolve('Shared').processAlgebra).toBe('i3 . C');
  expect(prepareReferenceSession(input,{project:true,storage}).registry.resolve('Shared').processAlgebra).toBe('i1 . C');
});

it('retains guards and triggers after legacy graph import, native save and reopen', () => {
  const graph=sequenceReferenceGraph({name:'A',processAlgebra:'(on[signal["start"], after[5]] guard[ready], pre["begin()"] post["end()"], name["Check"], behavior[ref Child]) >> C'},'m');
  const doc=openExternalGraph(graph).doc;
  const edge=backend.loadSavedDocument(backend.exportDocument(doc)).edges[0];
  expect(edge.triggers).toEqual(['signal["start"]','after[5]']);
  expect(edge.guard).toBe('ready');
  expect(edge.interaction).toMatchObject({condition:{localGuard:'ready',triggers:['signal["start"]','after[5]']},wrapper:{precode:'begin()',postcode:'end()'},behavior:{name:'Check',paRef:'Child'}});
});

it('preserves nested definition-owned records when a referencing child is saved', () => {
  const input=parent();
  input.metadata!.referenceDefinitions=[];
  input.meta!.context!.definitions={Shared:{kind:'SMD',source:'ref Nested >> C',context:{
    definitions:{Nested:{kind:'SMD',source:'i1 . C',context:{
      smdRecords:{version:1,states:{nested:{label:'Nested record'}},usages:{i1:{state:'nested'}}},
    }}},
  }}};
  const storage=memory();
  const root=prepareReferenceSession(input,{project:true,storage});
  const child=openSmdDefinition(root.nextDoc.meta?.context,'Shared')!;
  persistReferenceDocument(child,root.registry,'Shared');
  const snapshot=snapshotReferences(root.nextDoc,root.registry);
  const rootAgain=prepareReferenceSession(snapshot,{project:true,storage:memory()});
  const childAgain=openSmdDefinition(rootAgain.nextDoc.meta?.context,'Shared')!;
  expect(openSmdDefinition(childAgain.meta?.context,'Nested')?.nodes.find(n=>n.id==='state:nested')?.label).toBe('Nested record');
});
