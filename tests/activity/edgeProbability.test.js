import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { applyActivityTransaction } from '../../src/activity/semanticEditing';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { editData } from '../../src/activity/semanticData';
import { parameterExample } from '../../src/activity/dataExample';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const project = { name: 'Outcome', source: 'iReview . iApprove . C', context: {} };
const start = () => generateActivityProjection(project, 'smart', uml).projection;
const change = (document, value) => applyActivityTransaction(document, [
  { type: 'edge-probability', edgeId: document.edges[1].id, value },
], { mode: 'complete' });

it.each([0, 0.125, 1])('keeps probability %s on exactly one outcome and clears it explicitly', value => {
  const base = start();
  const { document } = change(base.document, value);
  expect(base.document.edges[1]).not.toHaveProperty('probability');
  const edited = { ...base, document };
  const doc = model.prepare(freshActivity(edited, 'smart', uml)).doc;
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited)));
  const restored = restoreActivity(saved, uml);
  for (const mode of ['smart', 'structured']) {
    const rebuilt = model.prepare(freshActivity(restored, mode, uml)).doc;
    const annotated = rebuilt.edges.filter(e => e.probability !== undefined);
    expect(annotated).toMatchObject([{ id: document.edges[1].id, probability: value }]);
    expect(uml.exportSVG(model.toDrawing(rebuilt))).toContain('{probability = ' + value + '}');
  }
  expect(change(document, undefined).document.edges[1]).not.toHaveProperty('probability');
  saved.edges.find(e => e.id === document.edges[1].id).probability = value === 1 ? 0 : 1;
  expect(() => restoreActivity(saved, uml)).toThrow();
});

it.each([-0.01, 1.01, NaN, Infinity, '0.5', null, false])('rejects malformed probability %j', value => {
  const { document } = start();
  expect(change(document, value).ok).toBe(false);
  expect(document.edges[1]).not.toHaveProperty('probability');
});

it('retains zero independently from an object flow weight', () => {
  const { name, pa: source, context } = parameterExample;
  const { input, projection } = generateActivityProjection({ name, source, context }, 'smart', uml);
  const { doc } = model.prepare(input);
  const flow = doc.edges.find(e => e.kind === 'object');
  Object.assign(flow, { weight: '2', probability: 0 });
  const edited = editData(projection, doc);
  const fresh = freshActivity(edited, 'structured', uml);
  expect(fresh.edges.find(e => e.id === flow.id)).toMatchObject({ weight: '2', probability: 0 });
  flow.probability = -1;
  expect(() => editData(edited, doc)).toThrow(/probability/);
});
