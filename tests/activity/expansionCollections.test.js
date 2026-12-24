import {it,expect} from 'vitest';
import {loadActivityLib} from './loadActivityLib';
import {checkProcessDocument} from '../../src/conversion/processDocument';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {editData} from '../../src/activity/semanticData';
import {saveActivity,restoreActivity,freshActivity} from '../../src/activity/semanticPersistence';
import sample from './expansionCollections.cjs';

const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
function generate(example=structuredClone(sample)){
  const checked=checkProcessDocument(example.source,'AD');
  expect(checked.compatible).toBe(true);
  return generateActivityProjection(example,'smart',uml,{checked});
}
it.each(['parallel','iterative','stream'])('projects four explicit and implicit boundaries in %s',mode=>{
  const example=structuredClone(sample);
  example.source=sample.source.replace('parallel',mode);
  const {input,projection}=generate(example);
  const doc=model.prepare(input).doc;
  expect(doc.regions).toMatchObject([{mode,members:['n1']}]);
  expect(doc.nodes.filter(n=>n.interaction==='iWork')).toHaveLength(1);
  expect(doc.edges.filter(e=>e.kind==='object').map(e=>e.sourcePin||e.targetPin).sort())
    .toEqual(['n1.in.order','n1.in.tax','n1.out.invoice','n1.out.receipt']);
  const tax=doc.nodes.find(n=>n.id==='taxes');
  tax.boundary.collection='new taxes';
  doc.regions[0].padding=40;
  model.attachBoundaries(doc);
  const next=editData(projection,doc);
  const restored=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),next))),uml);
  expect(restored.graph).toEqual(next.graph);
  for(const layout of ['smart','structured']){
    const input=freshActivity(restored,layout,uml);
    expect(input.nodes.every(n=>n.x===undefined)).toBe(true);
    const fresh=model.prepare(input).doc;
    verifyActivityPreview(fresh,restored);
    const box=uml.regionBox(fresh,fresh.regions[0]);
    for(const dir of ['in','out']){
      const ports=fresh.nodes.filter(n=>n.boundary?.dir===dir);
      expect(ports).toHaveLength(2);
      expect(Math.abs(ports[0].x-ports[1].x)).toBeGreaterThan(56);
      for(const n of ports) expect(n.y+7).toBeCloseTo(box.y+(dir==='out'?box.height:0));
    }
    const svg=uml.exportSVG(model.toDrawing(fresh));
    expect(svg.match(/data-kind="expansionNode"/g)).toHaveLength(4);
    for(const text of ['new taxes','invoices','taxFlow','invoiceFlow','«'+mode+'»']) expect(svg).toContain(text);
  }
});
it('preserves the structured parent of the expansion and its internal boundary flows',()=>{
  const example=structuredClone(sample);
  example.context.options.dataBindings.structured=[{kind:'structured',id:'outer',label:'Fulfil',members:['batch']}];
  const {projection}=generate(example);
  expect(projection.graph.structured[0].internal).toEqual(expect.arrayContaining(['taxFlow','invoiceFlow','consume','produce']));
  for(const layout of ['smart','structured']){
    const doc=model.prepare(freshActivity(projection,layout,uml)).doc;
    verifyActivityPreview(doc,projection);
    const [inner,outer]=doc.regions.map(r=>uml.regionBox(doc,r));
    expect(outer.x).toBeLessThan(inner.x);
    expect(outer.y+outer.height).toBeGreaterThan(inner.y+inner.height);
  }
});
it('does not guess when multiple typed pins remain',()=>{
  const example=structuredClone(sample);
  example.context.options.dataBindings.edges=[];
  expect(()=>generate(example)).toThrow(/Ambiguous/);
});
it('rejects connected direction changes and duplicate collections without mutating the source',()=>{
  const {input,projection}=generate();
  const before=structuredClone(projection);
  const doc=model.prepare(input).doc;
  const tax=doc.nodes.find(n=>n.id==='taxes');
  tax.boundary.dir='out';
  expect(()=>editData(projection,doc)).toThrow();
  tax.boundary.dir='in';
  tax.boundary.collection='orders';
  expect(()=>editData(projection,doc)).toThrow();
  expect(projection).toEqual(before);
});
