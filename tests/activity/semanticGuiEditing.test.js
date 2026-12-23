import { describe, expect, it, vi } from 'vitest';
import { editActivityProperty } from '../../src/activity/semanticGuiEditing';
import { applyActivityTransaction } from '../../src/activity/semanticEditing';
import { drawSemanticActivity, generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const prepare = input => model.prepare(input).doc;
const svgOf = doc => uml.exportSVG(model.toDrawing(doc), 'Semantic properties');
const drawingEditor = { updateNodeOnly: model.updateNodeOnly, prepare };
const repeated = 'iCancel . iCancel . iCheck . C';
const linear = 'iStart . iWork . C';
const flows = {
  interactions: {
    iStart: { outputs: ['other', 'ticket : Ticket'] },
    iWork: { inputs: ['ticket : Ticket', 'other'] },
  },
  objectFlows: [{ from: 'iStart', fromPin: 'ticket', to: 'iWork', toPin: 'ticket' }],
};
function generate(source = linear, context = {}, layout = 'structured', previous) {
  const { input, projection } = generateActivityProjection({ name: 'Semantic properties', source, context }, layout, uml, { previous });
  return { doc: prepare(input), projection };
}
const edit = (state, command, editor = drawingEditor) => editActivityProperty(state.projection, state.doc, command, uml, editor);
const action = (state, name) => state.doc.nodes.find(node => node.interaction === name);
const controlTo = (state, interaction) => state.doc.edges.find(edge => edge.kind === 'control' && edge.to === action(state, interaction).id);
function fresh(state, layout = 'smart') {
  const { document, source } = state.projection;
  return prepare(drawSemanticActivity(document, source, state.doc.meta.source.context, layout, uml));
}

describe('Production Activity Inspector adapter', () => {
  it('maps an occurrence label edit by usage ID and keeps both identities on fresh projection', () => {
    const original = generate(repeated);
    const uses = original.doc.nodes.filter(node => node.interaction === 'iCancel');
    const updated = edit(original, { type: 'occurrence-label', nodeId: uses[1].id, value: 'Second cancel' });
    expect(updated.projection.document.interactions).toEqual(original.projection.document.interactions);
    const [first, second] = updated.projection.document.nodes.filter(node => node.occurrence?.interactionId === 'iCancel');
    expect(first.occurrence).toMatchObject({ usageId: uses[0].usageId });
    expect(first.occurrence.local).toBeUndefined();
    expect(second.occurrence).toMatchObject({ usageId: uses[1].usageId, local: { label: 'Second cancel' } });
    expect(fresh(updated).nodes.filter(node => node.interaction === 'iCancel').map(({ id, usageId, label }) => [id, usageId, label]))
      .toEqual([[uses[0].id, uses[0].usageId, 'iCancel'], [uses[1].id, uses[1].usageId, 'Second cancel']]);
    expect(svgOf(fresh(updated))).toContain('Second cancel');
    expect(original.doc.nodes.find(node => node.id === uses[1].id).label).toBe('iCancel');
  });

  it('propagates a shared rename and clears a local override independently', () => {
    const initial = generate(repeated);
    const [first, second] = initial.doc.nodes.filter(node => node.interaction === 'iCancel');
    const local = edit(initial, { type: 'occurrence-label', nodeId: second.id, value: 'Second cancel' });
    const renamed = edit(local, { type: 'shared-name', nodeId: second.id, value: 'Cancel order' });
    expect(renamed.projection.document.interactions.find(definition => definition.id === 'iCancel').name).toBe('Cancel order');
    expect(renamed.doc.nodes.filter(node => node.interaction === 'iCancel').map(node => node.label)).toEqual(['Cancel order', 'Second cancel']);
    const cleared = edit(renamed, { type: 'occurrence-label', nodeId: second.id });
    expect(fresh(cleared, 'structured').nodes.filter(node => node.interaction === 'iCancel').map(({ id, usageId, label }) => [id, usageId, label]))
      .toEqual([[first.id, first.usageId, 'Cancel order'], [second.id, second.usageId, 'Cancel order']]);
    expect(cleared.projection.document.nodes.find(node => node.id === second.id).occurrence.local).toBeUndefined();
    expect(edit(cleared, { type: 'shared-name', nodeId: first.id, value: 'Cancel order' })).toBeNull();
  });

  it('creates, updates and clears a guard while retaining control endpoints, edge name and constraint', () => {
    const initial = generate();
    const edge = controlTo(initial, 'iWork');
    Object.assign(edge, { name: '[pending]', constraint: '{limit}' });
    const assign = (state, value) => edit(state, { type: 'guard', edgeId: edge.id, value });
    const created = assign(initial, '[pending]');
    const { conditionId } = controlTo(created, 'iWork');
    expect(conditionId).toBeTruthy();
    expect(controlTo(created, 'iWork')).toMatchObject({ ...edge, label: '[pending]', conditionId });
    const updated = assign(created, '[[stock[3] > 0]]');
    expect(controlTo(updated, 'iWork')).toMatchObject({
      id: edge.id, from: edge.from, to: edge.to, name: '[pending]', constraint: '{limit}', label: '[stock[3] > 0]', conditionId,
    });
    expect(updated.projection.document.conditions).toEqual([{ id: conditionId, expression: 'stock[3] > 0' }]);
    expect(svgOf(fresh(updated))).toContain('[stock[3] &gt; 0]');
    expect(edit(updated, { type: 'guard', edgeId: edge.id, value: '[stock[3] > 0]' })).toBeNull();
    const cleared = assign(updated, '');
    expect(controlTo(cleared, 'iWork')).toMatchObject(edge);
    expect(controlTo(cleared, 'iWork').conditionId).toBeUndefined();
    expect(controlTo(cleared, 'iWork').label).toBeUndefined();
    expect(svgOf(fresh(cleared))).not.toContain('stock');
  });

  it('edits one of two edges using a shared condition and clears only the selected reference', () => {
    const initial = generate();
    const firstId = controlTo(initial, 'iStart').id;
    const secondId = controlTo(initial, 'iWork').id;
    const result = applyActivityTransaction(initial.projection.document, [
      { type: 'create-condition', condition: { id: 'shared-condition', expression: 'pending' } },
      ...[firstId, secondId].map(edgeId => ({ type: 'set-edge-guard', edgeId, conditionId: 'shared-condition' })),
    ], { mode: 'complete' });
    expect(result.ok).toBe(true);
    const projection = { ...initial.projection, document: result.document };
    const shared = { projection, doc: fresh({ ...initial, projection }) };
    const changed = edit(shared, { type: 'guard', edgeId: secondId, value: 'ready' });
    expect(controlTo(changed, 'iStart')).toMatchObject({ label: '[pending]', conditionId: 'shared-condition' });
    expect(controlTo(changed, 'iWork')).toMatchObject({ label: '[ready]', id: secondId });
    expect(controlTo(changed, 'iWork').conditionId).not.toBe('shared-condition');
    const cleared = edit(shared, { type: 'guard', edgeId: secondId, value: '' });
    expect(controlTo(cleared, 'iStart').conditionId).toBe('shared-condition');
    expect(controlTo(cleared, 'iWork').conditionId).toBeUndefined();
    expect(cleared.projection.document.conditions).toEqual([{ id: 'shared-condition', expression: 'pending' }]);
  });

  it.each(['smart', 'structured'])('imports explicit direct pin bindings and keeps attachments through property edits (%s)', layout => {
    const initial = generate(linear, flows, layout);
    expect(initial.projection.path).toBe('semantic');
    const output = action(initial, 'iStart');
    const input = action(initial, 'iWork');
    const flow = initial.doc.edges.find(edge => edge.kind === 'object');
    const outputPin = output.pins[1];
    const inputPin = input.pins[0];
    expect(flow).toMatchObject({ from: output.id, sourcePin: outputPin.id, to: input.id, targetPin: inputPin.id });
    Object.assign(outputPin, { side: 'right', offset: 0.3, role: 'value' });
    const renamed = edit(initial, { type: 'pin-name', nodeId: output.id, pinId: outputPin.id, value: 'issued' });
    const renamedBoth = edit(renamed, { type: 'pin-name', nodeId: input.id, pinId: inputPin.id, value: 'received' });
    const updated = edit(renamedBoth, { type: 'pin-type', nodeId: input.id, pinId: inputPin.id, value: 'Receipt' });
    expect(action(updated, 'iStart').pins).toEqual([output.pins[0], { ...outputPin, name: 'issued' }]);
    expect(action(updated, 'iWork').pins).toEqual([{ ...inputPin, name: 'received', type: 'Receipt' }, input.pins[1]]);
    const binding = { id: flow.id, from: output.id, to: input.id, sourcePin: outputPin.id, targetPin: inputPin.id };
    expect(updated.doc.edges.find(edge => edge.kind === 'object')).toMatchObject(binding);
    const projected = fresh(updated, layout);
    const renderedEdge = projected.edges.find(edge => edge.kind === 'object');
    expect(renderedEdge).toMatchObject(binding);
    const points = model.edgePoints(projected, renderedEdge);
    const first = model.nodeById(projected, output.id);
    const last = model.nodeById(projected, input.id);
    const drawing = model.toDrawing(projected);
    expect(drawing.edges.find(edge => edge.id === flow.id)).toMatchObject({
      source: output.id, target: input.id, points: points.map(({ x, y }) => [x, y]),
    });
    const rendered = svgOf(projected);
    expect(rendered).toContain('issued');
    expect(rendered).toContain('received');
    expect(rendered).toContain('Receipt');
    expect(points[0]).toEqual(loadActivityLib('layout-engine.js').portPoint(first, uml.pinPort(first, outputPin.id)));
    expect(points.at(-1)).toEqual(loadActivityLib('layout-engine.js').portPoint(last, uml.pinPort(last, inputPin.id)));
    const replayed = generate(linear, flows, layout, updated.projection);
    expect(replayed.projection.document).toEqual(updated.projection.document);
    expect(replayed.doc.edges.find(edge => edge.kind === 'object')).toMatchObject(binding);
  });

  it.each([
    ['ambiguous occurrence', 'iStart . iStart . iWork . C', flows, 'UNRESOLVED_IDENTITY'],
    ['missing named pin', linear, { ...flows, objectFlows: [{ ...flows.objectFlows[0], fromPin: 'absent' }] }, 'INVALID_PIN_ENDPOINT'],
    ['ambiguous pin', linear, { ...flows, interactions: { ...flows.interactions, iStart: { outputs: ['ticket', 'ticket'] } } }, 'UNRESOLVED_IDENTITY'],
  ])('reports a direct-binding diagnostic for %s without fallback', (_case, source, context, code) => {
    const legacy = vi.fn();
    expect(() => generateActivityProjection({ name: 'Invalid binding', source, context }, 'smart',
      { ...uml, fromProcessAlgebra: legacy })).toThrow(expect.objectContaining({ code }));
    expect(legacy).not.toHaveBeenCalled();
  });

  it('rejects an invalid transaction or broken editor candidate without changing either current state', () => {
    const original = generate();
    const oldModel = original.projection.document;
    const oldEditor = original.doc;
    const before = structuredClone(original);
    const edgeId = controlTo(original, 'iWork').id;
    expect(() => edit(original, { type: 'guard', edgeId, value: '[]' })).toThrow(/Guard/);
    const badEditor = { ...drawingEditor, prepare: candidate => ({ ...candidate, edges: [] }) };
    expect(() => edit(original, { type: 'guard', edgeId, value: 'valid' }, badEditor)).toThrow(/does not match/);
    expect(edit(original, { type: 'guard', edgeId, value: '' })).toBeNull();
    expect(original).toEqual(before);
    expect(original.doc).toBe(oldEditor);
    expect(original.projection.document).toBe(oldModel);
    const withPins = generate(linear, flows);
    const withPinsBefore = structuredClone(withPins);
    const input = action(withPins, 'iWork');
    const prepareNever = vi.fn();
    expect(() => edit(withPins, { type: 'pin-name', nodeId: input.id, pinId: input.pins[0].id, value: '' },
      { ...drawingEditor, prepare: prepareNever })).toThrow(expect.objectContaining({ code: 'INVALID_PIN' }));
    expect(prepareNever).not.toHaveBeenCalled();
    expect(withPins).toEqual(withPinsBefore);
  });

  it('protects stale and legacy states while retaining geometry-only compatibility', () => {
    const original = generate();
    const edgeId = controlTo(original, 'iWork').id;
    const changed = structuredClone(original.doc);
    const node = model.nodeById(changed, action(original, 'iWork').id);
    model.moveNode(changed, node.id, node.x + 30, node.y);
    expect(() => verifyActivityPreview(changed, original.projection)).not.toThrow();
    const current = { ...original, doc: changed };
    expect(edit(current, { type: 'guard', edgeId, value: 'pending' }).doc.nodes.find(item => item.id === node.id).x).toBe(node.x);
    expect(() => edit({ ...current, projection: { ...current.projection, stale: true } },
      { type: 'guard', edgeId, value: 'pending' })).toThrow(expect.objectContaining({ code: 'STALE_ACTIVITY' }));
    const legacy = generate('(iStart . C) alt (iWork . C)');
    expect(legacy.projection.path).toBe('legacy');
    expect(() => edit(legacy, { type: 'occurrence-label', nodeId: action(legacy, 'iWork').id, value: 'Legacy' }))
      .toThrow(expect.objectContaining({ code: 'STALE_ACTIVITY' }));
  });
});
