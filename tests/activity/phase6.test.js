import { it, expect } from 'vitest';
import fixture from '../../fixtures/rs-order-conversion.smd.json';
import { checkProcessDocument, diagramCheckOptions } from '../../src/conversion/processDocument';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { loadActivityLib } from './loadActivityLib';
import { editBranches } from '../../src/activity/semanticBranches';
import { saveProcessRecord } from '../../src/shared/libraries/process';
import station from '../../examples/group-c-libraries/LibraryExample.json';
import { projectInput, resolveActivityReferences, refreshActivityReferences } from '../../src/activity/sharedSync';
import { emptyLibrary } from '../../src/shared/libraries/model';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const sources = [
  'i1', 'i1 >> i2 >> i3', 'i1 . i2 . C', 'i1 alt[g1,g2] i2',
  'i1 alt[g1,g2] i2 alt[g3] i3', '(loop(2,4)[ok]: i1 . C)', '(["Check"]: i1 . C)',
  '([expansion[parallel]]: i1 . C)', '([interrupt[i2:i3 . C]]: i1 . C)', 'ref Prepare',
  'i1 par i2', 'i1 par i2 par i3', 'i1 par (i2 par i3)',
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
    const sizes = new Map([
      ['i1 par i2', [2]],
      ['i1 par i2 par i3', [3]],
      ['i1 par (i2 par i3)', [2,2]],
    ]).get(source);
    if (sizes) {
      expect(projection.path).toBe('branches');
      const groups = projection.graph.branches.filter(g=>g.kind==='par');
      expect(groups.map(g=>g.operands.length).sort()).toEqual(sizes);
      for (const group of groups) {
        expect(doc.nodes.some(n=>n.id===group.head && n.type==='fork')).toBe(true);
        expect(doc.nodes.some(n=>n.id===group.tail && n.type==='join')).toBe(true);
      }
      expect(doc.nodes.filter(n=>n.type==='action').map(n=>n.interaction).sort()).toEqual(source.match(/i[0-9]+/g).sort());
    }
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

it('resolves a blank editor without a saved owner and refreshes both calls by library ID',()=>{
  const library=saveProcessRecord(emptyLibrary(),{id:'P',name:'Prepare',expression:'i1 . C',references:[]});
  const source='ref Prepare >> ref Prepare';
  const context=resolveActivityReferences(source,fixture.meta.context,library);
  const {projection}=common({name:'Main',source,context});
  for (const route of ['common','native']) {
    const p={name:'Main',source,context:{...fixture.meta.context,library}};
    const result=route==='common' ? common(p) : generateActivityProjection(p,'smart',uml);
    expect(result.projection.graph.nodes.filter(n=>n.targetProcessId==='P')).toHaveLength(2);
  }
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

it.each(['iterative','stream','parallel'])('keeps a mode-only %s region without inventing collection pins', mode=>{
  const {doc}=common(project('([expansion['+mode+']]: i1 . C)'));
  expect(doc.regions).toMatchObject([{kind:'expansion',mode,unbound:true,
    members:[doc.nodes.find(n=>n.interaction==='i1').id]}]);
  expect(doc.nodes.some(n=>n.boundary)).toBe(false);
});

it('moves one handler to an existing ordinary exit without changing any endpoints',()=>{
  const p=project(sources[8]);
  const {doc}=common(p);
  const old=doc.edges.find(e=>e.kind==='interrupt');
  const region=doc.regions.find(r=>r.id===old.interruptRegionId);
  const other=doc.edges.find(e=>e.kind==='control' && region.members.includes(e.from) && !region.members.includes(e.to));
  p.context.options={regionConditions:{},interruptExits:{[old.id]:other.id}};
  const rebound=common(p).doc;
  expect(rebound.edges.map(e=>[e.id,e.from,e.to])).toEqual(doc.edges.map(e=>[e.id,e.from,e.to]));
  expect(rebound.edges.filter(e=>e.kind==='interrupt')).toMatchObject([{id:other.id,
    interruptRegionId:region.id,handler:{event:'i2',triggerNodeId:old.from,sourceEdgeId:old.id}}]);
  expect(rebound.edges.find(e=>e.id===old.id)).toMatchObject({kind:'control'});
  for (const bad of ['missing',doc.edges.find(e=>e.to===other.from).id]) {
    p.context.options.interruptExits[old.id]=bad;
    expect(()=>generateProcessDiagram(p,'activity')).toThrow(/exit/);
  }
});

it.each(['discrete','continuous'])('projects an annotated %s object flow with independent values',rateKind=>{
  const p=project('i1 . i2 . C');
  p.context.interactions.i1.outputs=['out : Order'];
  p.context.interactions.i2.inputs=['in : Item'];
  const fields={name:'delivery',constraint:'{batch}',weight:'3',rateKind,rate:'12',units:'Hz',
    selectionBehavior:{id:'choose',reference:'First'},
    transformationBehavior:{reference:'Convert',sourceType:'Order',resultType:'Item'}};
  p.context.objectFlows=[{from:'i1',fromPin:'out',to:'i2',toPin:'in',guard:'paid',...fields}];
  const {doc}=common(p);
  const flow=doc.edges.find(e=>e.kind==='object');
  expect(flow).toMatchObject({...fields,label:'[paid]'});
  const svg=uml.exportSVG(model.toDrawing(doc));
  for(const text of ['12 Hz','First','Convert','batch','paid','weight = 3']) expect(svg).toContain(text);
});

it.each(['createObject','destroyObject','valueSpecification','readVariable','writeVariable',
  'addVariableValue','removeVariableValue','clearVariableValue'])('retains %s target, usage and typed pin',kind=>{
  const p=project('i1 . i1 . C');
  const dir=['createObject','valueSpecification','readVariable'].includes(kind)?'out':'in';
  p.context.interactions.i1={kind,target:'Order',label:'Work',
    ...(kind!=='clearVariableValue' && {[dir==='out'?'outputs':'inputs']:['item : Order']})};
  const {doc}=common(p);
  const actions=doc.nodes.filter(n=>n.specialAction);
  expect(actions).toHaveLength(2);
  for (const n of actions) {
    expect(n.specialAction).toMatchObject({kind,target:'Order',usageId:n.id});
    if(kind!=='clearVariableValue') expect(n.pins[0]).toMatchObject({id:n.specialAction.pinId,dir,type:'Order'});
  }
  expect(uml.exportSVG(model.toDrawing(doc))).toContain(kind);
});
