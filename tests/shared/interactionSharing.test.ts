/**
 * Task 4 — elements that reference the same interaction share its definition (src/shared/interaction/share.ts,
 * diagrams.ts). Only edited fields propagate; nothing is rewritten on load.
 */
import { describe, expect, it } from 'vitest';
import {
  activityLibrary,
  applyActivityDefinition,
  applySequenceDefinition,
  applyStateMachineDefinition,
  newInteractionId,
  sequenceLibrary,
  sequenceMessageDefinition,
  shareActivityNodeEdit,
  shareSequenceMessageEdit,
  shareStateMachineEdit,
  stateMachineLibrary,
  transitionDefinition,
  type ActivityDocLike,
  type ActivityNodeLike,
  type SequenceModelLike,
} from '../../src/shared/interaction';
import type { StateMachineDocument, TransitionEdge } from '../../src/types/graph';

const sdModel = (): SequenceModelLike => ({
  messages: [
    { id: 'm1', interaction: 'login', label: 'login()', sender: 'U', receiver: 'S', type: 'synchronous' },
    { id: 'm2', interaction: 'login', label: 'login()', sender: 'U', receiver: 'S', type: 'synchronous' },
    { id: 'm3', interaction: 'logout', label: 'logout()', sender: 'U', receiver: 'S', type: 'synchronous' },
    // Diverging legacy copy: must not be rewritten unless the edited field differs.
    { id: 'm4', interaction: 'login', label: 'login()', sender: 'U', receiver: 'DB', type: 'synchronous' },
  ],
  meta: { context: { participants: ['U', 'S'], references: {} } },
});

const editMessage = (model: SequenceModelLike, id: string, patch: Record<string, string>): SequenceModelLike => ({
  ...model,
  messages: model.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
});

describe('SD — messages sharing an interaction', () => {
  it('propagates only the edited field to messages with the same id and records it in meta.context', () => {
    const before = sdModel();
    const after = shareSequenceMessageEdit(before, editMessage(before, 'm1', { label: 'signIn()' }), 'm1');
    expect(after.messages.map((m) => m.label)).toEqual(['signIn()', 'signIn()', 'logout()', 'signIn()']);
    // m4's receiver is untouched: only the label was edited.
    expect(after.messages[3].receiver).toBe('DB');
    const entry = (after.meta!.context as { interactions: Record<string, unknown> }).interactions.login;
    expect(entry).toMatchObject({ label: 'signIn()', from: 'U', to: 'S', type: 'sync' });
    expect(sequenceLibrary(after).login.operation).toBe('signIn');
    // Other context keys are kept.
    expect((after.meta!.context as Record<string, unknown>).participants).toEqual(['U', 'S']);
  });

  it('shares caller / callee and guards; found / lost map to null ends', () => {
    const before = sdModel();
    const after = shareSequenceMessageEdit(before, editMessage(before, 'm2', { receiver: 'Auth', guard: 'ok' }), 'm2');
    expect(after.messages.filter((m) => m.interaction === 'login').map((m) => [m.receiver, m.guard])).toEqual([
      ['Auth', 'ok'], ['Auth', 'ok'], ['DB', 'ok'], // m4 already differed in receiver: kept
    ]);
    const found = shareSequenceMessageEdit(after, editMessage(after, 'm3', { type: 'found', sender: '' }), 'm3');
    expect(sequenceLibrary(found).logout).toMatchObject({ caller: null, sd: { messageSort: 'found' } });
  });

  it('leaves the model unchanged when nothing shared changed, and does not push a re-linked message', () => {
    const before = sdModel();
    expect(shareSequenceMessageEdit(before, editMessage(before, 'm1', { label: 'login()' }), 'm1')).toEqual(before);
    const relinked = shareSequenceMessageEdit(before, editMessage(before, 'm3', { interaction: 'login', label: 'other()' }), 'm3');
    expect(relinked.messages.map((m) => m.label)).toEqual(['login()', 'login()', 'other()', 'login()']);
  });

  it('applies a definition saved from the shared editor to every message using it', () => {
    const model = sdModel();
    const def = sequenceMessageDefinition(model, model.messages[0]);
    const saved = applySequenceDefinition(model, { ...def, name: 'auth()', guard: 'online', pre: 'x := 1' });
    expect(saved.messages.filter((m) => m.interaction === 'login').every((m) => m.label === 'auth()' && m.guard === 'online')).toBe(true);
    expect(saved.messages.find((m) => m.id === 'm4')!.receiver).toBe('S');
    expect(sequenceLibrary(saved).login).toMatchObject({ name: 'auth()', pre: 'x := 1', operation: 'auth' });
  });
});

// ---------------------------------------------------------------------------------------------

function adDoc(): ActivityDocLike {
  return {
    nodes: [
      { id: 'a1', kind: 'action', interaction: 'i1', label: 'Receive Order' },
      { id: 'a2', kind: 'action', interaction: 'i1', label: 'Receive Order' },
      { id: 'o1', kind: 'object', interaction: 'i2', label: 'order', objectType: 'Order' },
      { id: 'o2', kind: 'object', interaction: 'i2', label: 'order', objectType: 'Order' },
    ],
    meta: { source: { processAlgebra: 'i1 . i2', context: { interactions: { i1: 'Receive Order' } } } },
  };
}
const adUpdate = (doc: ActivityDocLike) => (id: string, props: Partial<ActivityNodeLike>) => {
  Object.assign(doc.nodes.find((n) => n.id === id)!, props);
};

describe('AD — nodes sharing an interaction (in-place model)', () => {
  it('propagates label and object fields through the editor update function', () => {
    const doc = adDoc();
    const before = { ...doc.nodes[2] };
    Object.assign(doc.nodes[2], { label: 'order', state: 'paid' });
    shareActivityNodeEdit(doc, 'o1', before, adUpdate(doc));
    expect(doc.nodes[3].state).toBe('paid');
    expect(activityLibrary(doc).i2).toMatchObject({ name: 'order', ad: { type: 'Order', state: 'paid' } });

    const was = { ...doc.nodes[0] };
    doc.nodes[0].label = 'Accept Order';
    shareActivityNodeEdit(doc, 'a1', was, adUpdate(doc));
    expect(doc.nodes[1].label).toBe('Accept Order');
    const context = doc.meta!.source!.context as { interactions: Record<string, unknown> };
    expect(context.interactions.i1).toBe('Accept Order'); // AD short form is kept
  });

  it('keeps the PrettyAD top-level context shorthand and creates a context when none exists', () => {
    const doc = adDoc();
    doc.meta!.source!.context = { i1: 'Receive Order' };
    const was = { ...doc.nodes[0] };
    doc.nodes[0].label = 'Take Order';
    shareActivityNodeEdit(doc, 'a1', was, adUpdate(doc));
    expect(doc.meta!.source!.context).toEqual({ i1: 'Take Order' });

    const bare: ActivityDocLike = { nodes: adDoc().nodes };
    applyActivityDefinition(bare, { id: 'i1', name: 'Pack', ad: { keyword: 'parallel' } }, adUpdate(bare));
    expect(bare.nodes.slice(0, 2).map((n) => [n.label, n.keyword])).toEqual([['Pack', 'parallel'], ['Pack', 'parallel']]);
    expect(activityLibrary(bare).i1).toMatchObject({ name: 'Pack' });
  });

  it('writes to context.interactions when a non-shorthand context only has reserved keys like options', () => {
    const doc = adDoc();
    doc.meta!.source!.context = { options: { layout: 'smart' } };
    const was = { ...doc.nodes[0] };
    doc.nodes[0].label = 'Take Order';
    shareActivityNodeEdit(doc, 'a1', was, adUpdate(doc));
    expect(doc.meta!.source!.context).toEqual({
      options: { layout: 'smart' },
      interactions: { i1: 'Take Order' },
    });
  });
});

// ---------------------------------------------------------------------------------------------

const edge = (id: string, extra: Partial<TransitionEdge>): TransitionEdge => ({ id, source: 's1', target: 's2', waypoints: [], ...extra });
function smdDoc(): StateMachineDocument {
  return {
    schemaVersion: '1.1',
    layoutApplied: true,
    regions: [],
    nodes: [
      { id: 's1', label: 'Idle', interaction: 'p', x: 0, y: 0, width: 80, height: 40, regionId: null },
      { id: 's2', label: 'Idle', interaction: 'p', x: 0, y: 0, width: 80, height: 40, regionId: null },
    ],
    edges: [
      edge('e1', { sourceInteractionId: 't', triggers: ['go'], guard: 'ready', effect: 'run' }),
      edge('e2', { sourceInteractionId: 't', triggers: ['go'], guard: 'ready', effect: 'run' }),
      edge('e3', { triggers: ['stop'] }),
    ],
    meta: { context: { interactions: {} } },
  };
}
const editEdge = (doc: StateMachineDocument, id: string, patch: Partial<TransitionEdge>): StateMachineDocument => ({
  ...doc,
  edges: doc.edges.map((e) => (e.id === id ? { ...e, ...patch } : e)),
});

describe('SMD — transitions and states sharing an interaction', () => {
  it('propagates an edited guard to transitions with the same interaction id, keeping them plain', () => {
    const before = smdDoc();
    const after = shareStateMachineEdit(before, editEdge(before, 'e1', { guard: 'armed' }), { kind: 'edge', id: 'e1' });
    expect(after.edges[1]).toMatchObject({ triggers: ['go'], guard: 'armed', effect: 'run' });
    expect(after.edges[1].interaction).toBeUndefined();
    expect(after.edges[2]).toEqual(before.edges[2]);
    expect(stateMachineLibrary(after).t).toMatchObject({ name: 'run', guard: 'armed', smd: { triggers: ['go'] } });
  });

  it('carries Group L fields (pre / post / signature) as an augmented interaction', () => {
    const doc = smdDoc();
    const def = transitionDefinition(doc, doc.edges[0]);
    const saved = applyStateMachineDefinition(doc, { ...def, pre: 'n := 0', signature: 'C.run(x):int' });
    for (const e of saved.edges.slice(0, 2)) {
      expect(e.interaction?.wrapper.precode).toBe('n := 0');
      expect(e.interaction?.behavior.signature).toBe('C.run(x):int');
      expect(e).toMatchObject({ triggers: ['go'], guard: 'ready', effect: 'run' });
    }
    expect(stateMachineLibrary(saved).t).toMatchObject({ operation: 'run', arguments: ['x'], returnValue: 'int' });
    expect((saved.meta!.context as { interactions: Record<string, { pre?: string }> }).interactions.t.pre).toBe('n := 0');
  });

  it('shares state names for states converted from the same process-algebra interaction', () => {
    const before = smdDoc();
    const edited = { ...before, nodes: before.nodes.map((n) => (n.id === 's1' ? { ...n, label: 'Waiting' } : n)) };
    const after = shareStateMachineEdit(before, edited, { kind: 'node', id: 's1' });
    expect(after.nodes.map((n) => n.label)).toEqual(['Waiting', 'Waiting']);
    expect(stateMachineLibrary(after).p).toMatchObject({ name: 'Waiting' });
  });

  it('keeps each transition’s own inheritedGuards / inheritedSources without leaking through shared library', () => {
    const doc: StateMachineDocument = {
      ...smdDoc(),
      edges: [
        edge('e1', {
          sourceInteractionId: 't',
          triggers: ['go'],
          guard: 'ready',
          effect: 'run',
          interaction: {
            condition: { triggers: ['go'], localGuard: 'ready', inheritedGuards: ['outerA'], inheritedSources: ['alt1'] },
            wrapper: {},
            behavior: { name: 'run' },
          },
        }),
        edge('e2', {
          sourceInteractionId: 't',
          triggers: ['go'],
          guard: 'ready',
          effect: 'run',
          interaction: {
            condition: { triggers: ['go'], localGuard: 'ready', inheritedGuards: ['outerB'], inheritedSources: ['opt2'] },
            wrapper: {},
            behavior: { name: 'run' },
          },
        }),
      ],
    };
    const defE1 = transitionDefinition(doc, doc.edges[0]);
    const saved = applyStateMachineDefinition(doc, { ...defE1, name: 'execute', guard: 'armed' });
    expect(saved.edges[0].interaction?.condition.inheritedGuards).toEqual(['outerA']);
    expect(saved.edges[0].interaction?.condition.inheritedSources).toEqual(['alt1']);
    expect(saved.edges[1].interaction?.condition.inheritedGuards).toEqual(['outerB']);
    expect(saved.edges[1].interaction?.condition.inheritedSources).toEqual(['opt2']);
    const libEntry = (saved.meta!.context as { interactions: Record<string, Record<string, unknown>> }).interactions.t;
    expect(libEntry.inheritedGuards).toBeUndefined();
    expect(libEntry.inheritedSources).toBeUndefined();
    expect(transitionDefinition(saved, saved.edges[0]).smd?.inheritedGuards).toEqual(['outerA']);
    expect(transitionDefinition(saved, saved.edges[1]).smd?.inheritedGuards).toEqual(['outerB']);
  });
});

describe('ids', () => {
  it('creates an unused interaction id', () => {
    expect(newInteractionId({ i1: { id: 'i1' } }, ['i2'])).toBe('i3');
  });
});

describe('diverged copies', () => {
  it('are not overwritten by an edit (SD messages that share an id by accident)', () => {
    const before = sdModel();
    // m1 and m4 share "login" but m4 already points at DB; moving m1's receiver must not move m4.
    const after = shareSequenceMessageEdit(before, editMessage(before, 'm1', { receiver: 'Cache' }), 'm1');
    expect(after.messages.map((m) => m.receiver)).toEqual(['Cache', 'Cache', 'S', 'DB']);
  });
});
