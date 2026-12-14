// Dependency-free checks of the actual common model and legacy diagram integration.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import * as layoutCore from '../src/shared/layout/core.js';
import { createInteractionCatalog, interactionDraft, INTERACTION_STORAGE_KEY } from '../src/shared/interactions.js';
import { computeInitialLayout } from '../src/sequence/layout/layoutEngine.js';
import { addMessage, updateMessage } from '../src/sequence/editor/editorState.js';
import { serializeLayout, parseImportedJson } from '../src/sequence/persistence/storage.js';
const fields = { name: 'authorize', caller: 'client', callee: 'service', operation: 'check', arguments: 'id: string', returnValues: 'approved: bool', guard: 'active', behaviorRef: 'authorization' };
function storage() { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v) }; }
test('single definition, three explicit references, reload from storage', () => {
  const s = storage(), c = createInteractionCatalog(s), id = c.create(fields);
  const refs = Array.from({length:3}, () => ({sharedInteractionId:id}));
  c.update(id, {...fields, operation:'recheck'});
  refs.forEach(ref => assert.equal(c.get(ref.sharedInteractionId).operation,'recheck'));
  assert.equal(c.list().length,1); assert.deepEqual(createInteractionCatalog(s).get(id),c.get(id));
});
test('same name does not imply identity; old fields are suggestions only', () => {
  const c = createInteractionCatalog(); assert.notEqual(c.create(fields),c.create(fields));
  assert.equal(interactionDraft('state-machine',{triggers:['go']}).caller,'');
  assert.equal(interactionDraft('sequence',{sender:'a',receiver:'b'}).callee,'b');
  assert.equal(interactionDraft('activity',{label:'go'}).name,'go');
});
test('catalog export/import, conflicting IDs and stale writes rejected', () => {
  const c=createInteractionCatalog(), id=c.create(fields), other=createInteractionCatalog();
  other.importJson(c.exportJson()); assert.deepEqual(other.get(id),c.get(id));
  const old=c.get(id); c.update(id,{...fields,name:'new'},old);
  assert.throws(()=>c.update(id,fields,old),/changed/); assert.throws(()=>c.importJson(other.exportJson()),/Conflicting/);
});
test('invalid/corrupt storage never overwritten and failed save leaves store unchanged', () => {
  const s=storage(); s.setItem(INTERACTION_STORAGE_KEY,'bad'); const c=createInteractionCatalog(s);
  assert.throws(()=>c.create(fields)); assert.equal(s.getItem(INTERACTION_STORAGE_KEY),'bad');
  const fail=createInteractionCatalog({getItem:()=>null,setItem:()=>{throw Error('quota')}});
  assert.throws(()=>fail.create(fields),/quota/); assert.equal(fail.list().length,0);
  assert.throws(()=>createInteractionCatalog().create({...fields,name:' '}),/name/);
});
test('SD reference survives layout, editing and saved JSON without relayout', () => {
  const doc=computeInitialLayout({diagramId:'task4',lifelines:['a','b'],messages:[{id:'m',interaction:'legacy',sender:'a',receiver:'b',type:'asynchronous',sharedInteractionId:'common'}]});
  assert.equal(doc.messages[0].sharedInteractionId,'common');
  const edited=updateMessage(doc,'m',{sharedInteractionId:'new'});
  assert.deepEqual(edited.messages[0],{...doc.messages[0],sharedInteractionId:'new'});
  const restored=parseImportedJson(serializeLayout(edited),()=>{throw Error('must not re-layout')}).model;
  assert.deepEqual(restored.messages,edited.messages);
  assert.equal(updateMessage(restored,'m',{sharedInteractionId:undefined}).messages[0].sharedInteractionId,undefined);
  assert.equal(addMessage(doc,{sender:'a',receiver:'b',sharedInteractionId:'common'}).message.sharedInteractionId,'common');
});
test('AD actual browser model preserves reference on normalize, automatic layout, serialize and reopen', () => {
  const context=vm.createContext({console}); context.self=context; context.window=context; context.UMLLayoutCore=layoutCore;
  const root=new URL('../public/activity-lib/',import.meta.url);
  for (const file of ['pad/text.js','pad/parser.js','pad/symbols.js','pad/model.js','pad/geometry.js','pad/builder.js','pad/layout.js','pad/renderer.js','pad/api.js','layout-engine.js','uml-bridge.js','model.js']) {
    vm.runInContext(fs.readFileSync(new URL(file,root),'utf8'),context,{filename:file});
  }
  const M=context.ActivityModel;
  const {doc}=M.prepare({lanes:[{id:'L',name:'Lane'}],nodes:[{id:'a',type:'action',label:'Call',lane:'L',sharedInteractionId:'common'},{id:'b',type:'action',label:'Reply',lane:'L'}],edges:[{id:'e',from:'a',to:'b'}]});
  assert.equal(doc.nodes[0].sharedInteractionId,'common');
  const saved=M.serialize(doc), restored=M.prepare(saved);
  assert.equal(restored.mode,'restored'); assert.equal(restored.doc.nodes[0].sharedInteractionId,'common');
  assert.equal(JSON.stringify(restored.doc.nodes),JSON.stringify(saved.nodes));
  assert.equal(JSON.stringify(restored.doc.edges),JSON.stringify(saved.edges));
});
test('shared editor is mounted from all three original editing surfaces', () => {
  const root=new URL('../',import.meta.url);
  for (const [file,pattern] of [['src/ui/Inspector.tsx',/SharedInteractionField.*kind="state-machine"/],['src/sequence/editor/interactionModal.js',/mountInteractionEditor\(container/],['public/activity-lib/editor.js',/opts\.mountInteractionEditor\(box/],['src/ui/ActivityWorkspace.tsx',/mountInteractionEditor,/]]) {
    assert.match(fs.readFileSync(new URL(file,root),'utf8'),pattern);
  }
});
