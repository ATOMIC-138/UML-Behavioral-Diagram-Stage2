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
