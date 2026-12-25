import { describe, expect, it } from 'vitest';
import sample from '../../../fixtures/rs-order-conversion.smd.json';
import { officialInput } from '../../../fixtures/afo/officialLibrary.js';
import { generateProcessDiagram } from '../../../src/conversion/convertDiagram';
import { computeInitialLayout } from '../../../src/sequence/layout/layoutEngine.js';
import { parseImportedJson, serializeLayout } from '../../../src/sequence/persistence/storage.js';
import { setRegion } from '../../../src/sequence/shared/coregion.js';
import { changeMode, effectiveMode, framePath, prepareNavigation, rootPath, targetLayout } from '../../../src/sequence/editor/hierarchyState.js';
import { updateReference } from '../../../src/sequence/editor/editorState.js';

const definitions = {Prepare:{kind:'SD',source:'i1 . C'}, Wrap:{kind:'SD',source:'ref Prepare'}};
const base = {...sample.meta.context, definitions};
const empty = {coregions:[], messageUsages:[], afo:{records:[]}};
const invariant = {kind:'stateInvariant', id:'ready', position:'before', condition:'ready',
  targets:[{kind:'lifeline',id:'OrderService'}]};
const extended = {...base, ...empty, afo:{records:[invariant]}};
const generate = (source,context) => JSON.parse(generateProcessDiagram({name:'Review',source,context},'sequence').file);
const reopen = model => prepareNavigation(parseImportedJson(serializeLayout(model),computeInitialLayout).model);
const inputs = ['i1','i1 >> i2 >> i3','i1 . i2 . C','i1 alt[g1,g2] i2','i1 alt[g1,g2] i2 alt[g3] i3',
  'i1 seq (i2 par i3)','(loop(2,4)[ok]: i1 . C)','(opt[ok]: i1 . C)','(ignore[i1]: i2 . C)',
  '(["Check"]: i1 . C)','ref Prepare','(ref Prepare) alt (i2 . C)'];

describe.each(inputs)('%s', source => {
  it('keeps the common result for every combination of empty extensions', () => {
    const normal = generate(source,base);
    for(let mask=1;mask<8;mask++) {
      const extra = Object.fromEntries(Object.entries(empty).filter((_,i)=>mask & (1<<i)));
      const result = generate(source,{...base,...extra});
      expect(result.messages).toEqual(normal.messages);
      expect(result.fragments).toEqual(normal.fragments);
      expect(result.references).toEqual(normal.references);
      expect(Object.keys(result.interactionDefinitions ?? {})).toEqual(Object.keys(normal.interactionDefinitions ?? {}));
    }
  });
  it('retains a real extension alongside empty collections on reopen', () => {
    const normal = generate(source,base);
    const result = reopen(generate(source,extended));
    expect(result.meta.afo.records).toContainEqual(invariant);
    expect(result.messages.map(m=>m.interaction)).toEqual(normal.messages.map(m=>m.interaction));
    if(source.includes('Check')) expect(result.fragments[0].headerNote).toBe('Check');
    if(source.includes('Prepare')) {
      expect(result.interactionDefinitions.Prepare.messages[0].interaction).toBe('i1');
      expect(targetLayout(result,result.navigation,result.references[0]).diagramId).toBe('Prepare');
      if(source.includes('alt')) expect(result.fragments[0].operands[0].members).toEqual([{kind:'ref',id:result.references[0].id}]);
    }
  });
});

it('regenerates after deleting the final coregion without dropping linked message usages', () => {
  const source='i1 >> i2';
  const initial=generate(source,base);
  const withRegion=setRegion(initial,'r','OrderService',initial.messages.map(m=>({messageId:m.id,end:'send'})));
  const generated=generate(source,withRegion.meta.context);
  expect(generated.meta.context.coregions).toHaveLength(1);
  const removed=setRegion(generated,'r','OrderService',null);
  const fresh=generate(source,removed.meta.context);
  expect(fresh.meta.context.coregions).toEqual([]);
  expect(fresh.messages.map(m=>m.usageId)).toEqual(withRegion.messages.map(m=>m.usageId));
});

it('keeps nested definitions, arguments, bindings and returns across navigation and fresh generation', () => {
  const source='ref Wrap alt ref Wrap';
  const values={participantBindings:{OrderService:'Billing'},arguments:{amount:5},returns:{total:'first'}};
  const context={...extended,references:{Wrap:{...values,participants:['OrderService','Billing']}}};
  const model=reopen(generate(source,context));
  const [a,b]=model.references;
  expect(a.id).not.toBe(b.id);
  const patch={participantBindings:{OrderService:'Warehouse'},arguments:{amount:9},returns:{total:'second'}};
  const changed=updateReference(model,b.id,patch);
  const path=r=>framePath(framePath(rootPath(changed),'fragment',r.parentFragmentId),'ref',r.id);
  changed.navigation=changeMode(changed.navigation,path(a),'collapsed');
  const saved=reopen(changed);
  expect(effectiveMode(saved.navigation,path(a),2)).toBe('collapsed');
  expect(effectiveMode(saved.navigation,path(b),2)).toBe('expanded');
  expect(saved.references).toMatchObject([values,patch]);
  const wrap=targetLayout(saved,saved.navigation,a);
  expect(wrap.diagramId).toBe('Wrap');
  expect(targetLayout(saved,saved.navigation,wrap.references[0]).diagramId).toBe('Prepare');
  expect(generate(source,context).interactionDefinitions.Prepare.messages[0].interaction).toBe('i1');
});

it('projects repeated IUT references from distinct bindings and a shared child process without geometry', () => {
  const {model} = officialInput();
  const source='ref Pay alt ref Pay';
  const child=model.library.processes[0];
  const bindings=['a','b'].map((party,i)=>({id:'use'+i,token:'Pay',start:4+i*12,end:7+i*12,
    targetProcessId:child.id,participantBindings:{a:party},arguments:{amount:i+1},returns:{total:party}}));
  child.name='Pay';
  model.library.processes.push({id:'caller',name:'Caller',expression:source,references:bindings});
  const context={...model,processId:'caller',definitions:{Pay:{kind:'SD',source:child.expression}}};
  for(const sd of [reopen(generate(source,context)),generate(source,context)]) {
    expect(sd.references.map(r=>r.id)).toEqual(['use0','use1']);
    for (const [i,ref] of sd.references.entries()) {
      const {participantBindings,arguments:args,returns}=bindings[i];
      expect(ref).toMatchObject({participantBindings,arguments:args,returns,targetDiagramId:'p',parentOperandIndex:i});
    }
    expect(sd.interactionDefinitions.p.messages.map(m=>m.id)).toEqual(['s1','s2','s3']);
  }
  bindings[0].targetProcessId='missing';
  expect(()=>generate(source,context)).toThrow();
});

it('fails closed when a reachable definition is missing or has invalid endpoints', () => {
  expect(()=>generate('ref Missing',extended)).toThrow();
  expect(()=>generate('ref Wrap',{...extended,interactions:{i1:{from:'Billing'}}})).toThrow();
});

it('combines an operand reference with live usages, coregion and ordering endpoints', () => {
  const source = '(ref Prepare) alt (i1 >> i2)';
  const messageUsages = ['i1','i2'].map((interaction,i)=>({interaction,siteId:'s'+i,usageId:'u'+i}));
  const coregions = [{id:'r',lifelineId:'OrderService',events:messageUsages.map(({usageId})=>({usageId,end:'send'}))}];
  const order = {id:'order',kind:'ordering',targets:[
    {kind:'message',id:'s0',end:'send'},{kind:'message',id:'s1',end:'receive'}]};
  const context = {...base,messageUsages,coregions,afo:{records:[order]}};
  const first = reopen(generate(source,context));
  for (const model of [first,reopen(generate(source,first.meta.context))]) {
    expect(model.meta.afo.records).toContainEqual(order);
    expect(model.meta.context.coregions).toEqual(coregions);
    expect(model.references[0].parentOperandIndex).toBe(0);
    expect(targetLayout(model,model.navigation,model.references[0]).messages[0].interaction).toBe('i1');
  }
});

it('keeps separately named nested equations reachable without a saved layout', () => {
  const source = 'Start = ref Outer\nOuter = ref Inner\nInner = i3 . C';
  const result = reopen(generate(source,extended));
  expect(result.references[0].targetDiagramId).toBe('Outer');
  expect(result.interactionDefinitions.Outer.references[0].targetDiagramId).toBe('Inner');
  expect(result.interactionDefinitions.Inner.messages[0].interaction).toBe('i3');
  expect(Object.keys(result.interactionDefinitions).sort()).toEqual(['Inner','Outer']);
});
