import { expect, it } from 'vitest';
import { parameterExample } from '../../src/activity/dataExample';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { editData } from '../../src/activity/semanticData';
import { restoreActivity, saveActivity, freshActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
function sample() {
  const { name, pa, context } = structuredClone(parameterExample);
  const { input, projection } = generateActivityProjection({ name, source: pa, context }, 'smart', uml);
  expect(projection.path).toBe('data');
  return { projection, doc: model.prepare(input).doc };
}

it('keeps declared parameter IDs and frame positions across reload and both layouts', () => {
  const { projection, doc } = sample();
  const p = doc.meta.activity.parameters[1];
  p.name = 'Draft';
  model.updateNodeOnly(doc, 'source', { parameterId: p.id, label: p.name });
  const edited = editData(projection, doc);
  expect(projection.graph.meta.activity.parameters[1].name).toBe('Revision');
  const restored = restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited))), uml);
  for (const layout of ['smart', 'structured']) {
    const rebuilt = model.prepare(freshActivity(restored, layout, uml)).doc;
    expect(editData(restored, rebuilt).graph).toEqual(edited.graph);
    const drawing = model.toDrawing(rebuilt);
    const frame = drawing.partitions.find(p => p.id === 'activity-frame');
    for (const [id, x] of [['source', frame.x], ['destination', frame.x + frame.w]]) {
      const n = model.nodeById(rebuilt, id);
      expect(n.x + n.width / 2).toBeCloseTo(x);
    }
    const svg = uml.exportSVG(drawing, 'Review');
    expect(svg).toContain('Draft : Report');
    expect(svg).toContain('Approved : Report');
    expect(svg).toContain('act Review reports');
  }
});

it.each(['inout', 'return'])('retains the declared %s direction on an output', direction => {
  const { projection, doc } = sample();
  doc.meta.activity.parameters[2].direction = direction;
  const edited = editData(projection, doc);
  const rebuilt = model.prepare(freshActivity(edited, 'structured', uml)).doc;
  expect(rebuilt.meta.activity.parameters[2].direction).toBe(direction);
  const frame = uml.activityFrame(rebuilt);
  const output = model.nodeById(rebuilt, 'destination');
  expect(output.x + output.width / 2).toBeCloseTo(frame.x + frame.w);
});

it.each(['id', 'direction', 'typeId'])('rejects a mismatched parameter %s', field => {
  const { projection, doc } = sample();
  doc.meta.activity.parameters[0][field] = field === 'direction' ? 'out' : 'missing';
  if (field === 'typeId') model.nodeById(doc, 'source').objectType = 'missing';
  expect(() => editData(projection, doc)).toThrow();
});
