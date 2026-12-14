import { describe, expect, it } from 'vitest';
import { createInteractionCatalog, interactionDraft, INTERACTION_STORAGE_KEY } from '../../src/shared/interactions.js';
import { importExternalGraph, exportDocument, loadSavedDocument } from '../../src/model/serialization';
import { updateEdge } from '../../src/editor/editorActions';
import { computeInitialLayout } from '../../src/sequence/layout/layoutEngine.js';
import { addMessage, updateMessage } from '../../src/sequence/editor/editorState.js';
import { parseImportedJson, serializeLayout } from '../../src/sequence/persistence/storage.js';

const fields = { name: 'authorize', caller: 'client', callee: 'service', operation: 'check', arguments: 'id: string', returnValues: 'approved: bool', guard: 'active', behaviorRef: 'authorization' };
const storage = () => { const map = new Map<string, string>(); return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); } }; };

describe('Task 4 common interaction definitions', () => {
  it('shares one definition across explicit references and restores the catalog', () => {
    const store = storage(); const catalog = createInteractionCatalog(store);
    const id = catalog.create(fields);
    const refs = [{ sharedInteractionId: id }, { sharedInteractionId: id }, { sharedInteractionId: id }];
    catalog.update(id, { ...fields, operation: 'recheck' });
    for (const ref of refs) expect(catalog.get(ref.sharedInteractionId)?.operation).toBe('recheck');
    expect(catalog.list()).toHaveLength(1);
    expect(createInteractionCatalog(store).get(id)).toEqual({ id, ...fields, operation: 'recheck' });
  });
  it('does not equate unrelated interactions with the same name', () => {
    const catalog = createInteractionCatalog();
    expect(catalog.create(fields)).not.toBe(catalog.create(fields));
  });
  it('retains special meanings instead of inferring SMD states as callers or AD lanes as callees', () => {
    expect(interactionDraft('state-machine', { triggers: ['start'], guard: 'ready' })).toMatchObject({ name: 'start', guard: 'ready', caller: '', callee: '' });
    expect(interactionDraft('sequence', { sender: 'a', receiver: 'b', label: 'call(x)' })).toMatchObject({ name: 'call(x)', caller: 'a', callee: 'b', arguments: '' });
    expect(interactionDraft('activity', { label: 'Run' })).toMatchObject({ name: 'Run', guard: '', caller: '' });
  });
  it('imports and exports without silently replacing conflicting IDs', () => {
    const catalog = createInteractionCatalog(); const id = catalog.create(fields);
    const other = createInteractionCatalog(); other.importJson(catalog.exportJson());
    expect(other.get(id)).toEqual(catalog.get(id));
    other.update(id, { ...fields, guard: 'different' });
    expect(() => catalog.importJson(other.exportJson())).toThrow(/Conflicting/);
    expect(catalog.get(id)?.guard).toBe('active');
  });
  it('rejects invalid definitions and does not overwrite corrupt storage', () => {
    const store = storage(); store.setItem(INTERACTION_STORAGE_KEY, 'broken');
    const catalog = createInteractionCatalog(store);
    expect(catalog.getError()).not.toBe('');
    expect(() => catalog.create(fields)).toThrow();
    expect(store.getItem(INTERACTION_STORAGE_KEY)).toBe('broken');
    expect(() => createInteractionCatalog().create({ ...fields, name: ' ' })).toThrow(/name/);
  });
  it('rejects stale edits and isolates returned values', () => {
    const catalog = createInteractionCatalog(); const id = catalog.create(fields);
    const original = catalog.get(id)!;
    catalog.update(id, { ...fields, name: 'updated' }, original);
    expect(() => catalog.update(id, fields, original)).toThrow(/changed/);
    const read = catalog.get(id)!; read.name = 'not saved';
    expect(catalog.get(id)?.name).toBe('updated');
  });
  it('links an SMD transition without changing imported wording, triggers, guard, or geometry; restores and unlinks', () => {
    const original = importExternalGraph({ nodes: [{ id: 's' }, { id: 't' }], edges: [{ id: 'e', source: 's', target: 't', triggers: ['go'], guard: 'ok', effect: 'save', sourceText: 'raw' }] });
    original.edges[0].waypoints = [{ x: 12, y: 34 }];
    const linked = updateEdge(original, 'e', { sharedInteractionId: 'common' });
    expect(linked.edges[0]).toEqual({ ...original.edges[0], sharedInteractionId: 'common' });
    const restored = loadSavedDocument(exportDocument(linked));
    expect(restored.edges[0]).toEqual(linked.edges[0]);
    expect(updateEdge(restored, 'e', { sharedInteractionId: undefined }).edges[0]).toEqual(original.edges[0]);
  });
  it('links an SD message, preserves message type/endpoints/geometry, and restores without layout', () => {
    const model = computeInitialLayout({ diagramId: 'task4', lifelines: ['a','b'], messages: [{ id: 'm', interaction: 'call', sender: 'a', receiver: 'b', type: 'asynchronous', sharedInteractionId: 'common' }] });
    expect(model.messages[0].sharedInteractionId).toBe('common');
    const linked = updateMessage(model, 'm', { sharedInteractionId: 'another' });
    expect(linked.messages[0]).toEqual({ ...model.messages[0], sharedInteractionId: 'another' });
    const restored = parseImportedJson(serializeLayout(linked), () => { throw Error('must not re-layout'); }).model;
    expect(restored.messages).toEqual(linked.messages);
    expect(updateMessage(restored, 'm', { sharedInteractionId: undefined }).messages[0].sharedInteractionId).toBeUndefined();
    expect(addMessage(model, { sender: 'a', receiver: 'b', sharedInteractionId: 'common' }).message.sharedInteractionId).toBe('common');
  });
});
