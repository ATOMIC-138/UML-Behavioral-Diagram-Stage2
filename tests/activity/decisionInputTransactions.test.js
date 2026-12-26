import { expect, it } from 'vitest';
import { editData } from '../../src/activity/semanticData';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');

function fixture() {
  const source = '((i1 . C) alt [yes,else] (i2 . C)) >> ((i3 . C) alt [ok,else] (i4 . C))';
  const [a,b] = uml.fromProcessAlgebra(source, {}, 'smart').nodes.filter(n => n.type === 'decision');
  const dataBindings = {
    nodes: ['left','right'].map(id => ({ id, type: 'object', label: id })),
    edges: [{ id: 'input', from: 'left', to: a.id, decisionInput: true },
      { id: 'regular', from: 'right', to: a.id }],
  };
  const { input, projection } = generateActivityProjection({
    name: 'Decision input', source, context: { options: { dataBindings } },
  }, 'smart', uml);
  const { doc } = model.prepare(input);
  return { doc, projection, flow: doc.edges.find(e => e.id === 'input'), second: b.id };
}

it('allows simultaneous changes at both ends only with the original role intact', () => {
  const { doc, projection, flow, second } = fixture();
  const before = structuredClone(projection);
  Object.assign(flow, { from: 'right', to: second });
  const moved = editData(projection, doc);
  expect(moved.graph.edges.find(e => e.id === flow.id)).toMatchObject({
    from: 'right', to: second, decisionInput: true,
  });
  delete flow.decisionInput;
  expect(() => editData(projection, doc)).toThrow(/Clear the decision input role/);
  expect(projection).toEqual(before);
});

it('permits intentional deletion and recreation as a distinct ordinary flow', () => {
  const { doc, projection, flow } = fixture();
  doc.edges = doc.edges.filter(e => e !== flow);
  const removed = editData(projection, doc);
  expect(removed.graph.edges.some(e => e.id === flow.id)).toBe(false);
  const replacement = { ...flow, id: 'new' };
  delete replacement.decisionInput;
  doc.edges.push(replacement);
  const created = editData(removed, doc);
  expect(created.graph.edges.some(e => e.decisionInput)).toBe(false);
  replacement.decisionInput = true;
  expect(editData(created, doc).graph.edges.filter(e => e.decisionInput).map(e => e.id)).toEqual(['new']);
});

it('keeps two independent roles and a regular object flow after serialization and layout switching', () => {
  const { doc, projection, flow, second } = fixture();
  const extra = { ...flow, id: 'separate', from: 'right' };
  doc.edges.push(extra);
  expect(() => editData(projection, doc)).toThrow(/unique additional/);
  extra.to = second;
  const edited = editData(projection, doc);
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited)));
  const reopened = restoreActivity(saved, uml);
  for (const layout of ['smart','structured']) {
    const { edges } = freshActivity(reopened, layout, uml);
    expect(edges.filter(e => e.decisionInput).map(e => [e.id,e.to])).toEqual([['input',flow.to],['separate',second]]);
    expect(edges.find(e => e.id === 'regular').decisionInput).toBeUndefined();
  }
});

it('rejects removal of a used output pin without mutating the last valid binding', () => {
  const { doc, projection, flow } = fixture();
  const action = doc.nodes.find(n => n.type === 'action');
  action.pins = [{ id: 'out', dir: 'out', name: 'order' }];
  Object.assign(flow, { from: action.id, sourcePin: 'out' });
  const pinned = editData(projection, doc);
  action.pins = [];
  expect(() => editData(pinned, doc)).toThrow(/pin/);
  delete flow.sourcePin;
  expect(() => editData(pinned, doc)).toThrow(/pin/);
  expect(pinned.graph.edges.find(e => e.id === flow.id)).toMatchObject({ sourcePin: 'out', decisionInput: true });
});
