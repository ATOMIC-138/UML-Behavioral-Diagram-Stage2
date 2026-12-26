import { describe, expect, it } from 'vitest';
import fixture from '../../fixtures/rs-order-conversion.smd.json';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { readProcessAlgebra } from '../../src/conversion/source';
import { synchronizeSmdRecords } from '../../src/conversion/smdRecords';
import { backend } from '../../src/editor/backend';
import { updateEdge, updateNode, createState, createTransition } from '../../src/editor/editorActions';
import { formatTransitionLabel } from '../../src/editor/umlGeometry';
import { formatTransitionLabelLines } from '../../src/model/interactionLabel';
import { exportSvg } from '../../src/editor/exportSvg';
import type { DiagramProcessAlgebra } from '../../src/shared/diagramContract';
import type { StateMachineDocument } from '../../src/types/graph';

const sourceContext = structuredClone(fixture.meta.context);
const project = (source: string, context: Record<string,unknown> = structuredClone(sourceContext)): DiagramProcessAlgebra => ({ name:'Plain review', source, context });
const generate = (p: DiagramProcessAlgebra) => backend.loadSavedDocument(generateProcessDiagram(p, 'state-machine').file);
const reopen = (d: StateMachineDocument) => backend.loadSavedDocument(backend.exportDocument(d));
const fresh = (d: StateMachineDocument) => generate(readProcessAlgebra('Reopened', reopen(d).meta)!);
const labels = ['Prepare invoice', 'Pack order', 'Dispatch order'];
const semanticEdges = (d: StateMachineDocument) => d.edges.map(e=>[e.id,e.source,e.target,e.sourceInteractionId,e.label,e.guard]).sort();
const ordinary = (d: StateMachineDocument) => d.nodes.filter(n=>n.umlKind==='state');
function assertAnonymous(d: StateMachineDocument,n: number) {
  expect(ordinary(d)).toHaveLength(n);
  expect(ordinary(d).every(s=>s.anonymous && s.label==='' && !s.interaction)).toBe(true);
  expect(new Set(ordinary(d).map(s=>s.id)).size).toBe(n);
}
describe('plain PA SMD fallback: interactions belong to transitions',()=>{
  it('retains sequence endpoints, three edge bindings, anonymous distinct states, and fresh projection',()=>{
    const doc=generate(project('i1 >> i2 >> i3'));
    assertAnonymous(doc,3);
    expect(doc.edges.map(e=>[e.source,e.target,e.sourceInteractionId,e.label])).toEqual([
      ['n1','n2','i1',labels[0]],['n2','n3','i2',labels[1]],['n3','n4','i3',labels[2]],['n4','n5',undefined,undefined],
    ]);
    expect(doc.nodes.find(n=>n.id==='n1')?.pseudostateKind).toBe('initial');
    expect(doc.nodes.find(n=>n.id==='n5')?.umlKind).toBe('final');
    expect(doc.meta?.context?.smdRecords).toBeUndefined();
    expect(semanticEdges(fresh(doc))).toEqual(semanticEdges(doc));
    assertAnonymous(fresh(doc),3);
  });
  it('keeps each interaction and guard together on the three choice exits, with no bypass and shared final',()=>{
    const doc=generate(project('i1 alt[g1,g2] i2 alt[g3] i3'));
    assertAnonymous(doc,3);
    const choice=doc.nodes.find(n=>n.pseudostateKind==='choice')!;
    const final=doc.nodes.find(n=>n.umlKind==='final')!;
    const outgoing=doc.edges.filter(e=>e.source===choice.id);
    expect(outgoing.map(e=>[e.target,e.sourceInteractionId,e.label,e.guard])).toEqual([
      ['n3','i1',labels[0],'g1'],['n4','i2',labels[1],'g2'],['n5','i3',labels[2],'g3']
    ]);
    expect(doc.edges.filter(e=>e.target===final.id).map(e=>e.source).sort()).toEqual(['n3','n4','n5']);
    for (const [i,e] of outgoing.entries()) {
      expect(formatTransitionLabel(e)).toContain(labels[i]);
      expect(formatTransitionLabel(e)).toContain('[g'+(i+1)+']');
      expect(formatTransitionLabelLines(e).join(' ')).toContain(labels[i]);
    }
    const svg=exportSvg(backend.projectVisibleGraph(doc));
    for (const label of labels) expect(svg).toContain(label);
    expect(semanticEdges(fresh(doc))).toEqual(semanticEdges(doc));
  });
  it('retains record-backed named and anonymous states and visible guarded transition labels',()=>{
    const context={...sourceContext,smdRecords:{version:1,states:{a:{label:'Ready'},b:{label:'',anonymous:true},c:{label:'',anonymous:true}},usages:{i1:{state:'a'},i2:{state:'b'},i3:{state:'c'}}}};
    const doc=generate(project('i1 alt[g1,g2] i2 alt[g3] i3',context));
    expect(doc.nodes.find(n=>n.id==='state:a')?.label).toBe('Ready');
    expect(doc.nodes.filter(n=>n.anonymous)).toHaveLength(2);
    const bound=doc.edges.filter(e=>e.sourceInteractionId).sort((a,b)=>a.sourceInteractionId!.localeCompare(b.sourceInteractionId!));
    expect(bound.map(e=>[e.source,e.target,e.guard,e.label])).toEqual([
      ['state:a','final:root','g1',labels[0]],['state:b','final:root','g2',labels[1]],['state:c','final:root','g3',labels[2]]
    ]);
    for (const [i,e] of bound.entries()) expect(formatTransitionLabel(e)).toContain(labels[i]);
    expect(semanticEdges(fresh(doc))).toEqual(semanticEdges(doc));
    expect(fresh(doc).nodes.find(n=>n.id==='state:a')?.label).toBe('Ready');
  });
  it('preserves explicit region names, submachine definition bindings, and compound entry ownership',()=>{
    const context={...sourceContext,definitions:{Prepare:{kind:'SMD',source:'i1 . C'}}};
    const regionDoc=generate(project('(["Check"]: i1 . C)',context));
    const region=regionDoc.regions.find(r=>r.label==='Check')!;
    expect(region).toBeTruthy();expect(ordinary(regionDoc)[0].regionId).toBe(region.id);
    assertAnonymous(regionDoc,1);
    const ref=generate(project('ref Prepare',context));
    expect(ref.nodes.find(n=>n.umlKind==='submachine')).toMatchObject({label:'Prepare',submachine:{id:'Prepare'}});
    const entryDoc=generate(project('entry(i1 >> i2 : i3 . C)',context));
    assertAnonymous(entryDoc,1);expect(ordinary(entryDoc)[0].behaviors?.entry).toEqual(['i1 >> i2']);
    expect(entryDoc.edges.every(e=>!e.sourceInteractionId)).toBe(true);
  });
  it('keeps repeated occurrences distinct and shares the continuation',()=>{
    const doc=generate(project('(((i1 . C) alt[g1,g2] (i1 . C)) >> (i3 . C))'));
    assertAnonymous(doc,3);
    const repeated=doc.edges.filter(e=>e.sourceInteractionId==='i1');
    expect(repeated).toHaveLength(2);expect(new Set(repeated.map(e=>e.target)).size).toBe(2);
    expect(repeated.map(e=>e.guard)).toEqual(['g1','g2']);
    const continuation=ordinary(doc).find(n=>doc.edges.some(e=>e.target===n.id&&e.sourceInteractionId==='i3'))!;
    expect(doc.edges.filter(e=>e.target===continuation.id)).toHaveLength(2);
    expect(semanticEdges(fresh(doc))).toEqual(semanticEdges(doc));
  });
  it('persists naming and guard edits through JSON and a newly projected authored path',()=>{
    const initial=generate(project('i1 alt[g1,g2] i2 alt[g3] i3'));
    const state=ordinary(initial)[0];
    const edited=updateNode(initial,state.id,{label:'Approved',anonymous:false},'LR');
    const synced=synchronizeSmdRecords(initial,edited)!;
    expect(synced).toBeTruthy();
    expect(synced.meta?.context?.smdRecords).toMatchObject({mode:'authoredPaths'});
    let rebuilt=fresh(synced);
    expect(rebuilt.nodes.find(n=>n.id===state.id)).toMatchObject({label:'Approved',anonymous:false});
    expect(semanticEdges(rebuilt)).toEqual(semanticEdges(synced));
    const edge=rebuilt.edges.find(e=>e.sourceInteractionId==='i2')!;
    const next=synchronizeSmdRecords(rebuilt,updateEdge(rebuilt,edge.id,{guard:'edited'}))!;
    expect(next).toBeTruthy();
    rebuilt=fresh(next);
    expect(rebuilt.edges.find(e=>e.id===edge.id)).toMatchObject({guard:'edited',label:labels[1],sourceInteractionId:'i2'});
    expect(formatTransitionLabel(rebuilt.edges.find(e=>e.id===edge.id)!)).toContain(labels[1]);
  });
  it('keeps a directly created state and transition after source-only regeneration',()=>{
    const initial=generate(project('i1 >> i2 >> i3'));
    const added=createState(initial,{x:700,y:300});
    const connected=createTransition(added.doc,added.id,ordinary(initial)[0].id);
    const synced=synchronizeSmdRecords(initial,connected.doc)!;
    expect(synced).toBeTruthy();
    const rebuilt=fresh(synced);
    expect(rebuilt.nodes.some(n=>n.id===added.id)).toBe(true);
    expect(rebuilt.edges.find(e=>e.id===connected.id)).toMatchObject({source:added.id,target:ordinary(initial)[0].id});
    expect(semanticEdges(rebuilt)).toEqual(semanticEdges(synced));
  });
  it('promotes topology edits in bare PA without pre-existing interaction definitions',()=>{
    const doc=generate(project('i1 >> i2',{}));
    const changed=updateNode(doc,ordinary(doc)[0].id,{label:'Named',anonymous:false},'LR');
    const synced=synchronizeSmdRecords(doc,changed)!;
    expect(synced).toBeTruthy();
    const rebuilt=fresh(synced);
    expect(semanticEdges(rebuilt)).toEqual(semanticEdges(synced));
    expect(rebuilt.nodes.find(n=>n.id===ordinary(doc)[0].id)?.label).toBe('Named');
  });
});
