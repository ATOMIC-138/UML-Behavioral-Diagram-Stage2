import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { applyActivityTransaction } from '../../src/activity/semanticEditing';
import { editData } from '../../src/activity/semanticData';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { parameterExample } from '../../src/activity/dataExample';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const project = { name: 'Batch', source: 'iCollect . iDispatch . C', context: {} };
const start = () => generateActivityProjection(project, 'smart', uml).projection;
const change = (document, value) => applyActivityTransaction(document, [
  { type: 'edge-text', field: 'weight', edgeId: document.edges[1].id, value },
], { mode: 'complete' });

it.each(['smart', 'structured'])('round-trips a literal weight expression safely in %s', layout => {
  const base = start();
  const weight = 'if a < b then a + 1 else b';
  const result = change(base.document, weight);
  expect(result.ok).toBe(true);
  const edited = { ...base, document: result.document };
  const doc = model.prepare(freshActivity(edited, layout, uml)).doc;
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited)));
  const restored = restoreActivity(saved, uml);
  expect(restored.document.edges[1].weight).toBe(weight);
  expect(base.document.edges[1]).not.toHaveProperty('weight');
  const svg = uml.exportSVG(model.toDrawing(doc));
  expect(svg).toContain('{weight = if a &lt; b then a + 1 else b}');
  expect(change(restored.document, '').document.edges[1]).not.toHaveProperty('weight');
  saved.edges.find(e => e.id === result.document.edges[1].id).weight = '42';
  expect(() => restoreActivity(saved, uml)).toThrow();
});

it.each(['   ', 3, { value: 'a' }])('rejects malformed stored weights %j', weight => {
  const projection = start();
  const doc = model.prepare(freshActivity(projection, 'smart', uml)).doc;
  const saved = saveActivity(model.serialize(doc), projection);
  saved.activitySemantic.document.edges[1].weight = weight;
  expect(() => restoreActivity(saved, uml)).toThrow(/weight/);
});

it('keeps an object flow weight independent from the constraint and pin bindings', () => {
  const { name, pa: source, context } = parameterExample;
  const { input, projection } = generateActivityProjection({ name, source, context }, 'smart', uml);
  const { doc } = model.prepare(input);
  const edge = doc.edges.find(e => e.kind === 'object');
  Object.assign(edge, { weight: '2', constraint: '{limit}' });
  const edited = editData(projection, doc);
  const saved = saveActivity(model.serialize(doc), edited);
  for (const layout of ['smart','structured']) {
    const rebuilt = model.prepare(freshActivity(restoreActivity(saved, uml), layout, uml)).doc;
    expect(editData(edited, rebuilt).graph).toEqual(edited.graph);
    const svg = uml.exportSVG(model.toDrawing(rebuilt));
    expect(svg).toContain('{weight = 2}');
    expect(svg).toContain('{limit}');
  }
});

it.each(['smart', 'structured'])('preserves integrated parameter flow annotations in %s', layout => {
  const { name, pa: source, context } = parameterExample;
  const { input, projection } = generateActivityProjection({ name, source, context }, layout, uml);
  const { doc } = model.prepare(input);
  const owner = doc.nodes.find(n => n.parameterId);
  const edge = doc.edges.find(e => e.kind === 'object' && e.from === owner.id);
  doc.meta.activity.parameters.find(parameter => parameter.id === owner.parameterId).streaming = true;
  const annotations = {
    rateKind: 'continuous', rate: '5', units: 'Hz', weight: 'batchSize', probability: 0,
    selectionBehavior: { id: 'priority', reference: 'First eligible report' },
    transformationBehavior: { reference: 'prepareReport', sourceType: 'Draft', resultType: 'Report' },
  };
  Object.assign(edge, annotations);
  const edited = editData(projection, doc);
  const snapshot = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited)));
  const restored = restoreActivity(snapshot, uml);
  const rebuilt = model.prepare(freshActivity(restored, layout, uml)).doc;
  expect(rebuilt.edges.find(e => e.id === edge.id)).toMatchObject({
    ...annotations, from: owner.id, to: edge.to, targetPin: edge.targetPin,
  });
  expect(rebuilt.nodes.find(n => n.id === owner.id).parameterId).toBe(owner.parameterId);
  expect(rebuilt.meta.activity.parameters.find(parameter => parameter.id === owner.parameterId).streaming).toBe(true);
  expect(editData(restored, rebuilt).graph).toEqual(edited.graph);
  const svg = uml.exportSVG(model.toDrawing(rebuilt));
  for (const label of ['Hz', '{weight = batchSize}', '{probability = 0}', '{stream}',
    '«transformation» prepareReport (Draft → Report)']) expect(svg).toContain(label);
});
