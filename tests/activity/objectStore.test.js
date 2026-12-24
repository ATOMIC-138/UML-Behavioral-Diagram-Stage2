import { expect, it } from 'vitest';
import example from '../../docs/ghip/object-store/input.json';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { editData } from '../../src/activity/semanticData';
import { restoreActivity, saveActivity, freshActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');

it('preserves native shorthand linking an initial node directly to an object', () => {
  const { projection } = generateActivityProjection({ ...example, source: 'oReport . iReview . C' }, 'smart', uml);
  expect(projection.path).toBe('legacy');
});

it.each(['Object node between pins', 'Several pins and object flows', 'Data store and central buffer'])(
  'preserves object identity in %s', name => {
    const { pa, context } = uml.examples().find(sample => sample.name === name);
    const { projection } = generateActivityProjection({ name, source: pa, context }, 'smart', uml);
    expect(projection.path).toBe('data');
    for (const layout of ['smart', 'structured']) {
      const { doc } = model.prepare(freshActivity(projection, layout, uml));
      expect(editData(projection, doc).graph).toEqual(projection.graph);
    }
  });

it.each(['object', 'dataStore'])('rebuilds a standalone %s without a buffer or the original PA', kind => {
  const context = structuredClone(example.context);
  context.interactions.oReport.kind = kind;
  const { input, projection } = generateActivityProjection({ ...example, source: 'iWrite . oReport . iReview . C', context }, 'smart', uml);
  expect(projection.path).toBe('data');
  const { doc } = model.prepare(input);
  const node = doc.nodes.find(n => n.interaction === 'oReport');
  const expected = structuredClone(projection.graph);
  const links = expected.edges.filter(e => e.kind === 'object');
  expect(links).toHaveLength(2);
  expect(links.find(e => e.to === node.id).sourcePin).toBeTruthy();
  expect(links.find(e => e.from === node.id).targetPin).toBeTruthy();
  let current = projection;
  for (const [key, value] of [['label', 'Final'], ['objectType', 'Memo'], ['state', ''], ['state', 'issued']]) {
    model.updateNode(doc, node.id, { [key]: value });
    const target = expected.nodes.find(n => n.id === node.id);
    if (value) target[key] = value;
    else delete target[key];
    current = editData(current, doc);
    expect(current.graph).toEqual(expected);
  }
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), current)));
  const restored = restoreActivity(saved, uml);
  for (const layout of ['smart', 'structured']) {
    const fresh = freshActivity({ ...restored, source: '', contextKey: '{}' }, layout, uml);
    const rebuilt = model.prepare(fresh).doc;
    expect(editData(restored, rebuilt).graph).toEqual(expected);
    const svg = uml.exportSVG(model.toDrawing(rebuilt), 'Object');
    expect(svg).toContain('Final : Memo');
    expect(svg).toContain('[issued]');
    expect(svg.includes('«datastore»')).toBe(kind === 'dataStore');
  }
});
