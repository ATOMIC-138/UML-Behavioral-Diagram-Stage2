import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const examples = uml.examples().filter(item => !/^Invalid/.test(item.category));
function generate(pa, context = {}) {
  const { input, projection } = generateActivityProjection({ name: 'GHIP', source: pa, context }, 'smart', uml);
  return { doc: model.prepare(input).doc, projection };
}
function example(number) {
  const { pa, context } = examples[number - 1];
  return generate(pa, context).doc;
}
function reopen(doc) {
  const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), null)));
  expect(restoreActivity(file)).toBeNull();
  return model.prepare(file).doc;
}
const svg = doc => uml.exportSVG(model.toDrawing(doc), 'GHIP');

it('A: distinguishes repeated uses and reroutes the two native exits without promoting the normal one', () => {
  const uses = generate('iCancel . iCancel . C').projection.document.nodes.filter(n => n.kind === 'action');
  expect(new Set(uses.map(n => n.occurrence.usageId)).size).toBe(2);
  const repeated = generate('([interrupt[iCancel: iRecover . C]]: iWork . iWork . C)').doc;
  expect(repeated.nodes.filter(n => n.interaction === 'iWork')).toHaveLength(2);
  expect(repeated.nodes.find(n => n.id === repeated.edges.find(e => e.kind === 'interrupt').from).type).toBe('accept');
  const d = example(25);
  const region = d.regions.find(r => r.kind === 'interruptible');
  const exits = d.edges.filter(e => region.members.includes(e.from) && !region.members.includes(e.to));
  expect(exits.map(e => e.kind).sort()).toEqual(['control', 'interrupt']);
  for (const n of d.nodes.filter(n => region.members.includes(n.id))) model.moveNode(d, n.id, n.x + 24, n.y + 12);
  for (const e of exits) model.resetEdge(d, e);
  expect(svg(reopen(d)).match(/data-kind="interrupt"/g)).toHaveLength(1);
  for (const e of exits) e.kind = e.kind === 'interrupt' ? 'control' : 'interrupt';
  expect(reopen(d).edges.filter(e => e.kind === 'interrupt').map(e => e.id)).toEqual([exits.find(e => e.kind === 'interrupt').id]);
});

it('B: keeps a typed handler pin, two distinct catches and an ordinary accept in layout files', () => {
  const nested = generate('([interrupt[iCancel: iRecover . C]]: ([accept[iEvent: iHandle . C]]: ([catch["PaymentError": iRefund . C]]: iCheck . iPay . C)))').doc;
  const restored = reopen(nested);
  expect(restored.regions.map(r => r.kind)).toEqual(expect.arrayContaining(['structured', 'interruptible']));
  expect(restored.edges.filter(e => e.kind === 'interrupt')).toHaveLength(1);
  const ordinary = restored.nodes.find(n => n.interaction === 'iEvent');
  expect(restored.edges.find(e => e.from === ordinary.id).kind).toBe('control');
  expect(restored.edges.find(e => e.kind === 'exception').name).toBe('PaymentError');
  expect(svg(restored)).toContain('data-region-kind="interruptible"');
  const d = reopen(example(26));
  const edge = d.edges.find(e => e.kind === 'exception');
  expect(edge.name).toBe('PaymentError');
  expect(d.nodes.find(n => n.id === edge.to).pins).toContainEqual(expect.objectContaining({ id: edge.targetPin, role: 'exception' }));
  expect(svg(reopen(example(27))).match(/data-kind="exception"/g)).toHaveLength(2);
  const events = reopen(example(23));
  expect(events.nodes.map(n => n.type)).toEqual(expect.arrayContaining(['accept', 'send', 'acceptTime', 'call']));
  expect(events.edges.every(e => e.kind !== 'interrupt')).toBe(true);
});

it('C: edits guard and joinSpec and preserves terminating and continuing paths', () => {
  const d = generate('(i1 . C) alt (i2 . 0) alt (i3 . C)', {
    interactions: { i1: { guard: 'yes' }, i2: { guard: 'no' }, i3: { guard: 'else' } },
  }).doc;
  const decision = d.nodes.find(n => n.type === 'decision');
  const choices = d.edges.filter(e => e.from === decision.id);
  expect(choices.filter(e => e.label)).toHaveLength(3);
  choices[0].label = '[amended]';
  expect(svg(reopen(d))).toContain('amended');
  const merge = d.nodes.find(n => n.type === 'merge');
  expect(d.edges.filter(e => e.to === merge.id)).toHaveLength(2);
  const join = example(9);
  const joinId = join.nodes.find(n => n.type === 'join').id;
  const incoming = join.edges.filter(e => e.to === joinId);
  incoming.forEach((e, i) => { e.name = 'input' + i; });
  model.updateNode(join, join.nodes.find(n => n.type === 'join').id, { joinSpec: 'allReady' });
  expect(svg(reopen(join))).toContain('allReady');
  expect(reopen(join).edges.filter(e => e.to === joinId).map(e => [e.id, e.name])).toEqual(incoming.map(e => [e.id, e.name]));
  const finals = reopen(example(11));
  for (const type of ['flowFinal', 'activityFinal']) {
    const nodes = finals.nodes.filter(n => n.type === type);
    expect(nodes.length).toBeGreaterThan(0);
    expect(finals.edges.some(e => nodes.some(n => n.id === e.from))).toBe(false);
  }
});

it('D: connects two outputs to one buffer and preserves the renamed pin and flow property in the layout', () => {
  const d = example(21);
  const buffer = d.nodes.find(n => n.type === 'centralBuffer');
  const producers = d.nodes.filter(n => n.type === 'action').slice(0, 2);
  const edges = producers.map((n, i) => {
    model.setPins(d, n.id, [{ id: 'output' + i, name: 'out', dir: 'out', type: 'Order' }]);
    return model.addEdge(d, n.id, buffer.id, { kind: 'object', sourcePin: n.pins[0].id });
  });
  model.setPins(d, producers[1].id, [{ ...producers[1].pins[0], name: 'renamed' }]);
  edges[1].constraint = '{batch}';
  const copy = reopen(d);
  expect(copy.nodes.filter(n => n.type === 'centralBuffer')).toHaveLength(1);
  for (const edge of edges) expect(copy.edges.find(e => e.id === edge.id)).toMatchObject({ sourcePin: edge.sourcePin, to: buffer.id });
  expect(svg(copy)).toContain('renamed');
  expect(svg(copy)).toContain('batch');
});

it('E: reorders flattened lanes while retaining the original exclusion in source text', () => {
  const d = example(18);
  expect(d.meta.source.processAlgebra).toContain('notinlane');
  const before = d.nodes.map(n => [n.id, n.lane]);
  const lanes = model.sortedLanes(d).map(l => l.id);
  expect(model.moveLane(d, lanes[0], 1)).toBe(true);
  const copy = reopen(d);
  expect(model.sortedLanes(copy)[1].id).toBe(lanes[0]);
  expect(copy.nodes.map(n => [n.id, n.lane])).toEqual(before);
  expect(copy.meta.source.processAlgebra).toContain('notinlane');
});
