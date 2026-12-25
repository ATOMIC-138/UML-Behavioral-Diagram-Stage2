import { describe, expect, it } from 'vitest';
import { prettyToRaw } from '../../../src/sequence/pretty/adapter.js';
import { computeInitialLayout } from '../../../src/sequence/layout/layoutEngine.js';
import { splitUsage } from '../../../src/shared/libraries/model';
import { parseDrawing, format } from '../../../src/shared/interactionOverview';
import { serializeLayout } from '../../../src/sequence/persistence/storage.js';

import { officialInput as input } from '../../../fixtures/afo/officialLibrary.js';
import { updateLibraryFromSequence } from '../../../src/sequence/features/interaction/libraryEditing';
import { preserveLibraryLinks } from '../../../src/sequence/pretty/regenerateLibrary.js';
import { installGroupO } from '../../../src/sequence/features/groupO.js';
import { interactionEditorDefinition } from '../../../src/sequence/features/interaction/editing';
describe('official Group C IUT projection and inline SD', () => {
  it('projects official parser and stable site anchors, not occurrence ordinals', () => {
    const doc=input();
    const raw=prettyToRaw(doc);
    expect(raw.messages.map(m=>m.id)).toEqual(['s1','s2','s3']);
    expect(raw.messages.map(m=>m.interaction)).toEqual(['read','read','read']);
    expect(raw.messages.map(m=>m.guard)).toEqual(['ready','ready',undefined]);
    expect(raw.fragments.map(f=>f.type)).toEqual(['seq','par']);
    const lib=splitUsage(doc.model.library,'i1','s1',{conditionId:null,wrapper:null});
    const updated=prettyToRaw({...doc,algebra:lib.processes[0].expression,model:{...doc.model,library:lib}});
    expect(updated.messages.map(m=>m.id)).toEqual(['s1','s2','s3']);
    expect(updated.messages.map(m=>m.guard)).toEqual([undefined,'ready',undefined]);
    expect(updated.meta.afo.records.find(r=>r.id==='s2').overrides.arguments).toEqual(['y']);
  });
  it('writes site edits through Group C splitUsage, retaining other sites and actuals', () => {
    const doc=input();
    const model=computeInitialLayout(prettyToRaw(doc));
    const definition=interactionEditorDefinition(model,model.messages[0],'use');
    const next=updateLibraryFromSequence(doc.model.library,model,'s1',{...definition,guard:'newGuard',arguments:['newActual']},'use');
    const rebuilt=prettyToRaw({...doc,algebra:next.processes[0].expression,model:{...doc.model,library:next}});
    expect(rebuilt.messages.map(m=>m.id)).toEqual(['s1','s2','s3']);
    expect(rebuilt.messages.map(m=>m.guard)).toEqual(['newGuard','ready',undefined]);
    expect(rebuilt.meta.afo.records.find(r=>r.id==='s1').overrides.arguments).toEqual(['newActual']);
    expect(rebuilt.meta.afo.records.find(r=>r.id==='s2').overrides.arguments).toEqual(['y']);
    expect(doc.model.library.processes[0].expression).toBe(doc.algebra);
  });
  it('keeps actual ordering endpoints when a new official IUT site precedes existing sites', () => {
    const stop=installGroupO();
    try {
      const doc=input();
      const raw=prettyToRaw(doc);
      raw.meta.afo.records.push({kind:'ordering',id:'ord',targets:[{kind:'message',id:'s2',end:'send'},{kind:'message',id:'s3',end:'receive'}]});
      const previous=computeInitialLayout(raw);
      const lib=structuredClone(doc.model.library);
      const prefix='i0 seq (';
      lib.processes[0].expression=prefix+doc.algebra+')';
      for(const usage of lib.usages)for(const site of usage.sites){site.start+=prefix.length;site.end+=prefix.length;}
      lib.usages.push({id:'i0',interactionId:'read',conditionId:null,wrapper:null,sites:[{id:'s0',processId:'p',start:0,end:2,token:'i0',bindings:{caller:'a',callee:'b'}}]});
      const next=prettyToRaw({...doc,algebra:lib.processes[0].expression,model:{...doc.model,library:lib}});
      const layout=computeInitialLayout(preserveLibraryLinks(previous,next));
      expect(layout.messages.map(m=>m.id)).toEqual(['s0','s1','s2','s3']);
      expect(layout.meta.afo.records.find(r=>r.id==='ord')).toEqual(raw.meta.afo.records.find(r=>r.id==='ord'));
    } finally {stop();}
  });
  it('rejects stale spans without guessing identity', () => {
    const doc=input();
    doc.model.library.usages[0].sites[0].start=1;
    expect(()=>prettyToRaw(doc)).toThrow('Stale IUT anchor');
  });
  it('stores independent inline SD nodes and validates their snapshots', () => {
    const model=computeInitialLayout(prettyToRaw(input()));
    const doc={format,version:1,nodes:[{id:'a',kind:'Inline SD',x:300,y:200,label:'Test',inlineSd:JSON.parse(serializeLayout(model))},{id:'b',kind:'Inline SD',x:800,y:200,label:'Other',inlineSd:model}],flows:[]};
    const restored=parseDrawing(JSON.stringify(doc));
    expect(restored.nodes[0].inlineSd.messages.map(m=>m.id)).toEqual(['s1','s2','s3']);
    restored.nodes[0].inlineSd.messages[0].label='changed';
    expect(restored.nodes[1].inlineSd.messages[0].label).not.toBe('changed');
    doc.nodes[0].inlineSd.messages[0].y='invalid';
    expect(()=>parseDrawing(JSON.stringify(doc))).toThrow('Invalid inline SD layout');
  });
  it('clears optional site bindings written as null without breaking fresh projection', () => {
    const doc=input();
    const model=computeInitialLayout(prettyToRaw(doc));
    const definition=interactionEditorDefinition(model,model.messages[0],'use');
    const next=updateLibraryFromSequence(doc.model.library,model,'s1',{...definition,name:undefined,arguments:undefined,returnValue:undefined},'use');
    const site=next.usages.flatMap(u=>u.sites).find(s=>s.id==='s1');
    expect(site.bindings.name).toBeNull();
    expect(site.bindings.arguments).toBeNull();
    const rebuilt=prettyToRaw({...doc,algebra:next.processes[0].expression,model:{...doc.model,library:next}});
    const m1=rebuilt.messages.find(m=>m.id==='s1');
    const s1Overrides=rebuilt.meta.afo.records.find(r=>r.id==='s1').overrides;
    expect(m1).toBeTruthy();
    expect(m1.label).toBe('Read');
    expect(m1.arguments).toBeUndefined();
    expect(m1.returnValue).toBeUndefined();
    expect(s1Overrides.arguments).toBeUndefined();
    expect(s1Overrides.returnValue).toBeUndefined();
  });
});
