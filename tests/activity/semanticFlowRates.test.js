import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { dataExample } from '../../src/activity/dataExample';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { restoreActivity, saveActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { editData } from '../../src/activity/semanticData';
import { flowProperties } from '../../src/activity/semanticFlowRates';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
it('rejects non-boolean streaming', () => {
  expect(() => flowProperties({ streaming: 'false' })).toThrow();
});

for (const dir of ['in','out']) for (const streaming of [true,false]) {
  it('preserves ' + dir + ' streaming=' + streaming, () => {
    const { input, projection } = generateActivityProjection({ ...dataExample, source: dataExample.pa }, 'smart', uml);
    const { doc } = model.prepare(input);
    const owner = doc.nodes.find(n => n.pins?.some(p => p.dir === dir));
    const pin = owner.pins.find(p => p.dir === dir);
    Object.assign(pin, { streaming, extension: 'keep' });
    const expected = structuredClone(pin);
    model.setPins(doc, owner.id, owner.pins);
    const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), editData(projection, doc))));
    const only = { ...restoreActivity(file), source: '', contextKey: '{}' };
    for (const layout of ['smart','structured']) {
      const rebuilt = model.prepare(freshActivity(only, layout, {})).doc;
      expect(rebuilt.nodes.find(n => n.id === owner.id).pins).toContainEqual(expected);
    }
  });
}

for (const rateKind of ['continuous','discrete']) {
  for (const streaming of [false,true]) for (const dir of ['in','out']) {
    it([dir, streaming, rateKind].join(' '), () => {
      const spec = { name: 'ticket', type: 'Ticket', rateKind, rate: ' x < y ', units: 'kg/s', streaming };
      const context = { interactions: { iStart: { [dir === 'in' ? 'inputs' : 'outputs']: [spec] } } };
      const { projection } = generateActivityProjection({ name: 'Flow', source: 'iStart . C', context }, 'smart', uml);
      expect(projection.path).toBe('semantic');
      const pin = projection.document.nodes.find(n => n.pins?.length).pins[0];
      expect(pin).toMatchObject({ ...spec, direction: dir });
      for (const mode of ['smart','structured']) {
        const doc = model.prepare(freshActivity(projection,mode,uml)).doc;
        expect(doc.nodes.flatMap(n => n.pins || [])).toContainEqual(expect.objectContaining({ ...spec, dir, id: pin.id }));
      }
    });
  }
  it('optional rate and units ' + rateKind, () => {
    for (const extra of [{}, { rate: 'f(t)' }, { units: 's⁻¹' }]) {
      const fields = { rateKind, ...extra };
      expect(flowProperties(fields)).toEqual(fields);
    }
  });
}
it.each([{rateKind:'bad'}, {rate:'orphan'}, {rateKind:'continuous', units:2}])('rejects %j', data => {
  expect(() => flowProperties(data)).toThrow();
});

it('binds context rate to a direct flow and rejects a malformed restoration', () => {
  const context = {
    interactions: { iStart: { outputs: ['a'] }, iWork: { inputs: ['b'] } },
    objectFlows: [{ from:'iStart', fromPin:'a', to:'iWork', toPin:'b', rateKind:'continuous', units:'m/s' }],
  };
  const {input,projection} = generateActivityProjection({name:'Rate', source:'iStart . iWork . C',context},'smart',uml);
  const snapshot = saveActivity(model.serialize(model.prepare(input).doc),projection);
  const bad = structuredClone(snapshot);
  const edge = bad.activitySemantic.document.edges.find(e => e.kind === 'object');
  expect(edge).toMatchObject({rateKind:'continuous',units:'m/s'});
  edge.rateKind = 'invalid';
  expect(() => restoreActivity(bad)).toThrow();
  expect(restoreActivity(snapshot).document).toEqual(projection.document);
});

it('keeps call parameters independent from expansion mode', () => {
  const { processAlgebra: source, context } = JSON.parse(readFileSync('docs/ghip/scenario-d/reference.json','utf8'));
  const params = context.interactions.ProcessOrder;
  params.inputs = [{ name:'item', type:'Order', streaming:true, rateKind:'discrete' }];
  params.outputs = [{ name:'result', type:'Receipt', streaming:false, rateKind:'continuous' }];
  const { projection } = generateActivityProjection({name:'Parameters',source,context},'smart',uml);
  const graph = projection.graph;
  expect(graph.regions[0].mode).toBe('parallel');
  const call = graph.nodes.find(n => n.type === 'call');
  expect(call.pins.map(p => [p.dir,p.streaming,p.rateKind])).toEqual([['in',true,'discrete'],['out',false,'continuous']]);
  for (const layout of ['smart','structured']) {
    const input = freshActivity({ ...projection, source:'', contextKey:'{}' },layout,{});
    expect(input.nodes.find(n => n.id === call.id).pins).toEqual(call.pins);
  }
});

it('rebuilds data flows without geometry, including name and constraint', () => {
  const {input,projection} = generateActivityProjection({...dataExample,source:dataExample.pa},'smart',uml);
  const doc = model.prepare(input).doc;
  const edge = doc.edges.find(e => e.id === 'deskFlow');
  const fields = {rateKind:'discrete',rate:'sample(t)',units:'Hz',name:'dispatch',constraint:'{batch}'};
  Object.assign(edge,fields,{manual:true});
  const edited = editData(projection,doc);
  const only = { ...edited, source:'', contextKey:'{}' };
  expect(JSON.stringify(only.graph)).not.toMatch(/"(manual|waypoints|points|x|y)":/);
  for (const layout of ['smart','structured']) {
    const fresh = model.prepare(freshActivity(only,layout,{})).doc;
    expect(fresh.edges.find(e => e.id === edge.id)).toMatchObject({...fields,sourcePin:edge.sourcePin});
    expect(uml.exportSVG(model.toDrawing(fresh),'Rates')).toContain('«discrete» sample(t) Hz');
  }
});

it('retains legacy graphical fields without claiming a semantic projection', () => {
  const pin = {id:'p',dir:'in',name:'reading',streaming:true,rateKind:'discrete',rate:'x',units:'Hz'};
  const snapshot = model.serialize(model.prepare({nodes:[{id:'a',type:'action',pins:[pin]}],edges:[]}).doc);
  expect(restoreActivity(snapshot)).toBeNull();
  expect(model.prepare(snapshot).doc.nodes[0].pins[0]).toMatchObject(pin);
  snapshot.nodes[0].pins[0].streaming = 1;
  expect(() => restoreActivity(snapshot)).toThrow();
});

it.each(['smart','structured'])('rebuilds exported model alone with %s routing', mode => {
  const document = JSON.parse(readFileSync('docs/ghip/streaming-flow-rates/model-only.json','utf8'));
  expect(JSON.stringify(document)).not.toMatch(/"(manual|waypoints|points|layout|x|y)":/);
  const projection = {path:'semantic',document,source:'',contextKey:'{}'};
  const doc = model.prepare(freshActivity(projection,mode,uml)).doc;
  const flow = document.edges.find(e => e.kind === 'object');
  expect(doc.edges.find(e => e.id === flow.id)).toMatchObject({
    sourcePin:flow.source.pinId,targetPin:flow.target.pinId,rateKind:'discrete',rate:'f(t)',units:'Hz',
  });
  const svg = uml.exportSVG(model.toDrawing(doc),'Rates');
  expect(svg).toContain('{stream} «continuous»');
  expect(svg).toContain('{stream} «discrete» n / Δt kg/s');
  expect(svg).toContain('«discrete» f(t) Hz');
});
