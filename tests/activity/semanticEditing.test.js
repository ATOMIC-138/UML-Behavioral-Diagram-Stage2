import { describe, expect, it } from 'vitest';
import { checkProcessDocument } from '../../src/conversion/processDocument';
import {
  getActivityOccurrence, readActivitySemantics, validateActivitySemantics, writeActivitySemantics,
} from '../../src/activity/semanticDocument';
import { applyActivityTransaction, createActivitySemanticDocument } from '../../src/activity/semanticEditing';
import { materializeActivitySemantics, reconcileActivitySemantics } from '../../src/activity/semanticImport';
import { projectActivitySemantics } from '../../src/activity/semanticProjection';
import { cancellationBindings, cancellationSource, secondResultFlow } from './fixtures/semanticFoundation';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const activityModel = loadActivityLib('model.js');
const build = uml.PrettyAD.buildActivityDiagram;

function commit(document, edits, options) {
  const result = applyActivityTransaction(document, edits, options);
  expect(result.ok, result.error?.message).toBe(true);
  return result.document;
}

function fail(document, edits, code, options) {
  const frozen = freeze(structuredClone(document));
  const before = JSON.stringify(frozen);
  const result = applyActivityTransaction(frozen, edits, options);
  expect(result.ok).toBe(false);
  expect(result.document).toBe(frozen);
  expect(JSON.stringify(frozen)).toBe(before);
  expect(result.error.code).toBe(code);
  expect(result.error.path).toMatch(/^\$/);
  return result;
}

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

function accepted(source) {
  const result = checkProcessDocument(source, 'AD');
  expect(result.compatible).toBe(true);
  return result;
}

function cancellation() {
  return materializeActivitySemantics(accepted(cancellationSource), cancellationBindings, build);
}

function fresh(document) {
  const source = writeActivitySemantics(document);
  const reopened = readActivitySemantics(source);
  const input = projectActivitySemantics(reopened, uml.fromPadModel);
  expect(input.nodes.every(node => !('x' in node) && !('y' in node))).toBe(true);
  const prepared = activityModel.prepare(input);
  expect(prepared.mode).toBe('auto');
  expect(prepared.warnings).toEqual([]);
  return { reopened, drawing: prepared.doc, svg: uml.exportSVG(activityModel.toDrawing(prepared.doc), 'GHIP Phase 1B') };
}

const action = (id, usageId = `usage:${id}`, interactionId = 'interaction:work') =>
  ({ id, kind: 'action', occurrence: { usageId, interactionId } });
const control = (id, from, to) =>
  ({ id, kind: 'control', source: { nodeId: from }, target: { nodeId: to } });
const object = (id, from, sourcePin, to, targetPin) =>
  ({ id, kind: 'object', source: { nodeId: from, pinId: sourcePin }, target: { nodeId: to, pinId: targetPin } });
const createNode = node => ({ type: 'create-node', node });
const createEdge = edge => ({ type: 'create-edge', edge });
const createPin = (nodeId, id, direction, name = 'result') =>
  ({ type: 'create-pin', nodeId, pin: { id, direction, name, type: 'Status' } });

function basic() {
  return commit(createActivitySemanticDocument('process:direct'), [
    { type: 'create-interaction', interaction: { id: 'interaction:work', name: 'Work' } },
    createNode({ id: 'start', kind: 'initial' }),
    createNode(action('produce')),
    createNode(action('consume')),
    createNode({ id: 'stop-flow', kind: 'flowFinal' }),
    createNode({ id: 'stop-activity', kind: 'activityFinal' }),
    createPin('produce', 'pin:out', 'out'),
    createPin('consume', 'pin:in', 'in'),
    createEdge(control('begin', 'start', 'produce')),
    createEdge(control('continue', 'produce', 'consume')),
    createEdge(control('finish', 'consume', 'stop-activity')),
  ]);
}

describe('Phase 1B semantic editing and fresh PrettyAD projection', () => {
  it('A: edits one occurrence and inserts an action without moving the repeated interaction binding', () => {
    const initial = freeze(cancellation());
    const first = getActivityOccurrence(initial, 'usage:first-cancel');
    const second = getActivityOccurrence(initial, secondResultFlow.source.usageId);
    const check = getActivityOccurrence(initial, secondResultFlow.target.usageId);
    const oldEntry = initial.edges.find(edge => edge.target.nodeId === first.id);
    const edited = commit(initial, [
      { type: 'set-occurrence-label', usageId: second.occurrence.usageId, label: 'Retry cancellation' },
      { type: 'rename-interaction', interactionId: 'interaction:cancel', name: 'Cancel request' },
      createEdge(object(secondResultFlow.id, second.id, secondResultFlow.source.pinId, check.id, secondResultFlow.target.pinId)),
      { type: 'create-interaction', interaction: { id: 'interaction:prepare', name: 'Prepare' } },
      createNode(action('node:prepare', 'usage:prepare', 'interaction:prepare')),
      { type: 'reconnect-edge', edgeId: oldEntry.id, source: oldEntry.source, target: { nodeId: 'node:prepare' } },
      createEdge(control('flow:prepare-first', 'node:prepare', first.id)),
    ]);
    const { reopened, drawing, svg } = fresh(edited);
    const restored = reopened.nodes.filter(node => node.kind === 'action' && node.occurrence.interactionId === 'interaction:cancel');
    expect(restored.map(node => [node.id, node.occurrence.usageId, node.pins[0].id])).toEqual([
      [first.id, 'usage:first-cancel', 'pin:first-result'],
      [second.id, 'usage:second-cancel', 'pin:second-result'],
    ]);
    expect(drawing.nodes.find(node => node.id === first.id).label).toBe('Cancel request');
    expect(drawing.nodes.find(node => node.id === second.id).label).toBe('Retry cancellation');
    expect(getActivityOccurrence(initial, second.occurrence.usageId).occurrence.local).toBeUndefined();
    expect(reopened.edges.find(edge => edge.id === oldEntry.id).target.nodeId).toBe('node:prepare');
    for (const edge of initial.edges.filter(edge => edge.id !== oldEntry.id)) expect(reopened.edges).toContainEqual(edge);
    expect(drawing.edges.find(edge => edge.id === secondResultFlow.id)).toMatchObject({
      kind: 'object', from: second.id, sourcePin: 'pin:second-result', to: check.id, targetPin: 'pin:check-input',
    });
    expect(svg).toContain('data-edge="flow:second-result" data-kind="object" data-source="node:second-cancel"');
  });

  it('B: renames and retypes a connected pin, then reconnects the same object edge', () => {
    const initial = commit(basic(), [createEdge(object('data', 'produce', 'pin:out', 'consume', 'pin:in'))]);
    const edited = commit(initial, [
      { type: 'rename-pin', pinId: 'pin:out', name: 'renamed' },
      { type: 'set-pin-type', pinId: 'pin:out', pinType: 'DeliveryStatus' },
    ]);
    const { reopened, drawing, svg } = fresh(edited);
    const flow = initial.edges.find(edge => edge.id === 'data');
    expect(reopened.edges.find(edge => edge.id === 'data')).toEqual(flow);
    expect(drawing.nodes.find(node => node.id === 'produce').pins).toEqual([
      expect.objectContaining({ id: 'pin:out', name: 'renamed', type: 'DeliveryStatus' }),
    ]);
    expect(svg).toContain('data-pin="pin:out"');
    expect(svg).toContain('renamed : DeliveryStatus');
    const reconnected = commit(reopened, [
      createPin('consume', 'pin:alternate', 'in', 'alternate'),
      { type: 'reconnect-edge', edgeId: 'data', source: flow.source, target: { nodeId: 'consume', pinId: 'pin:alternate' } },
      { type: 'delete-pin', pinId: 'pin:in' },
    ]);
    const recomputed = fresh(reconnected);
    expect(recomputed.drawing.edges.find(edge => edge.id === 'data')).toMatchObject({
      kind: 'object', sourcePin: 'pin:out', targetPin: 'pin:alternate',
    });
    expect(recomputed.svg).not.toContain('data-pin="pin:in"');
    expect(recomputed.svg).toContain('data-pin="pin:alternate"');
  });

  it('C: edits a guard through transactions and renders it on the intended edge after fresh projection', () => {
    const draft = commit(basic(), [
      { type: 'create-condition', condition: { id: 'condition:ready', expression: 'old guard' } },
      { type: 'set-edge-guard', edgeId: 'continue', conditionId: 'condition:ready' },
    ]);
    const edited = commit(draft, [
      { type: 'update-condition', conditionId: 'condition:ready', expression: 'new guard' },
    ]);
    const { reopened, drawing, svg } = fresh(edited);
    expect(reopened.conditions).toEqual([{ id: 'condition:ready', expression: 'new guard' }]);
    expect(draft.conditions[0].expression).toBe('old guard');
    expect(drawing.edges.find(edge => edge.id === 'continue')).toMatchObject({
      label: '[new guard]', conditionId: 'condition:ready', from: 'produce', to: 'consume',
    });
    expect(drawing.edges.filter(edge => edge.label).map(edge => edge.id)).toEqual(['continue']);
    expect(svg).toContain('[new guard]');
    expect(svg).not.toContain('[old guard]');
    const changed = commit(reopened, [
      { type: 'create-condition', condition: { id: 'condition:changed', expression: 'second guard' } },
      { type: 'set-edge-guard', edgeId: 'continue', conditionId: 'condition:changed' },
      { type: 'reconnect-edge', edgeId: 'continue', source: { nodeId: 'produce' }, target: { nodeId: 'stop-flow' } },
    ]);
    const reconnected = fresh(changed);
    expect(reconnected.drawing.edges.find(edge => edge.id === 'continue')).toMatchObject({
      conditionId: 'condition:changed', to: 'stop-flow', label: '[second guard]',
    });
    expect(reconnected.svg).toContain('[second guard]');
    expect(fresh(commit(changed, [{ type: 'set-edge-guard', edgeId: 'continue' }])).svg).not.toContain('[second guard]');
  });

  it('E: creates and projects an Activity from an empty semantic model with both final symbols and two initials', () => {
    const initial = createActivitySemanticDocument('process:direct');
    expect(initial.nodes).toHaveLength(0);
    const edited = commit(basic(), [
      createNode({ id: 'second-start', kind: 'initial' }),
      createEdge(control('second-path', 'second-start', 'stop-flow')),
    ], { mode: 'complete' });
    const { reopened, drawing, svg } = fresh(edited);
    expect(reopened.processId).toBe(initial.processId);
    expect(reopened).not.toHaveProperty('source');
    expect(drawing.nodes.filter(node => node.type === 'initial')).toHaveLength(2);
    expect(svg).toMatch(/data-id="stop-flow" data-kind="flowFinal"[^>]*><circle[^>]*\/><path/);
    expect(svg).toMatch(/data-id="stop-activity" data-kind="activityFinal"[^>]*><circle[^>]*\/><circle/);
  });

  it('materializes an Activity Final from the accepted PA via the real PrettyAD builder', () => {
    const document = materializeActivitySemantics(accepted('([activityFinal]: iWork . 0)'), {}, build);
    const final = document.nodes.find(node => node.kind === 'activityFinal');
    expect(final).toBeDefined();
    expect(document.edges.some(edge => edge.target.nodeId === final.id)).toBe(true);
    expect(document.edges.some(edge => edge.source.nodeId === final.id)).toBe(false);
    expect(fresh(document).drawing.nodes.find(node => node.id === final.id).type).toBe('activityFinal');
  });

  it('changes a call target by stable ID and validates it against a supplied catalog', () => {
    const catalog = { processIds: new Set(['process:first', 'process:second']) };
    const document = commit(basic(), [createNode({
      id: 'call', kind: 'call', processReference: { processId: 'process:first', label: 'First' },
    })], catalog);
    fail(document, [{ type: 'rebind-process', nodeId: 'call',
      processReference: { processId: 'unknown', label: 'First' } }], 'UNKNOWN_PROCESS', catalog);
    fail(document, [{ type: 'rebind-process', nodeId: 'call',
      processReference: { processId: ' ', label: 'First' } }], 'INVALID_PROCESS_REFERENCE');
    const edited = commit(document, [{ type: 'rebind-process', nodeId: 'call',
      processReference: { processId: 'process:second', label: 'Second' } }], catalog);
    const { drawing } = fresh(edited);
    expect(drawing.nodes.find(node => node.id === 'call')).toMatchObject({ ref: 'process:second', label: 'Second' });
  });

  it('rejects ambiguous deletions and retires removed edge, pin, node and usage IDs across save and reopen', () => {
    const document = commit(basic(), [createEdge(object('data', 'produce', 'pin:out', 'consume', 'pin:in'))]);
    fail(document, [{ type: 'delete-occurrence', usageId: 'usage:produce' }], 'ELEMENT_IN_USE');
    const deleted = commit(document, [
      { type: 'delete-edge', edgeId: 'data' }, { type: 'delete-edge', edgeId: 'begin' },
      { type: 'delete-edge', edgeId: 'continue' }, { type: 'delete-occurrence', usageId: 'usage:produce' },
    ]);
    const reopened = readActivitySemantics(writeActivitySemantics(deleted));
    expect(reopened.retiredIds).toEqual({
      elements: ['data', 'begin', 'continue', 'produce', 'pin:out'], usages: ['usage:produce'],
    });
    fail(reopened, [createNode(action('produce', 'usage:new'))], 'RETIRED_ID');
    fail(reopened, [createNode(action('replacement', 'usage:produce'))], 'RETIRED_ID');
    fail(reopened, [createPin('consume', 'pin:out', 'out')], 'RETIRED_ID');
    fail(reopened, [createEdge(control('data', 'start', 'consume'))], 'RETIRED_ID');
    const replacement = commit(reopened, [createNode(action('replacement'))]);
    expect(replacement.interactions).toEqual(document.interactions);
    expect(getActivityOccurrence(replacement, 'usage:produce')).toBeUndefined();
    expect(getActivityOccurrence(replacement, 'usage:replacement').id).toBe('replacement');
    // Snapshot-based undo/redo restores the same element on undo of a deletion.
    expect(fresh(document).drawing.nodes.some(node => node.id === 'produce')).toBe(true);
    expect(fresh(deleted).drawing.nodes.some(node => node.id === 'produce')).toBe(false);
  });
});

describe('Phase 1B validation and atomic failure', () => {
  it.each([
    ['outgoing Flow Final', [createEdge(control('invalid', 'stop-flow', 'produce'))], 'FINAL_OUTGOING'],
    ['outgoing Activity Final', [createEdge(control('invalid', 'stop-activity', 'produce'))], 'FINAL_OUTGOING'],
    ['incoming Initial', [createEdge(control('invalid', 'produce', 'start'))], 'INITIAL_INCOMING'],
    ['duplicate node', [createNode(action('produce', 'usage:other'))], 'DUPLICATE_ID'],
    ['duplicate edge', [createEdge(control('begin', 'start', 'consume'))], 'DUPLICATE_ID'],
    ['duplicate pin', [createPin('consume', 'pin:out', 'out')], 'DUPLICATE_ID'],
    ['duplicate usage', [createNode(action('other', 'usage:produce'))], 'DUPLICATE_ID'],
    ['duplicate condition', [
      { type: 'create-condition', condition: { id: 'guard', expression: 'one' } },
      { type: 'create-condition', condition: { id: 'guard', expression: 'two' } },
    ], 'DUPLICATE_ID'],
    ['unknown interaction', [createNode(action('other', 'usage:other', 'missing'))], 'UNKNOWN_INTERACTION'],
    ['unknown condition', [{ type: 'set-edge-guard', edgeId: 'begin', conditionId: 'missing' }], 'INVALID_CONDITION_REFERENCE'],
    ['unknown source', [createEdge(control('invalid', 'absent', 'produce'))], 'UNKNOWN_ENDPOINT'],
    ['unknown target', [createEdge(control('invalid', 'produce', 'absent'))], 'UNKNOWN_ENDPOINT'],
    ['control flow with pin', [createEdge({
      ...control('invalid', 'produce', 'consume'), source: { nodeId: 'produce', pinId: 'pin:out' },
    })], 'CONTROL_PIN_ENDPOINT'],
    ['foreign pin', [createEdge(object('invalid', 'produce', 'pin:in', 'consume', 'pin:in'))], 'INVALID_PIN_ENDPOINT'],
    ['wrong direction', [createEdge(object('invalid', 'consume', 'pin:in', 'produce', 'pin:out'))], 'INVALID_PIN_ENDPOINT'],
    ['missing object-flow pin', [createEdge(object('invalid', 'produce', 'missing', 'consume', 'pin:in'))], 'INVALID_PIN_ENDPOINT'],
    ['guard on object flow', [
      createEdge(object('data', 'produce', 'pin:out', 'consume', 'pin:in')),
      { type: 'set-edge-guard', edgeId: 'data', conditionId: 'condition:any' },
    ], 'INVALID_CONDITION_REFERENCE'],
  ])('D: %s keeps the input intact', (_name, edits, code) => {
    fail(basic(), edits, code);
  });

  it('D: rejects deletion of a used pin, and discards preceding changes if a later command fails', () => {
    const document = commit(basic(), [createEdge(object('data', 'produce', 'pin:out', 'consume', 'pin:in'))]);
    const result = fail(document, [
      { type: 'rename-interaction', interactionId: 'interaction:work', name: 'Discarded' },
      { type: 'rename-pin', pinId: 'pin:out', name: 'Discarded' },
      { type: 'delete-pin', pinId: 'pin:out' },
    ], 'ELEMENT_IN_USE');
    expect(result.operationIndex).toBe(2);
    expect(result.error.message).toContain('"data"');
    expect(document.interactions[0].name).toBe('Work');
  });

  it('keeps partial models editable while requiring a usable expression before attaching a guard', () => {
    const draft = commit(basic(), [{ type: 'create-condition', condition: { id: 'draft-guard', expression: '' } }]);
    validateActivitySemantics(draft, { mode: 'draft' });
    expect(() => writeActivitySemantics(draft)).toThrow(/needs an expression/);
    const savedDraft = writeActivitySemantics(draft, { mode: 'draft' });
    expect(readActivitySemantics(savedDraft, { mode: 'draft' })).toEqual(draft);
    fail(draft, [{ type: 'set-edge-guard', edgeId: 'begin', conditionId: 'draft-guard' }], 'INVALID_CONDITION_REFERENCE');
    const completed = commit(draft, [
      { type: 'set-edge-guard', edgeId: 'begin', conditionId: 'draft-guard' },
      { type: 'update-condition', conditionId: 'draft-guard', expression: 'ready' },
    ], { mode: 'complete' });
    expect(fresh(completed).svg).toContain('[ready]');
  });

  it('omits recognized view fields and diagnoses unknown semantics or unsupported versions', () => {
    const canonical = commit(basic(), [
      { type: 'set-occurrence-label', usageId: 'usage:produce', label: 'Local work' },
      { type: 'create-condition', condition: { id: 'condition:ready', expression: 'ready' } },
      { type: 'set-edge-guard', edgeId: 'begin', conditionId: 'condition:ready' },
    ]);
    const decorated = {
      ...canonical, zoom: 2, pan: [10, 20], selection: { nodeId: 'produce' }, layoutSnapshot: { version: 2 },
      nodes: canonical.nodes.map(node => ({ ...node, x: 1, y: 2, width: 100, height: 30 })),
      edges: canonical.edges.map(edge => ({ ...edge, waypoints: [[1, 2]], routing: 'manual', sourcePort: 'right' })),
    };
    const expected = writeActivitySemantics(canonical);
    expect(writeActivitySemantics(decorated)).toBe(expected);
    expect(readActivitySemantics(JSON.stringify(decorated))).toEqual(canonical);
    const unknown = { ...canonical, nodes: canonical.nodes.map(node => ({ ...node, streaming: true })) };
    expect(() => writeActivitySemantics(unknown)).toThrow(/Unknown Activity semantic field "streaming"/);
    expect(() => readActivitySemantics(JSON.stringify(unknown))).toThrow(/Unknown Activity semantic field "streaming"/);
    expect(() => readActivitySemantics(JSON.stringify({ ...canonical, version: 2 }))).toThrow(/format or version/);
  });
});

describe('Phase 1B explicit stable-ID reconciliation', () => {
  function revision() {
    const prefix = 'iPrepare . ';
    return {
      checked: accepted(prefix + cancellationSource),
      options: {
        ...cancellationBindings,
        interactions: [...cancellationBindings.interactions, { id: 'interaction:prepare', name: 'Prepare' }],
        provisionalUsages: [
          {
            sourceOffset: 0, symbol: 'iPrepare', usageId: 'usage:prepare',
            interactionId: 'interaction:prepare', nodeId: 'node:prepare',
          },
          ...cancellationBindings.provisionalUsages.map(binding => ({
            ...binding, sourceOffset: prefix.length + binding.sourceOffset,
          })),
        ],
      },
    };
  }

  it('retains matched occurrences, renamed pins, unchanged guarded control edges and object flows on a revised PA', () => {
    const original = cancellation();
    const guarded = original.edges.find(edge => edge.source.nodeId === 'node:second-cancel');
    const replaced = original.edges.find(edge => edge.target.nodeId === 'node:first-cancel');
    const edited = commit(original, [
      { type: 'set-occurrence-label', usageId: 'usage:second-cancel', label: 'Retry' },
      { type: 'rename-pin', pinId: 'pin:second-result', name: 'retryStatus' },
      { type: 'create-condition', condition: { id: 'condition:retry', expression: 'retry confirmed' } },
      { type: 'set-edge-guard', edgeId: guarded.id, conditionId: 'condition:retry' },
      createEdge(object('data', 'node:second-cancel', 'pin:second-result', 'node:check', 'pin:check-input')),
    ]);
    const { checked, options } = revision();
    const reconciled = reconcileActivitySemantics(edited, checked, options, build);
    const { reopened, drawing, svg } = fresh(reconciled);
    expect(reopened.nodes).toEqual(expect.arrayContaining(edited.nodes));
    expect(reopened.edges).toEqual(expect.arrayContaining(edited.edges.filter(edge => edge.id !== replaced.id)));
    expect(reopened.retiredIds.elements).toContain(replaced.id);
    expect(drawing.edges.find(edge => edge.id === guarded.id).label).toBe('[retry confirmed]');
    expect(svg).toContain('retryStatus : Status');
  });

  it('diagnoses missing, conflicting and guarded correspondences without guessing from the repeated name', () => {
    const original = freeze(cancellation());
    const { checked, options } = revision();
    expect(() => reconcileActivitySemantics(original, checked, {}, build)).toThrow(/requires explicit usage bindings/);
    expect(() => reconcileActivitySemantics(original, checked, cancellationBindings, build)).toThrow(
      expect.objectContaining({ code: 'INVALID_USAGE_BINDING', path: '$.accepted.ast@0' }),
    );
    const bindings = options.provisionalUsages.map(binding =>
      binding.usageId === 'usage:second-cancel' ? { ...binding, usageId: 'usage:substitute' } : binding);
    expect(() => reconcileActivitySemantics(original, checked, { ...options, provisionalUsages: bindings }, build))
      .toThrow(/usage:second-cancel.*no explicit correspondence/);
    const conflicting = options.provisionalUsages.map(binding =>
      binding.usageId === 'usage:second-cancel' ? { ...binding, nodeId: 'node:wrong' } : binding);
    expect(() => reconcileActivitySemantics(original, checked, { ...options, provisionalUsages: conflicting }, build))
      .toThrow(/Conflicting stable IDs.*usage:second-cancel/);
    const entry = original.edges.find(edge => edge.target.nodeId === 'node:first-cancel');
    const guarded = commit(original, [
      { type: 'create-condition', condition: { id: 'condition:start', expression: 'start allowed' } },
      { type: 'set-edge-guard', edgeId: entry.id, conditionId: 'condition:start' },
    ]);
    expect(() => reconcileActivitySemantics(guarded, checked, options, build)).toThrow(/needs an explicit rebind/);
  });
});

describe('Phase 1B reconciliation review regressions', () => {
  const source = 'iCancel . iCheck . 0';
  const linearBindings = {
    ...cancellationBindings,
    provisionalUsages: [
      cancellationBindings.provisionalUsages[0],
      { ...cancellationBindings.provisionalUsages[2], sourceOffset: 'iCancel . '.length },
    ],
  };

  function linear() {
    return materializeActivitySemantics(accepted(source), linearBindings, build);
  }

  function prefixRevision() {
    const prefix = 'iPrepare . ';
    const options = {
      ...linearBindings,
      interactions: [...linearBindings.interactions, { id: 'interaction:prepare', name: 'Prepare' }],
      provisionalUsages: [
        { sourceOffset: 0, symbol: 'iPrepare', usageId: 'usage:prepare', interactionId: 'interaction:prepare', nodeId: 'node:prepare' },
        ...linearBindings.provisionalUsages.map(binding => ({ ...binding, sourceOffset: prefix.length + binding.sourceOffset })),
      ],
    };
    return { checked: accepted(prefix + source), options };
  }

  function expectConflict(document, checked, options, message) {
    const previous = freeze(document);
    const snapshot = structuredClone(previous);
    const { nodes, edges, conditions, paBaseline } = previous;
    try {
      expect(() => reconcileActivitySemantics(previous, checked, options, build)).toThrow(
        expect.objectContaining({ code: 'UNRESOLVED_IDENTITY', message: expect.stringMatching(message) }),
      );
    } finally {
      expect(previous).toStrictEqual(snapshot);
      expect(previous.nodes).toBe(nodes);
      expect(previous.edges).toBe(edges);
      expect(previous.conditions).toBe(conditions);
      expect(previous.paBaseline).toBe(paBaseline);
    }
  }

  function withIncomingPins(index, pins) {
    return {
      ...cancellationBindings,
      provisionalUsages: cancellationBindings.provisionalUsages.map((binding, at) =>
        at === index ? { ...binding, pins } : binding),
    };
  }

  it('A: reports a user-added unguarded control flow when reimporting the same PA', () => {
    const original = linear();
    const flowFinal = original.nodes.find(node => node.kind === 'flowFinal');
    const added = control('edge:user-shortcut', 'node:first-cancel', flowFinal.id);
    const previous = commit(original, [createEdge(added)]);
    expectConflict(previous, accepted(source), linearBindings, /edge:user-shortcut/);
    expect(previous.edges.find(edge => edge.id === added.id)).toBeDefined();
  });

  it('B: does not silently overwrite a control flow reconnected under its existing ID', () => {
    const original = linear();
    const flowFinal = original.nodes.find(node => node.kind === 'flowFinal');
    const flow = original.edges.find(edge => edge.source.nodeId === 'node:first-cancel');
    const previous = commit(original, [{
      type: 'reconnect-edge', edgeId: flow.id, source: flow.source, target: { nodeId: flowFinal.id },
    }]);
    const reconnected = previous.edges.find(edge => edge.id === flow.id);
    expect(reconnected.target.nodeId).toBe(flowFinal.id);
    expectConflict(previous, accepted(source), linearBindings, new RegExp(flow.id));
    expect(previous.edges.find(edge => edge.id === flow.id)).toBe(reconnected);
  });

  it('C: inserts a PA prefix and retains the original usages, pins, unaffected flows and condition', () => {
    const original = linear();
    const guarded = original.edges.find(edge => edge.source.nodeId === 'node:first-cancel');
    const entry = original.edges.find(edge => edge.target.nodeId === 'node:first-cancel');
    const guardedAndLinked = commit(original, [
      { type: 'create-condition', condition: { id: 'condition:confirmed', expression: 'confirmed' } },
      { type: 'set-edge-guard', edgeId: guarded.id, conditionId: 'condition:confirmed' },
      createEdge(object('flow:first-result', 'node:first-cancel', 'pin:first-result', 'node:check', 'pin:check-input')),
    ]);
    const previous = freeze(readActivitySemantics(writeActivitySemantics(guardedAndLinked)));
    const { checked, options } = prefixRevision();
    const revised = reconcileActivitySemantics(previous, checked, options, build);
    expect(revised.nodes).toEqual(expect.arrayContaining(previous.nodes));
    expect(revised.edges).toEqual(expect.arrayContaining(previous.edges.filter(edge => edge.id !== entry.id)));
    expect(revised.retiredIds.elements).toContain(entry.id);
    expect(revised.conditions).toEqual(previous.conditions);
    const drawing = fresh(revised).drawing;
    expect(drawing.edges.find(edge => edge.id === guarded.id)).toMatchObject({ label: '[confirmed]' });
    expect(drawing.edges.find(edge => edge.id === 'flow:first-result')).toMatchObject({
      from: 'node:first-cancel', sourcePin: 'pin:first-result', targetPin: 'pin:check-input',
    });
  });

  it('keeps a deleted control edge retired rather than recreating it from the old PA', () => {
    const original = linear();
    const edge = original.edges.find(flow => flow.source.nodeId === 'node:first-cancel');
    const previous = commit(original, [{ type: 'delete-edge', edgeId: edge.id }]);
    expectConflict(previous, accepted(source), linearBindings, new RegExp(edge.id));
    expect(previous.retiredIds.elements).toContain(edge.id);
  });

  it('establishes a missing baseline from identical topology before allowing a PA replacement', () => {
    const { paBaseline, ...legacy } = linear();
    expect(paBaseline.controlEdges).toHaveLength(3);
    const previous = readActivitySemantics(writeActivitySemantics(legacy));
    const { checked, options } = prefixRevision();
    expectConflict(previous, checked, options, /need a PA source baseline/);
    const verified = reconcileActivitySemantics(previous, accepted(source), linearBindings, build);
    expect(verified.edges).toEqual(previous.edges);
    const revised = reconcileActivitySemantics(verified, checked, options, build);
    expect(revised.nodes.map(node => node.id)).toContain('node:prepare');
  });

  const incomingPin = cancellationBindings.provisionalUsages[0].pins[0];

  it('rejects an explicit binding that reverses the direction of the same pin ID', () => {
    const bindings = withIncomingPins(0, [{ ...incomingPin, direction: 'in' }]);
    expectConflict(cancellation(), accepted(cancellationSource), bindings, /direction.*pin:first-result/i);
  });

  it('rejects moving an existing pin ID to another usage even if the original usage omits pins', () => {
    const bindings = withIncomingPins(1, [incomingPin]);
    bindings.provisionalUsages[0] = { ...bindings.provisionalUsages[0], pins: undefined };
    expectConflict(cancellation(), accepted(cancellationSource), bindings, /owner.*pin:first-result/i);
  });

  it('rejects duplicate incoming pin IDs even when both entries match the existing pin', () => {
    const bindings = withIncomingPins(0, [incomingPin, incomingPin]);
    expectConflict(cancellation(), accepted(cancellationSource), bindings, /duplicate.*pin:first-result/i);
    expectConflict(cancellation(), accepted(cancellationSource), withIncomingPins(1, [incomingPin]), /duplicate.*pin:first-result/i);
  });

  it('rejects removal of a previously declared pin from an explicit list and keeps its object flow', () => {
    const link = object('flow:bound-pin', 'node:first-cancel', incomingPin.id, 'node:check', 'pin:check-input');
    const previous = commit(cancellation(), [createEdge(link)]);
    expectConflict(previous, accepted(cancellationSource), withIncomingPins(0, []), /omit.*pin:first-result/i);
    expect(previous.edges.find(edge => edge.id === link.id)).toEqual(link);
    const removedLocally = commit(previous, [
      { type: 'delete-edge', edgeId: link.id }, { type: 'delete-pin', pinId: incomingPin.id },
    ]);
    expectConflict(removedLocally, accepted(cancellationSource), cancellationBindings, /pin:first-result.*no local correspondence/i);
  });

  it('keeps a local pin rename with the same identity when the incoming source pin is unchanged', () => {
    const link = object('flow:bound-pin', 'node:first-cancel', incomingPin.id, 'node:check', 'pin:check-input');
    const previous = commit(cancellation(), [
      createEdge(link), { type: 'rename-pin', pinId: incomingPin.id, name: 'localName' },
    ]);
    const reopened = readActivitySemantics(writeActivitySemantics(previous));
    const result = reconcileActivitySemantics(reopened, accepted(cancellationSource), cancellationBindings, build);
    expect(getActivityOccurrence(result, 'usage:first-cancel').pins).toEqual([{ ...incomingPin, name: 'localName' }]);
    expect(result.edges.find(edge => edge.id === link.id)).toEqual(link);
    const changedSource = withIncomingPins(0, [{ ...incomingPin, name: 'sourceName' }]);
    expectConflict(result, accepted(cancellationSource), changedSource, /name.*pin:first-result/i);
  });

  it('reports an incoming pin type change that conflicts with a locally edited type', () => {
    const previous = commit(cancellation(), [{ type: 'set-pin-type', pinId: incomingPin.id, pinType: 'LocalType' }]);
    const unchangedSource = reconcileActivitySemantics(previous, accepted(cancellationSource), cancellationBindings, build);
    expect(getActivityOccurrence(unchangedSource, 'usage:first-cancel').pins[0].type).toBe('LocalType');
    const conflictingSource = withIncomingPins(0, [{ ...incomingPin, type: 'IncomingType' }]);
    expectConflict(previous, accepted(cancellationSource), conflictingSource, /type.*pin:first-result/i);
  });

  it('treats omitted optional pins as no update and preserves its bindings and last explicit source pins', () => {
    const link = object('flow:bound-pin', 'node:first-cancel', incomingPin.id, 'node:check', 'pin:check-input');
    const previous = commit(cancellation(), [
      createEdge(link), { type: 'rename-pin', pinId: incomingPin.id, name: 'localName' },
      createPin('node:first-cancel', 'pin:local-only', 'out', 'localOnly'),
    ]);
    const result = reconcileActivitySemantics(previous, accepted(cancellationSource), withIncomingPins(0, undefined), build);
    expect(getActivityOccurrence(result, 'usage:first-cancel').pins).toEqual(
      getActivityOccurrence(previous, 'usage:first-cancel').pins,
    );
    expect(result.edges.find(edge => edge.id === link.id)).toEqual(link);
    const explicitAgain = reconcileActivitySemantics(result, accepted(cancellationSource), cancellationBindings, build);
    expect(getActivityOccurrence(explicitAgain, 'usage:first-cancel').pins).toEqual(
      getActivityOccurrence(previous, 'usage:first-cancel').pins,
    );
  });
});
