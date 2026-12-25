import { it, expect } from 'vitest';
import fixture from '../../fixtures/rs-order-conversion.smd.json';
import { checkProcessDocument, diagramCheckOptions } from '../../src/conversion/processDocument';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const sources = [
  'i1', 'i1 >> i2 >> i3', 'i1 . i2 . C', 'i1 alt[g1,g2] i2',
  'i1 alt[g1,g2] i2 alt[g3] i3', '(loop(2,4)[ok]: i1 . C)', '(["Check"]: i1 . C)',
  '([expansion[parallel]]: i1 . C)', '([interrupt[i2:i3 . C]]: i1 . C)', 'ref Prepare',
];
function project(source) {
  const context = structuredClone(fixture.meta.context);
  if (source.includes('ref Prepare')) context.definitions = { Prepare: { kind:'AD', source:'i1 . C' } };
  return { name:fixture.meta.name, source, context };
}

function verify(input, projection) {
  const { doc } = model.prepare(input);
  expect(projection?.path).toBeTruthy();
  expect(projection.path).not.toBe('legacy');
  verifyActivityPreview(doc, projection);
  const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), projection)));
  const restored = restoreActivity(file, uml);
  for (const layout of ['smart','structured']) {
    const fresh = model.prepare(freshActivity(restored,layout,uml)).doc;
    verifyActivityPreview(fresh, restored);
    expect(fresh.nodes.map(n=>n.id).sort()).toEqual(doc.nodes.map(n=>n.id).sort());
    expect(fresh.edges.map(e=>[e.id,e.from,e.to,e.kind,e.label]).sort())
      .toEqual(doc.edges.map(e=>[e.id,e.from,e.to,e.kind,e.label]).sort());
    expect(uml.exportSVG(model.toDrawing(fresh))).not.toMatch(/NaN|Infinity/);
  }
  return doc;
}

for (const source of sources) {
  const p = project(source);
  const checked = checkProcessDocument(source,'AD',diagramCheckOptions(p));
  it.each(['common','native'])('%s projects and regenerates '+source, route => {
    expect(checked.compatible).toBe(true);
    const {input,projection} = route === 'native' ? generateActivityProjection(p,'smart',uml,{checked}) : (() => {
      const input = JSON.parse(generateProcessDiagram(p,'activity').file);
      return {input,projection:restoreActivity(input,uml)};
    })();
    const doc = verify(input,projection);
    if (source.includes('g3')) {
      const decision = doc.nodes.find(n=>n.type==='decision');
      const merge = doc.nodes.find(n=>n.type==='merge');
      const arms = doc.edges.filter(e=>e.from===decision.id);
      expect(arms.map(e=>[e.label,doc.nodes.find(n=>n.id===e.to).interaction]))
        .toEqual([['[g1]','i1'],['[g2]','i2'],['[g3]','i3']]);
      expect(doc.nodes.filter(n=>n.type==='action')).toHaveLength(3);
      for(const arm of arms) expect(doc.edges.some(e=>e.from===arm.to && e.to===merge.id)).toBe(true);
    }
    if (source.includes('interrupt')) {
      const [exit] = doc.edges.filter(e=>e.kind==='interrupt');
      expect(exit.handler).toMatchObject({kind:'interrupt',event:'i2',triggerNodeId:exit.from});
      expect(doc.regions.find(r=>r.id===exit.interruptRegionId).members).toContain(exit.from);
      expect(doc.nodes.find(n=>n.id===exit.to).interaction).toBe('i3');
    }
    if (source.includes('Check')) expect(doc.regions[0]).toMatchObject({kind:'structured',label:'Check'});
    if (source.includes('expansion')) expect(doc.regions[0]).toMatchObject({kind:'expansion',mode:'parallel'});
    if (source.includes('loop')) expect(doc.edges.find(e=>e.label==='[ok]').constraint).toContain('max = 4');
    if (source.includes('ref')) expect(doc.nodes.filter(n=>n.ref==='Prepare')).toHaveLength(1);
  });
}

import { editBranches } from '../../src/activity/semanticBranches';
import { projectInput } from '../../src/activity/sharedSync';
import { saveProcessRecord } from '../../src/shared/libraries/process';
import station from '../../examples/group-c-libraries/LibraryExample.json';

function common(p) {
  const input = JSON.parse(generateProcessDiagram(p,'activity').file);
  const projection = restoreActivity(input,uml);
  return {doc:verify(input,projection),projection};
}

it.each(['System = i1 alt[g1,g2] i2 alt[g3] i3','i1 alt[g1,g2] (i2 alt[x,y] i3)',
  'i1 alt[g1,g2] i2 alt[g3] i3 alt[-] i1'])('retains action identity and guard changes in %s',source=>{
  const {doc, projection}=common(project(source));
  const action=doc.nodes.find(n=>n.interaction==='i2');
  const edge=doc.edges.find(e=>e.to===action.id);
  action.label='Amended';
  edge.label='[ready]';
  const edited=editBranches(projection,doc);
  verify(doc,edited);
  const next=freshActivity(edited,'structured',uml);
  expect(next.nodes.find(n=>n.id===action.id)).toMatchObject({label:'Amended',interaction:'i2'});
  expect(next.edges.find(e=>e.id===edge.id)).toMatchObject({to:action.id,label:'[ready]'});
});

it.each([[0,1],[1,1],[2,8]])('retains loop bounds %i..%i and exit', (min,max)=>{
  const {doc}=common(project('(loop('+min+','+max+')[ok]: i1 . C) >> i2'));
  expect(doc.edges.find(e=>e.label==='[ok]').loopBounds).toEqual({min,max});
  expect(doc.edges.find(e=>e.label==='[else]').to).toBe(doc.nodes.find(n=>n.interaction==='i2').id);
});

it('resolves the entry from the accepted root and preserves independent call pins',()=>{
  const p=project('Prepare = i1 . C\nMain = ref Prepare >> ref Prepare');
  delete p.context.definitions;
  p.context.interactions.Prepare={inputs:['order : Order'],outputs:['invoice : Invoice'],arguments:['item'],returnValue:'bill'};
  const {doc,projection}=common(p);
  const calls=doc.nodes.filter(n=>n.ref==='Prepare');
  expect(calls).toHaveLength(2);
  expect(new Set(calls.flatMap(n=>n.pins.map(pin=>pin.id))).size).toBe(4);
  expect(JSON.parse(projection.contextKey).definitions.Prepare.source).toBe('i1 . C');
  for(const n of calls) expect(n.invocation).toMatchObject({arguments:['item'],returnValue:'bill'});
});

it('regenerates both shared uses from a reopened changed library',()=>{
  let library=saveProcessRecord(station,{...station.processes[0],expression:'ref Acquire >> ref Acquire'});
  const build=()=>common({name:'Main',...projectInput(library,'P1')});
  const calls=build().doc.nodes.filter(n=>n.ref);
  library=JSON.parse(JSON.stringify(saveProcessRecord(library,{...library.processes[1],name:'Renamed'})));
  const next=build().doc.nodes.filter(n=>n.ref);
  expect(next.map(n=>n.ref)).toEqual(['Renamed','Renamed']);
  expect(next.map(n=>n.targetProcessId)).toEqual(['P2','P2']);
  expect(next.map(n=>n.referenceId)).toEqual(calls.map(n=>n.referenceId));
});

it.each(['ref Missing','Main = ref Missing','A = ref A','A = ref B\nB = ref A',
 'Main = ref Task\nTask = i1\nTask = i2','i1 seq (i2 par i3)','(opt[ok]: i1 . C)',
 '(ignore[i1]: i2 . C)','i1 alt i2 >> i3'])('rejects %s in both routes',source=>{
  const p=project(source);
  expect(()=>generateProcessDiagram(p,'activity')).toThrow();
  expect(()=>generateActivityProjection(p,'smart',uml)).toThrow();
});

import { resolveActivityReferences, refreshActivityReferences } from '../../src/activity/sharedSync';
import { emptyLibrary } from '../../src/shared/libraries/model';

it('resolves a blank editor without a saved owner and refreshes both calls by library ID',()=>{
  const library=saveProcessRecord(emptyLibrary(),{id:'P',name:'Prepare',expression:'i1 . C',references:[]});
  const source='ref Prepare >> ref Prepare';
  const context=resolveActivityReferences(source,fixture.meta.context,library);
  const {projection}=common({name:'Main',source,context});
  const next=saveProcessRecord(library,{...library.processes[0],expression:'i2 . C'});
  const restored=refreshActivityReferences(JSON.parse(JSON.stringify(projection)),next);
  const fresh=freshActivity(restored,'structured',uml);
  expect(fresh.nodes.filter(n=>n.targetProcessId==='P')).toHaveLength(2);
  expect(fresh.meta.source.context.definitions.Prepare.source).toBe('i2 . C');
  expect(fresh.meta.source.context.library.processes).toHaveLength(1);
  expect(JSON.parse(projection.contextKey).definitions.Prepare.source).toBe('i1 . C');
  const duplicate={...library,processes:[...library.processes,{...library.processes[0],id:'P2'}]};
  expect(()=>resolveActivityReferences(source,{},duplicate)).toThrow(/Ambiguous/);
});
