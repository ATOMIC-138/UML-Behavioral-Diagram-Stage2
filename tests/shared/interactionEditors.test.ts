/**
 * Task 4 — the three editors use the shared interaction model through their own edit functions:
 * SD `editorState.updateMessage`, AD `ActivityModel.updateNode`, SMD `editorActions.updateEdge / updateNode`,
 * and the shared editor's form ↔ definition conversion.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { loadActivityEngine } from '../../src/activity/loadActivityEngine';
import { updateEdge, updateNode } from '../../src/editor/editorActions';
import * as editorState from '../../src/sequence/editor/editorState.js';
import {
  activityLibrary,
  saveActivityNodeDefinition,
  saveSequenceMessageDefinition,
  sequenceLibrary,
  shareActivityNodeEdit,
  stateMachineLibrary,
  type ActivityDocLike,
  type SequenceModelLike,
} from '../../src/shared/interaction';
import type { StateMachineDocument } from '../../src/types/graph';
import { definitionFromDraft, draftFromDefinition, validateDefinition } from '../../src/ui/interactionDraft';
import { loadActivityLib } from '../activity/loadActivityLib.js';

// editorState.d.ts only declares what the app imports; updateMessage is the editor's own edit function.
const { updateMessage } = editorState as unknown as {
  updateMessage: (model: object, messageId: string, patch: object) => SequenceModelLike & { meta: { context: { interactions: Record<string, unknown> } } };
};

describe('Sequence editor — updateMessage', () => {
  const model = (): SequenceModelLike => ({
    messages: [
      { id: 'occ1', interaction: 'm', label: 'ping()', sender: 'U', receiver: 'S', type: 'synchronous' },
      { id: 'occ2', interaction: 'm', label: 'ping()', sender: 'U', receiver: 'S', type: 'synchronous' },
      { id: 'occ3', interaction: 'n', label: 'ping()', sender: 'U', receiver: 'S', type: 'synchronous' },
    ],
  });

  it('shares the edited label with messages of the same interaction only', () => {
    const next = updateMessage(model(), 'occ1', { label: 'pong()' });
    expect(next.messages.map((m) => m.label)).toEqual(['pong()', 'pong()', 'ping()']);
    expect(next.meta.context.interactions.m).toMatchObject({ label: 'pong()', from: 'U', to: 'S' });
  });

  it('relinks a message to another interaction from the shared editor', () => {
    const saved = saveSequenceMessageDefinition(model(), 'occ3', { id: 'm', name: 'hello()', caller: 'U', callee: 'S' });
    expect(saved.messages.map((m) => [m.interaction, m.label])).toEqual([
      ['m', 'hello()'], ['m', 'hello()'], ['m', 'hello()'],
    ]);
    expect(sequenceLibrary(saved).m.operation).toBe('hello');
  });
});

describe('Activity editor — ActivityModel.updateNode', () => {
  const M = loadActivityLib('model.js');
  afterEach(() => {
    delete (globalThis as { UMLInteraction?: unknown }).UMLInteraction;
  });
  const doc = (): ActivityDocLike =>
    M.normalize({
      nodes: [
        { id: 'a1', type: 'action', label: 'Pay', interaction: 'pay' },
        { id: 'a2', type: 'action', label: 'Pay', interaction: 'pay' },
        { id: 'a3', type: 'action', label: 'Ship' },
      ],
      edges: [
        { from: 'a1', to: 'a3' },
        { from: 'a3', to: 'a2' },
      ],
    }).doc;

  it('does nothing extra without the Stage 2 app (Node, standalone)', () => {
    const d = doc();
    M.updateNode(d, 'a1', { label: 'Charge' });
    expect(d.nodes.map((n) => n.label)).toEqual(['Charge', 'Pay', 'Ship']);
  });

  it('shares label edits once the app installs UMLInteraction, resizing every node', () => {
    (globalThis as { UMLInteraction?: unknown }).UMLInteraction = { shareActivityNodeEdit };
    const d = doc();
    M.updateNode(d, 'a1', { label: 'Charge the customer card' });
    expect(d.nodes.map((n) => n.label)).toEqual(['Charge the customer card', 'Charge the customer card', 'Ship']);
    expect(d.nodes[1].width).toBeGreaterThan(0);
    expect(d.nodes[1].width).toBe(d.nodes[0].width); // sized by the AD editor's own updateNode
    expect(activityLibrary(d).pay.name).toBe('Charge the customer card');
    // The library is stored in the document's meta, so it is saved with the diagram.
    expect(JSON.parse(JSON.stringify(M.serialize(d))).meta).toBeTruthy();
  });

  it('saves from the shared editor: unlinked edits one node, linked edits all', () => {
    const d = doc();
    const update = (id: string, props: object) => M.updateNodeOnly(d, id, props);
    saveActivityNodeDefinition(d, 'a3', { id: '', name: 'Ship order' }, update);
    expect(d.nodes[2]).toMatchObject({ label: 'Ship order' });
    expect(d.nodes[2].interaction).toBeUndefined();
    saveActivityNodeDefinition(d, 'a3', { id: 'pay', name: 'Settle' }, update);
    expect(d.nodes.map((n) => [n.interaction, n.label])).toEqual([
      ['pay', 'Settle'], ['pay', 'Settle'], ['pay', 'Settle'],
    ]);
  });

  it('installs globalThis.UMLInteraction even when window.mountActivityEditor is already defined', async () => {
    const hadWindow = 'window' in globalThis;
    const prevWindow = (globalThis as { window?: unknown }).window;
    try {
      (globalThis as { window?: unknown }).window = { mountActivityEditor: () => ({}) };
      delete (globalThis as { UMLInteraction?: unknown }).UMLInteraction;
      await loadActivityEngine();
      expect((globalThis as { UMLInteraction?: { shareActivityNodeEdit?: unknown } }).UMLInteraction?.shareActivityNodeEdit).toBe(
        shareActivityNodeEdit,
      );
    } finally {
      delete (globalThis as { UMLInteraction?: unknown }).UMLInteraction;
      if (hadWindow) (globalThis as { window?: unknown }).window = prevWindow;
      else delete (globalThis as { window?: unknown }).window;
    }
  });
});

describe('State machine editor — editorActions', () => {
  const doc = (): StateMachineDocument => ({
    schemaVersion: '1.1',
    layoutApplied: true,
    regions: [],
    nodes: [
      { id: 's1', label: 'A', interaction: 'p', x: 0, y: 0, width: 60, height: 40, regionId: null },
      { id: 's2', label: 'A', interaction: 'p', x: 200, y: 0, width: 60, height: 40, regionId: null },
    ],
    edges: [
      { id: 'e1', source: 's1', target: 's2', waypoints: [], sourceInteractionId: 't', triggers: ['go'] },
      { id: 'e2', source: 's2', target: 's1', waypoints: [], sourceInteractionId: 't', triggers: ['go'] },
    ],
  });

  it('updateEdge shares Inspector edits of triggers / guard / effect', () => {
    const next = updateEdge(doc(), 'e1', { guard: 'ok', effect: 'run' });
    expect(next.edges[1]).toMatchObject({ triggers: ['go'], guard: 'ok', effect: 'run' });
    expect(stateMachineLibrary(next).t).toMatchObject({ guard: 'ok', name: 'run' });
  });

  it('updateEdge keeps Group L fields in step on transitions that have an augmented interaction', () => {
    const d = doc();
    d.edges = d.edges.map((e) => ({
      ...e,
      interaction: { condition: { triggers: ['go'] }, wrapper: { precode: 'i = 0' }, behavior: { name: 'run' } },
      effect: 'run',
    }));
    const next = updateEdge(d, 'e2', { triggers: ['go', 'tick'] });
    expect(next.edges[0].interaction?.condition.triggers).toEqual(['go', 'tick']);
    expect(next.edges[0].interaction?.wrapper.precode).toBe('i = 0');
  });

  it('updateNode renames states of the same interaction and resizes them', () => {
    const next = updateNode(doc(), 's1', { label: 'A much longer state name' });
    expect(next.nodes.map((n) => n.label)).toEqual(['A much longer state name', 'A much longer state name']);
    expect(next.nodes[1].width).toBe(next.nodes[0].width);
  });
});

describe('shared editor form', () => {
  it('round-trips a definition and keeps fields the form does not show', () => {
    const def = {
      id: 'x', name: 'n', caller: 'A', callee: 'B', guard: 'g', smd: { triggers: ['t'], inheritedGuards: ['h'], displayMode: 'signature' as const },
      ad: { lane: 'L1', type: 'Order' }, extra: { attributes: { transitionKind: 'local' }, foo: 1 },
    };
    for (const diagram of ['smd', 'ad'] as const) {
      expect(definitionFromDraft(def, draftFromDefinition(def), diagram)).toEqual(def);
    }
    const sd = definitionFromDraft(def, draftFromDefinition(def), 'sd');
    expect(sd).toEqual({ ...def, sd: { messageSort: 'synchronous' } });
  });

  it('applies SD message-sort rules and validates like the Sequence dialog did', () => {
    const base = { id: 'm', caller: 'A', callee: 'B' };
    const found = definitionFromDraft(base, { ...draftFromDefinition(base), messageSort: 'found' }, 'sd');
    expect(found.caller).toBeNull();
    const self = definitionFromDraft(base, { ...draftFromDefinition(base), messageSort: 'self' }, 'sd');
    expect(self.callee).toBe('A');
    expect(validateDefinition({ id: 'm', caller: 'A', callee: 'A' }, 'sd', true)).toMatch(/Self/);
    expect(validateDefinition({ id: '', name: 'x' }, 'sd', true)).toMatch(/ID/);
    expect(validateDefinition({ id: '', name: 'x' }, 'smd', false)).toBeNull();
    expect(validateDefinition({ id: 'a b' }, 'ad', false)).toMatch(/空白/);
  });
});
