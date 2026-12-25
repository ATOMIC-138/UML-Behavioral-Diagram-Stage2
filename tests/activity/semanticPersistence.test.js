import { describe, expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { editActivityProperty } from '../../src/activity/semanticGuiEditing';
import { freshActivity, readActivityPayload, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { applyActivityTransaction } from '../../src/activity/semanticEditing';
import snapshots from './semanticSnapshot.cjs';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const prepare = data => model.prepare(data).doc;
const copy = data => JSON.parse(JSON.stringify(data));
const edit = (projection, doc, command) => editActivityProperty(projection, doc, command, uml,
  { prepare, updateNodeOnly: model.updateNodeOnly });
function start() {
  const { input, projection } = generateActivityProjection({
    source: 'iIssue . iIssue . iReceive . C', name: 'Repeated',
    context: { interactions: { iIssue: { outputs: ['item : Ticket'] }, iReceive: { inputs: ['item : Receipt'], guard: 'approved' } } },
  }, 'smart', uml);
  const [, second, target] = projection.document.nodes.filter(n => n.kind === 'action');
  const tx = applyActivityTransaction(projection.document, [
    { type: 'rename-pin', pinId: second.pins[0].id, name: 'invoice' },
    { type: 'set-pin-type', pinId: second.pins[0].id, pinType: 'Receipt' },
    { type: 'create-edge', edge: { id: 'bound', kind: 'object', name: 'sent', constraint: '{limit}',
      source: { nodeId: second.id, pinId: second.pins[0].id }, target: { nodeId: target.id, pinId: target.pins[0].id } } },
  ]);
  expect(tx.ok).toBe(true);
  const changed = { ...projection, structuralEdits: true, document: tx.document };
  const doc = prepare(freshActivity(changed, 'smart', uml));
  expect(input.nodes).toHaveLength(doc.nodes.length);
  return copy(saveActivity(model.serialize(doc), changed));
}

describe('Phase 2C semantic persistence', () => {
  it.each(['smart', 'structured'])('keeps attached and free notes without layout in %s', layout => {
    const saved = start();
    const projection = restoreActivity(saved);
    const second = projection.document.nodes.filter(n => n.kind === 'action')[1];
    const notes = [{ id: 'a', text: 'Second', attachTo: second.id }, { id: 'b', text: 'Free' }];
    const snapshot = saveActivity({ ...saved, notes: notes.map(n => ({ ...n, x: 999 })) }, { ...projection, notes });
    const restored = readActivityPayload(copy(snapshot.activitySemantic), snapshot.meta.source);
    const rebuilt = prepare(freshActivity(restored, layout, uml));
    expect(rebuilt.notes).toMatchObject(notes);
    expect(rebuilt.notes[0].x).not.toBe(999);
    expect(saveActivity(model.serialize(rebuilt), restored).activitySemantic.notes).toEqual(notes);
    snapshot.notes[0].attachTo = saved.nodes[0].id;
    expect(() => restoreActivity(snapshot)).toThrow(/attachment/);
  });

  it.each(['unknown owner', 'duplicate ID', 'invalid text'])('rejects a note with %s', problem => {
    const saved = start();
    const note = { id: 'a', text: 'Free' };
    if (problem === 'unknown owner') note.attachTo = 'missing';
    if (problem === 'invalid text') note.text = 42;
    saved.notes = saved.activitySemantic.notes = problem === 'duplicate ID' ? [note, note] : [note];
    expect(() => restoreActivity(saved)).toThrow(/note/);
  });

  it.each(['smart', 'structured'])('rebuilds a semantic-only copy in %s, preserving the second usage', layout => {
    const saved = start();
    const original = structuredClone(saved);
    const semantic = restoreActivity(saved);
    const before = snapshots.normalized(semantic.document);
    const [a, b] = semantic.document.nodes.filter(n => n.kind === 'action');
    expect(a.occurrence.interactionId).toBe(b.occurrence.interactionId);
    expect(a.occurrence.usageId).not.toBe(b.occurrence.usageId);
    const semanticOnly = copy({ activitySemantic: saved.activitySemantic, source: saved.meta.source });
    const detached = readActivityPayload(semanticOnly.activitySemantic, semanticOnly.source);
    expect(detached).not.toHaveProperty('drawing');
    expect(JSON.stringify(detached.document)).not.toMatch(/"(x|y|width|height|waypoints|manual|sourcePort|targetPort)":/);
    const doc = prepare(freshActivity(detached, layout, uml));
    verifyActivityPreview(doc, detached);
    expect(doc.edges.find(e => e.id === 'bound')).toMatchObject({ from: b.id, sourcePin: b.pins[0].id, name: 'sent', constraint: '{limit}' });
    expect(doc.edges.some(e => e.label === '[approved]')).toBe(true);
    expect(doc.nodes.find(n => n.id === b.id).pins[0]).toMatchObject({ name: 'invoice', type: 'Receipt' });
    expect(doc.nodes.find(n => n.id === a.id).pins[0].type).toBe('Ticket');
    expect(snapshots.normalized(restoreActivity(copy(saveActivity(model.serialize(doc), detached))).document)).toEqual(before);
    const next = edit(detached, doc, { type: 'occurrence-label', nodeId: b.id, value: 'Second issue' });
    const again = restoreActivity(copy(saveActivity(model.serialize(next.doc), next.projection)));
    expect(freshActivity(again, layout, uml).nodes.find(n => n.id === b.id).label).toBe('Second issue');
    expect(saved).toEqual(original);
  });

  it.each(['iWork . 0', '([activityFinal]: iWork . 0)', 'iWork . C'])('preserves the terminal role of %s', source => {
    const { projection, input } = generateActivityProjection({ source, name: 'ends', context: {} }, 'smart', uml);
    const saved = copy(saveActivity(model.serialize(prepare(input)), projection));
    const revived = restoreActivity(saved);
    const expected = source.includes('activityFinal') ? 'activityFinal' : source.endsWith('0') ? 'flowFinal' : 'connector';
    const terminal = revived.document.nodes.find(n => n.kind === expected);
    const drawing = prepare(freshActivity(revived, 'structured', uml));
    expect(drawing.nodes.find(n => n.id === terminal.id).type).toBe(expected);
    expect(drawing.edges.filter(e => e.from === terminal.id)).toHaveLength(0);
    expect(drawing.edges.filter(e => e.to === terminal.id)).toHaveLength(1);
    saved.activitySemantic.bindings = [];
    expect(() => restoreActivity(saved)).toThrow(/binding/);
  });

  it.each([
    ['version', d => d.activitySemantic.version++],
    ['inner version', d => d.activitySemantic.document.version++],
    ['duplicate ID', d => d.activitySemantic.document.nodes.push(d.activitySemantic.document.nodes[0])],
    ['missing endpoint', d => d.activitySemantic.document.edges[0].target.nodeId = 'ghost'],
    ['missing definition', d => d.activitySemantic.document.interactions = []],
    ['unknown field', d => d.activitySemantic.document.unhandled = true],
    ['invalid binding', d => d.activitySemantic.bindings[0].usageId = 'bad'],
    ['duplicate binding', d => d.activitySemantic.bindings.push(d.activitySemantic.bindings[0])],
    ['drawing mismatch', d => d.edges[0].to = 'bad'],
  ])('rejects %s without mutating the open document', (_, corrupt) => {
    const saved = start();
    const current = restoreActivity(saved);
    const before = structuredClone(current);
    const damaged = structuredClone(saved);
    corrupt(damaged);
    expect(() => restoreActivity(damaged)).toThrow();
    expect(current).toEqual(before);
  });

  it('keeps layout-only files usable and a stale snapshot explicitly stale', () => {
    const saved = start();
    const { activitySemantic, ...old } = saved;
    expect(restoreActivity(old)).toBeNull();
    expect(prepare(old).nodes).toHaveLength(old.nodes.length);
    activitySemantic.stale = true;
    const stale = restoreActivity(saved);
    expect(() => freshActivity(stale, 'smart', uml)).toThrow();
    expect(saveActivity(old, stale).activitySemantic.stale).toBe(true);
  });

  it('rejects a broken projection without publishing it', () => {
    const projection = restoreActivity(start());
    const previous = structuredClone(projection);
    expect(() => freshActivity(projection, 'smart', { fromPadModel: () => ({ nodes: [], edges: [] }) })).toThrow();
    expect(projection).toEqual(previous);
  });
});
