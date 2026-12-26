import { expect, it } from 'vitest';
import { officialInput } from '../../../fixtures/afo/officialLibrary.js';
import { prettyToRaw } from '../../../src/sequence/pretty/adapter.js';
import { computeInitialLayout as layout } from '../../../src/sequence/layout/layoutEngine.js';
import { interactionEditorDefinition, saveInteractionDefinition, saveMessageUse } from '../../../src/sequence/features/interaction/editing';
import { updateLibraryFromSequence, updateAlternativeLibrary } from '../../../src/sequence/features/interaction/libraryEditing';
import { alternativeSource } from '../../../src/sequence/editor/alternativeSource.js';
import { updateFragment } from '../../../src/sequence/editor/editorState.js';
import { parseImportedJson, serializeLayout } from '../../../src/sequence/persistence/storage.js';
import { resolve } from '../../../src/sequence/contracts/foundation.js';

function rebuild(doc, library) {
  const saved = JSON.parse(JSON.stringify(library));
  return layout(prettyToRaw({ diagramId: doc.diagramId, algebra: saved.processes[0].expression,
    model: { ...doc.model, library: saved } }));
}

it('keeps directed sites on a shared operation edit and isolates signal payload and result bindings', () => {
  const doc = officialInput();
  const lib = doc.model.library;
  lib.structure.push({id:'op',kind:'operation',name:'send'}, {id:'sig',kind:'signal',name:'Notice'});
  const original = rebuild(doc,lib);
  const shared = {...interactionEditorDefinition(original,original.messages[0],'definition'),
    operation:'send',operationRefId:'op',sd:{messageSort:'asynchronous'}};
  expect(()=>updateLibraryFromSequence(lib,original,'s1',{...shared,operationRefId:'unknown'},'definition')).toThrow(/unresolved target/);
  const saved = saveInteractionDefinition(original,'s1',shared);
  const updated = updateLibraryFromSequence(lib,original,'s1',shared,'definition');
  expect(saved.messages[2]).toMatchObject({sender:'b',receiver:'a'});
  const call = rebuild(doc,updated);
  const single = {...interactionEditorDefinition(call,call.messages[1],'use'),
    caller:'b',callee:'a',operationRefId:undefined,signalRefId:'sig',
    arguments:['notice'],guard:'pending',sd:{messageSort:'asynchronous',asyncKind:'signal'}};
  const changed = saveMessageUse(call,'s2',single);
  const reopened = parseImportedJson(serializeLayout(changed),layout).model;
  const next = updateLibraryFromSequence(updated,call,'s2',single,'use');
  const fresh = rebuild(doc,next);
  for (const diagram of [reopened,fresh]) {
    const [a,b,c] = diagram.messages;
    expect(a).toMatchObject({operationRefId:'op',arguments:['x'],guard:'ready'});
    expect(b).toMatchObject({id:'s2',siteId:'s2',usageId:'s2',sender:'b',receiver:'a',
      asyncKind:'signal',signalRefId:'sig',payload:['notice'],guard:'pending'});
    expect(b.operationRefId).toBeUndefined();
    expect(b.arguments).toBeUndefined();
    expect(c).toMatchObject({operationRefId:'op',arguments:['z'],receiver:'a'});
    for (const end of ['send','receive']) {
      expect(resolve(diagram,{kind:'message',id:'s2',end}).record.id).toBe('s2');
    }
  }
  expect(next.interactions[0].operation).toBe('send');
  expect(next.interactions[0].operationRefId).toBe('op');
  expect(()=>updateLibraryFromSequence(next,call,'s2',single,'use')).toThrow(/source changed/);
  expect(lib.interactions[0].operation).toBe('read');
});

function nested() {
  const doc=officialInput(), lib=doc.model.library;
  const process=lib.processes[0];
  const source='(i1 alt[a,b] i1) seq (i2 seq ref Pay)';
  process.expression=source;
  doc.model.references={Pay:{participants:['a','b']}};
  const start=source.indexOf('Pay');
  process.references=[{id:'pay-use',token:'Pay',start,end:start+3,targetProcessId:'pay',
    participantBindings:{buyer:'a'},arguments:{amount:42},returns:{receipt:'out'}}];
  lib.processes.push({id:'pay',name:'Pay',expression:'C',references:[]});
  const sites=lib.usages.flatMap(u=>u.sites);
  [...source.matchAll(/i[12]/g)].forEach((m,i)=>Object.assign(sites[i],{start:m.index,end:m.index+2}));
  return doc;
}

it('shifts IUT and reference ranges together after nested guard edits, preserving each binding',()=>{
  const doc=nested(),lib=doc.model.library;
  const before=rebuild(doc,lib);
  const frame=before.fragments.find(f=>f.type==='alt');
  const after=updateFragment(before,frame.id,{operandGuards:['review','approved']});
  let next;
  const source=alternativeSource(before,after,JSON.stringify,(model,pa,edits,starts)=>{
    next=updateAlternativeLibrary(lib,model,pa,edits,starts);
    return Boolean(next);
  });
  expect(source).toBe('(i1 alt[review,approved] i1) seq (i2 seq ref Pay)');
  const fresh=rebuild(doc,next);
  expect(fresh.messages.map(m=>m.id)).toEqual(['s1','s2','s3']);
  expect(fresh.references[0]).toMatchObject({id:'pay-use',participantBindings:{buyer:'a'},
    arguments:{amount:42},returns:{receipt:'out'}});
  expect(fresh.fragments.find(f=>f.type==='alt').operands.map(o=>o.guard)).toEqual(['review','approved']);
  expect(lib.processes[0].expression).toContain('alt[a,b]');
  expect(alternativeSource(before,after,JSON.stringify)).toBeUndefined();
  const stale=structuredClone(lib);
  stale.usages[0].sites[1].start++;
  expect(updateAlternativeLibrary(stale,before,source,[],[1,13,22])).toBeUndefined();
});

it('writes a nested three-way guard only with a unique source mapping and no other edits',()=>{
  const model={participants:[{id:'a'},{id:'b'}],interactions:{i1:{from:'a',to:'b',type:'sync'}}};
  const algebra='i1 seq (i1 alt[x,y] i1 alt[z] i1)';
  const before=layout(prettyToRaw({model,algebra}));
  const frame=before.fragments.find(f=>f.type==='alt');
  const edit=value=>updateFragment(before,frame.id,{operandGuards:['x','y',value]});
  const source=alternativeSource(before,edit('again'),JSON.stringify);
  expect(source).toBe(algebra.replace('[z]','[again]'));
  expect(alternativeSource(before,edit('a,b'),JSON.stringify)).toBeUndefined();
  const changed=edit('again');
  changed.messages[1].receiver='c';
  expect(alternativeSource(before,changed,JSON.stringify)).toBeUndefined();
  before.meta.sourceStale=true;
  expect(alternativeSource(before,edit('again'),JSON.stringify)).toBeUndefined();
});
