import { afterAll, describe, expect, it, vi } from 'vitest';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { applyActivityTransaction } from '../../src/activity/semanticEditing';
import { checkProcessDocument } from '../../src/conversion/processDocument';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const activityModel = loadActivityLib('model.js');
const project = (source, context = {}) => ({ name: 'Activity integration', source, context });
const build = (source, context, layout = 'smart', options) =>
  generateActivityProjection(project(source, context), layout, uml, options);
const prepare = input => activityModel.prepare(input).doc;
const svgOf = doc => uml.exportSVG(activityModel.toDrawing(doc), 'Activity integration');

function chain(doc) {
  const byId = new Map(doc.nodes.map(node => [node.id, node]));
  const traversal = [];
  let node = doc.nodes.find(node => node.type === 'initial');
  while (node) {
    expect(traversal).not.toContain(node);
    traversal.push(node);
    node = byId.get(doc.edges.find(edge => edge.from === node.id && edge.kind === 'control')?.to);
  }
  expect(traversal).toHaveLength(doc.nodes.length);
  return traversal;
}

describe('Activity production semantic adapter', () => {
  it('previews three revised guarded branches through the Activity Inspector path', () => {
    const source = 'i1 alt[g1,g2] i2 alt[g3] i3';
    const context = {
      participants: [{ id: 'Client' }, { id: 'Worker' }],
      interactions: {
        i1: { label: 'i1', from: 'Client', to: 'Worker' },
        i2: { label: 'i2', from: 'Client', to: 'Worker' },
        i3: { label: 'i3', from: 'Worker', to: 'Client' },
      },
    };
    const checked = checkProcessDocument(source, 'AD', { interactions: context.interactions });
    expect(checked.compatible).toBe(true);
    const { input } = build(source, context, 'smart', { checked });
    const doc = prepare(input);
    const decision = doc.nodes.find(node => node.type === 'decision');
    const edges = doc.edges.filter(edge => edge.from === decision?.id);
    expect(edges.map(edge => [edge.label, doc.nodes.find(node => node.id === edge.to)?.label]))
      .toEqual([['[g1]', 'i1'], ['[g2]', 'i2'], ['[g3]', 'i3']]);
    expect(doc.meta.source.context.participants).toEqual(context.participants);
  });

  it('A: uses the accepted AST from the Inspector and produces exactly the linear editor graph', () => {
    const source = 'iStart . iWork . iFinish . C';
    const checked = checkProcessDocument(source, 'AD');
    expect(checked.compatible).toBe(true);
    const legacy = vi.fn(() => { throw new Error('Unexpected compatibility projection'); });
    const engine = { ...uml, fromProcessAlgebra: legacy };
    const generated = generateActivityProjection(project(source), 'smart', engine, { checked });
    expect(legacy).not.toHaveBeenCalled();
    expect(generated.projection.path).toBe('semantic');
    const doc = prepare(generated.input);
    expect(chain(doc).map(node => [node.type, node.label])).toEqual([
      ['initial', ''], ['action', 'iStart'], ['action', 'iWork'], ['action', 'iFinish'], ['connector', 'C'],
    ]);
    expect(doc.edges).toHaveLength(4);
    expect(doc.nodes.map(node => node.id)).toEqual(generated.projection.document.nodes.map(node => node.id));
    expect(doc.edges.map(edge => edge.id)).toEqual(generated.projection.document.edges.map(edge => edge.id));
    verifyActivityPreview(generated.input, generated.projection);
    const mismatched = { ...generated.input, edges: generated.input.edges.slice(1) };
    expect(() => verifyActivityPreview(mismatched, generated.projection)).toThrow(/does not match/);
  });

  it('B: projects the repeated interaction through the bridge with two persistent usages', () => {
    const source = 'iCancel . iCancel . iCheck . C';
    const { input, projection } = build(source, {}, 'structured');
    const doc = prepare(input);
    const uses = chain(doc).filter(node => node.interaction === 'iCancel');
    expect(uses).toHaveLength(2);
    expect(new Set(uses.map(node => node.id)).size).toBe(2);
    expect(new Set(uses.map(node => node.usageId)).size).toBe(2);
    expect(projection.document.interactions.filter(definition => definition.id === 'iCancel')).toHaveLength(1);
    expect(uses.map(node => node.usageId)).toEqual(projection.bindings.slice(0, 2).map(binding => binding.usageId));
    expect(uses.every(node => Number.isFinite(node.x) && Number.isFinite(node.y))).toBe(true);
  });

  it('C: keeps native labels and pins via semantic transactions, and reuses model IDs for identical source', () => {
    const source = 'iStart . iWork . C';
    const context = { interactions: {
      iStart: { label: 'Begin', outputs: ['ticket : Ticket'] },
      iWork: { label: 'Handle', guard: 'pending', inputs: [{ name: 'ticket', type: 'Ticket' }] },
    } };
    const { input, projection } = build(source, context);
    expect(projection.path).toBe('semantic');
    const [producer, consumer] = chain(prepare(input)).filter(node => node.type === 'action');
    expect([producer.label, consumer.label]).toEqual(['Begin', 'Handle']);
    expect(producer.pins[0]).toMatchObject({ name: 'ticket', dir: 'out', type: 'Ticket' });
    expect(consumer.pins[0]).toMatchObject({ name: 'ticket', dir: 'in', type: 'Ticket' });
    const edge = projection.document.edges.find(edge => edge.source.nodeId === producer.id);
    const conditionId = edge.conditionId;
    expect(projection.document.conditions).toEqual([{ id: conditionId, expression: 'pending' }]);
    const changed = applyActivityTransaction(projection.document, [
      { type: 'update-condition', conditionId, expression: 'ready' },
    ]);
    expect(changed.ok).toBe(true);
    const replay = build(source, context, 'structured', { previous: { ...projection, document: changed.document } });
    expect(replay.projection.document.processId).toBe(projection.document.processId);
    const replayed = prepare(replay.input);
    expect(replayed.nodes.find(node => node.id === producer.id).pins[0].id).toBe(producer.pins[0].id);
    expect(replayed.edges.find(flow => flow.id === edge.id)).toMatchObject({ label: '[ready]', conditionId });
    expect(svgOf(replayed)).toContain('[ready]');
    verifyActivityPreview(replay.input, replay.projection);
    const wrongGuard = {
      ...replay.input, edges: replay.input.edges.map(flow => flow.id === edge.id ? { ...flow, label: '[stale]' } : flow),
    };
    expect(() => verifyActivityPreview(wrongGuard, replay.projection)).toThrow(/does not match/);
    const wrongPin = {
      ...replay.input, nodes: replay.input.nodes.map(node => node.id === producer.id ? { ...node, pins: [] } : node),
    };
    expect(() => verifyActivityPreview(wrongPin, replay.projection)).toThrow(/does not match/);
  });

  it('C: preserves contextual guards, notes and pin-to-pin flows on the compatibility route', () => {
    const source = '((iStart . C) alt (iWork . C)) >> iFinish . C';
    const context = { interactions: {
      iStart: { label: 'Begin', guard: 'available', outputs: ['ticket : Ticket'] },
      iWork: { label: 'Handle', guard: 'else', inputs: ['ticket : Ticket'] },
      iFinish: 'Finish',
    }, objectFlows: [{ from: 'iStart', to: 'iWork' }], notes: [{ text: 'Keep this note', attachTo: 'iWork' }] };
    const { input, projection } = build(source, context);
    expect(projection).toMatchObject({ path: 'legacy', reason: expect.stringContaining('objectFlows') });
    const doc = prepare(input);
    expect(doc.meta.source.context).toEqual(context);
    expect(doc.nodes.some(node => node.label === 'Begin' && node.pins?.length === 1)).toBe(true);
    expect(doc.edges.some(edge => edge.label === '[available]')).toBe(true);
    expect(doc.edges.some(edge => edge.kind === 'object' && edge.sourcePin && edge.targetPin)).toBe(true);
    expect(svgOf(doc)).toContain('Keep this note');
  });

  it('F: rejects an invalid or ambiguous binding rather than masking it with fallback', () => {
    const source = 'iProduce . iProduce . iConsume . C';
    const context = { interactions: {
      iProduce: { outputs: ['result : Status'] },
      iConsume: { inputs: ['result : Status'] },
    } };
    expect(() => build(source, { ...context, objectFlows: [{ from: 'iProduce', to: 'iConsume' }] }))
      .toThrow(/first occurrence is used/);
    expect(() => build(source, { ...context, objectFlows: [{ from: 'iMissing', to: 'iConsume' }] }))
      .toThrow(/iMissing/);
    expect(() => build('iProduce . C', { interactions: { iProduce: { outputs: ['result', 'result'] } } }))
      .toThrow(/repeats out pin/);
    expect(() => build('iProduce . C', {
      interactions: { iProduce: { outputs: ['result', 'result'] } },
      notes: [{ text: 'Compatibility path would be selected.' }],
    })).toThrow(/repeats out pin/);
    expect(() => build('iProduce . C', { interactions: { iProduce: { outputs: false } } }))
      .toThrow(/outputs must be a list/);
    expect(() => build('iProduce . C', { interactions: { iProduce: { expansionMode: 'stream' } } }))
      .toThrow(/cannot represent.*expansionMode/);
  });

  it('F: unsupported expansion reports a failure and an explicit reconciliation conflict never falls back', () => {
    expect(() => build('([expansion[parallel,"orders"]]: iWork . C)')).toThrow(/expansion/);
    const source = 'iStart . iWork . 0';
    const { projection } = build(source, {});
    const initial = projection.document.nodes.find(node => node.kind === 'initial');
    const final = projection.document.nodes.find(node => node.kind === 'flowFinal');
    const edited = applyActivityTransaction(projection.document, [{
      type: 'create-edge', edge: {
        id: 'conflict', kind: 'control', source: { nodeId: initial.id }, target: { nodeId: final.id },
      },
    }]);
    expect(edited.ok).toBe(true);
    const legacy = vi.fn();
    const engine = { ...uml, fromProcessAlgebra: legacy };
    expect(() => generateActivityProjection(project(source), 'smart', engine, {
      previous: { ...projection, document: edited.document },
    })).toThrow(/Locally added or reconnected control edge "conflict"/);
    expect(legacy).not.toHaveBeenCalled();
  });
});

describe.each(['smart', 'structured'])('Review: guard binding (%s)', layout => {
  it.each([
    ['guard only', false, false],
    ['guard + note', true, false],
    ['guard + object flow', false, true],
    ['guard + note + object flow', true, true],
  ])('%s keeps one condition on the incoming control edge', (_case, withNote, withFlow) => {
    const source = 'iStart . iWork . C';
    const context = { interactions: { iWork: { guard: 'pending' } } };
    if (withNote) context.notes = [{ text: 'Check status', attachTo: 'iWork' }];
    if (withFlow) {
      context.interactions.iStart = { outputs: ['ticket : Ticket'] };
      context.interactions.iWork.inputs = ['ticket : Ticket'];
      context.objectFlows = [{ from: 'iStart', to: 'iWork' }];
    }
    const { input, projection } = build(source, context, layout);
    expect(projection.path).toBe(withNote || withFlow ? 'legacy' : 'semantic');
    const doc = prepare(input);
    const [initial, start, work, continuation] = chain(doc);
    expect([initial.type, start.label, work.label, continuation.label]).toEqual(['initial', 'iStart', 'iWork', 'C']);
    const guarded = doc.edges.filter(edge => edge.label);
    expect(guarded).toHaveLength(1);
    expect(guarded[0]).toMatchObject({ from: start.id, to: work.id, kind: 'control', label: '[pending]' });
    const objectFlows = doc.edges.filter(edge => edge.kind === 'object');
    expect(objectFlows).toHaveLength(Number(withFlow));
    if (withFlow) expect(objectFlows[0]).toMatchObject({
      from: start.id, to: work.id, sourcePin: start.pins[0].id, targetPin: work.pins[0].id,
    });
    expect(doc.notes).toHaveLength(Number(withNote));
    if (withNote) expect(doc.notes[0]).toMatchObject({ text: 'Check status', attachTo: work.id });
    const svg = svgOf(doc);
    expect(notation(svg).filter(label => label === '[pending]')).toHaveLength(1);
    expect(svg.includes('Check status')).toBe(withNote);
    expect(svg).toContain(`data-edge="${guarded[0].id}" data-kind="control" data-source="${start.id}" data-target="${work.id}"`);
  });

  it.each([
    ['contextual alt and else', '(iPass . C) alt (iOther . C)',
      { iPass: { guard: 'approved' }, iOther: { guard: 'else' } },
      { '[approved]': 'iPass', '[else]': 'iOther' }],
    ['explicit alt guards', '(iPass . C) alt [approved, else] (iOther . C)',
      { iPass: { guard: 'fallback' } }, { '[approved]': 'iPass', '[else]': 'iOther' }],
    ['explicit loop and exit guards', '(loop[retry]: iPass . C) >> iOther . C',
      { iPass: { guard: 'fallback' } }, { '[retry]': 'iPass', '[else]': 'iOther' }],
  ])('keeps %s without duplicate or overwritten labels', (_case, source, interactions, labels) => {
    const { input, projection } = build(source, { interactions }, layout);
    expect(projection.path).toBe('branches');
    const doc = prepare(input);
    const edges = doc.edges.filter(edge => edge.label);
    const targets = new Map(doc.nodes.map(node => [node.id, node.label]));
    expect(edges.map(edge => [edge.label, targets.get(edge.to)]).sort()).toEqual(Object.entries(labels).sort());
    expect(edges.every(edge => edge.kind === 'control' &&
      doc.nodes.find(node => node.id === edge.from).type === 'decision')).toBe(true);
    expect(notation(svgOf(doc)).filter(label => /^\[.*\]$/.test(label))).toEqual(Object.keys(labels).sort());
  });

  it('preserves the exception label independently of a contextual control guard', () => {
    const { input } = build('([catch["PaymentError": iRefund . C]]: iWork . C)', {
      interactions: { iWork: { guard: 'pending' } },
    }, layout);
    const doc = prepare(input);
    const work = doc.nodes.find(node => node.interaction === 'iWork');
    const refund = doc.nodes.find(node => node.interaction === 'iRefund');
    expect(doc.edges.filter(edge => edge.label)).toEqual([expect.objectContaining({
      kind: 'control', from: doc.nodes.find(node => node.type === 'initial').id, to: work.id, label: '[pending]',
    })]);
    expect(doc.edges.find(edge => edge.kind === 'exception')).toMatchObject({
      from: work.id, to: refund.id, name: 'PaymentError',
    });
    expect(notation(svgOf(doc))).toEqual(expect.arrayContaining(['[pending]', 'PaymentError']));
  });

  it('diagnoses a guard whose incoming edge carries an object', () => {
    expect(() => build('iStart . oTicket . iWork . C', { interactions: {
      oTicket: { kind: 'object' }, iWork: { guard: 'pending' },
    } }, layout)).toThrow(expect.objectContaining({ code: 'INVALID_CONDITION_REFERENCE' }));
  });
});

describe('Review: context identity', () => {
  const source = 'iStart . iWork . C';
  const start = { label: 'Start' };
  const work = { label: 'Work', guard: 'pending', inputs: [{ name: 'ticket', type: 'Ticket' }, 'receipt'] };
  const context = { interactions: { iStart: start, iWork: work }, notes: [] };
  const reordered = { notes: [], interactions: { iWork: work, iStart: start } };
  const nested = { interactions: { iStart: start, iWork: {
    inputs: [{ type: 'Ticket', name: 'ticket' }, 'receipt'], guard: 'pending', label: 'Work',
  } }, notes: [] };

  it.each([['top-level keys', reordered], ['nested keys', nested]])('keeps all semantic identities after reordering %s', (_case, nextContext) => {
    const originalOrder = JSON.stringify(nextContext);
    const first = build(source, context);
    const next = build(source, nextContext, 'structured', { previous: first.projection });
    expect(next.projection.document).toEqual(first.projection.document);
    expect(next.projection.bindings).toBe(first.projection.bindings);
    expect(JSON.stringify(nextContext)).toBe(originalOrder);
    expect(next.input.meta.source.context).toBe(nextContext);
  });

  it.each([
    ['property value', { ...work, guard: 'ready' }],
    ['array order', { ...work, inputs: [...work.inputs].reverse() }],
  ])('distinguishes a changed %s', (_case, changed) => {
    const first = build(source, context);
    const next = build(source, { ...context, interactions: { iStart: start, iWork: changed } }, 'smart', { previous: first.projection });
    expect(next.projection.document.processId).not.toBe(first.projection.document.processId);
    expect(() => verifyActivityPreview(next.input, first.projection)).toThrow(/does not match/);
  });

  it('still rejects a stale document after context keys are reordered', () => {
    const first = build(source, context);
    const previous = { ...first.projection, stale: true };
    expect(() => build(source, reordered, 'smart', { previous })).toThrow(
      expect.objectContaining({ code: 'STALE_ACTIVITY' }),
    );
  });

  it('verifies previews with reordered context keys and rejects a changed context on the same graph', () => {
    const { input, projection } = build(source, context);
    const inputWithContext = context => ({ ...input, meta: { ...input.meta, source: { processAlgebra: source, context } } });
    expect(() => verifyActivityPreview(inputWithContext(nested), projection)).not.toThrow();
    expect(() => verifyActivityPreview(inputWithContext({ ...nested, notes: [{ text: 'Changed' }] }), projection))
      .toThrow(/does not match/);
    expect(() => verifyActivityPreview(inputWithContext(nested), { ...projection, stale: true })).toThrow(/does not match/);
  });
});

describe('Review: structured occurrence diagnostics', () => {
  const interactions = { iProduce: { outputs: ['ticket'] }, iConsume: { inputs: ['ticket'] } };
  const repeatedProducer = 'iProduce . iProduce . iConsume . C';
  it.each([
    ['object flow source', repeatedProducer, { objectFlows: [{ from: 'iProduce', to: 'iConsume' }] }, 'objectFlows[0].from', 'iProduce'],
    ['object flow target', 'iProduce . iConsume . iConsume . C', { objectFlows: [{ from: 'iProduce', to: 'iConsume' }] }, 'objectFlows[0].to', 'iConsume'],
    ['note attachment', repeatedProducer, { notes: [{ text: 'Ambiguous', attachTo: 'iProduce' }] }, 'notes[0].attachTo', 'iProduce'],
  ])('rejects an ambiguous %s independently of the warning language', (_case, source, metadata, path, interaction) => {
    const context = { interactions, ...metadata };
    const original = uml.fromProcessAlgebra(source, context, 'structured');
    expect(original.meta.importWarnings).toEqual([expect.stringContaining('its first occurrence is used')]);
    const fromProcessAlgebra = (...args) => {
      const input = uml.fromProcessAlgebra(...args);
      input.meta.importWarnings = ['互動出現多次。'];
      return input;
    };
    expect(() => generateActivityProjection(project(source, context), 'structured', { ...uml, fromProcessAlgebra })).toThrow(
      expect.objectContaining({ code: 'UNRESOLVED_IDENTITY', path: `$.context.${path}` }),
    );
    expect(original.importDiagnostics).toEqual([expect.objectContaining({
      code: 'AMBIGUOUS_INTERACTION_OCCURRENCE', path: `$.context.${path}`, interaction,
    })]);
  });

  it('allows repeated interactions when notes and object flows identify the individual node', () => {
    const base = uml.fromProcessAlgebra(repeatedProducer, { interactions }, 'smart');
    const producers = base.nodes.filter(node => node.interaction === 'iProduce');
    const chosen = producers[1].id;
    const { input, projection } = build(repeatedProducer, {
      interactions, objectFlows: [{ from: chosen, to: 'iConsume' }], notes: [{ text: 'Second usage', attachTo: chosen }],
    });
    expect(projection.path).toBe('legacy');
    expect(input.importDiagnostics).toBeUndefined();
    const doc = prepare(input);
    expect(doc.nodes.filter(node => node.interaction === 'iProduce').map(node => node.id)).toEqual(producers.map(node => node.id));
    expect(doc.edges.find(edge => edge.kind === 'object')).toMatchObject({
      from: chosen, sourcePin: producers[1].pins[0].id,
    });
    expect(doc.notes[0]).toMatchObject({ attachTo: chosen });
  });
});

/** Compare behavior and required notation separately from coordinates and runtime IDs. */
function comparable(doc) {
  const nodes = new Map(doc.nodes.map((node, index) => [node.id, index]));
  const endpoint = id => nodes.get(id) ?? id;
  const pins = new Map(doc.nodes.flatMap(node => (node.pins ?? []).map((pin, index) => [pin.id, [endpoint(node.id), index]])));
  return {
    nodes: doc.nodes.map(({ type, label, interaction, ref, objectType, state, keyword, joinSpec, lane, pins }) => ({
      type, label, interaction, ref, objectType, state, keyword, joinSpec, lane,
      pins: pins?.map(({ name, type, dir, role }) => ({ name, type, dir, role })),
    })),
    edges: doc.edges.map(({ from, to, sourcePin, targetPin, kind, label, name, constraint }) => JSON.stringify({
      from: endpoint(from), to: endpoint(to), sourcePin: pins.get(sourcePin) ?? sourcePin,
      targetPin: pins.get(targetPin) ?? targetPin, kind, label, name, constraint,
    })).sort(),
    regions: doc.regions.map(({ kind, members, label }) => ({ kind, label, members: members.map(endpoint) })),
    notes: doc.notes.map(({ text, attachTo }) => ({ text, attachTo: endpoint(attachTo) })),
    lanes: doc.lanes.map(({ id, name, implicit }) => ({ id, name, implicit })).sort((a, b) => a.id.localeCompare(b.id)),
  };
}

function notation(svg) {
  return Array.from(svg.matchAll(/(?:data-kind|data-region-kind|data-pin-role|data-rake|stroke-dasharray)="[^"]*"|<text\b[^>]*>([^<]*)<\/text>/g),
    ([token, label]) => label ?? token).sort();
}

const examples = uml.examples().filter(example => !/^Invalid/.test(example.category));
const modes = ['smart', 'structured'];
const routes = { smart: { semantic: 0, branches: 0, partitions: 0, data: 0, handlers: 0, legacy: 0 }, structured: { semantic: 0, branches: 0, partitions: 0, data: 0, handlers: 0, legacy: 0 } };
describe('D: production regression across all existing PrettyAD examples', () => {
  it('includes all 30 valid examples and both layout modes', () => {
    expect(examples).toHaveLength(30);
  });

  it.each(examples.flatMap(example => modes.map(layout => [example.name, layout, example])))(
    '%s (%s)', (_name, layout, example) => {
      const baseline = prepare(uml.fromProcessAlgebra(example.pa, example.context, layout));
      const { input, projection } = build(example.pa, example.context, layout);
      const doc = prepare(input);
      const svg = svgOf(doc);
      const serialized = JSON.parse(JSON.stringify(activityModel.serialize(doc)));
      expect(comparable(prepare(serialized))).toEqual(comparable(doc));
      routes[layout][projection.path]++;
      expect(comparable(doc)).toEqual(comparable(baseline));
      expect(svg).toMatch(/^<svg/);
      expect(notation(svg)).toEqual(notation(svgOf(baseline)));
    },
  );
  it('accepts Process Library definitions when generating AD with ref Sub', () => {
    const source = 'start . C >> ref Sub';
    const context = { definitions: { Sub: { kind: 'AD', source: 'subStep . C' } } };
    const checked = checkProcessDocument(source, 'AD', { definitions: context.definitions });
    expect(checked.compatible).toBe(true);
    const { input, projection } = generateActivityProjection(project(source, context), 'smart', uml, { checked });
    expect(['data', 'legacy', 'branches']).toContain(projection.path);
    const doc = prepare(input);
    expect(doc.nodes.some(node => node.ref === 'Sub' || node.label === 'Sub')).toBe(true);
  });
  afterAll(() => console.info('Activity production example routes', JSON.stringify(routes)));
});
