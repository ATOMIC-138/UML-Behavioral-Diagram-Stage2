import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { editData } from '../../src/activity/semanticData';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const source = '((i1 . C) alt [yes,else] (i2 . C)) >> ((i3 . C) alt [ok,else] (i4 . C))';
function fixture() {
  const decisions = uml.fromProcessAlgebra(source, {}, 'smart').nodes.filter(n => n.type === 'decision');
  expect(decisions).toHaveLength(2);
  const dataBindings = {
    nodes: ['left','right'].map(id => ({ id, type: 'object', label: id })),
    edges: [{ id: 'extra', from: 'left', to: decisions[0].id, decisionInput: true }],
  };
  const { input, projection } = generateActivityProjection({ name: 'Flow', source,
    context: { options: { dataBindings } } }, 'smart', uml);
  const { doc } = model.prepare(input);
  return { doc, projection, edge: doc.edges.find(e => e.id === 'extra'), target: decisions[1].id };
}

it('preserves the additional role, ID, guards and decision behavior through both endpoint edits and JSON', () => {
  const { doc, projection, edge, target } = fixture();
  doc.nodes.find(n => n.id === target).decisionInputBehavior = 'compute';
  edge.from = 'right';
  const moved = editData(projection, doc);
  edge.to = target;
  const result = editData(moved, doc);
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), result)));
  const restored = restoreActivity(saved, uml);
  for (const layout of ['smart','structured']) {
    const next = model.prepare(freshActivity(restored, layout, uml)).doc;
    expect(next.edges.filter(e => e.decisionInput)).toEqual([expect.objectContaining({
      id: 'extra', from: 'right', to: target, kind: 'object', decisionInput: true,
    })]);
    expect(next.nodes.find(n => n.id === target).decisionInputBehavior).toBe('compute');
    expect(next.edges.filter(e => e.kind === 'control').map(e => [e.id,e.label]))
      .toEqual(doc.edges.filter(e => e.kind === 'control').map(e => [e.id,e.label]));
  }
  delete saved.edges.find(e => e.id === 'extra').decisionInput;
  expect(() => restoreActivity(saved, uml)).toThrow();
});

it.each(['from', 'to'])('rejects silent role loss on %s reconnection but allows explicit clearing', field => {
  const { doc, projection, edge, target } = fixture();
  delete edge.decisionInput;
  const cleared = editData(projection, doc);
  edge[field] = field === 'from' ? 'right' : target;
  expect(() => editData(projection, doc)).toThrow(/role/);
  expect(() => editData(cleared, doc)).not.toThrow();
});

it('requires the role to survive a source pin switch on the same action', () => {
  const { doc, projection, edge } = fixture();
  const owner = doc.nodes.find(n => n.type === 'action');
  owner.pins = ['first', 'second'].map(id => ({ id, name: id, dir: 'out' }));
  Object.assign(edge, { from: owner.id, sourcePin: 'first' });
  const pinned = editData(projection, doc);
  edge.sourcePin = 'second';
  expect(editData(pinned, doc).graph.edges.find(e => e.id === edge.id))
    .toMatchObject({ sourcePin: 'second', decisionInput: true });
  delete edge.decisionInput;
  expect(() => editData(pinned, doc)).toThrow(/role/);
  edge.sourcePin = 'first';
  const cleared = editData(pinned, doc);
  edge.sourcePin = 'second';
  expect(() => editData(cleared, doc)).not.toThrow();
});
