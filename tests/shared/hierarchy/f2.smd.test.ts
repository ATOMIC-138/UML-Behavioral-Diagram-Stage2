import { describe, expect, it, vi } from 'vitest';
import { createHierarchyModel } from '../../../src/model/hierarchy';
import { regionValidation } from '../../../src/model/regionValidation';
import { createHierarchyFromMenu } from '../../../src/editor/hierarchyCreation';
import { createMembershipSessionApi } from '../../../src/editor/membershipSession';
import { commitSmdHierarchyChange, createSmdRules } from '../../../src/shared/hierarchy/adapters/smd/rules';
import { structure } from '../../../src/shared/hierarchy/validation/structure';
import { hierarchyFixture } from './fixtures';
import { linear, nested, sideEntry, alternatives } from '../../fixtures/hierarchy';
import type { HierarchyResult } from '../../../src/types/hierarchy';
import type { StateMachineDocument } from '../../../src/types/graph';

const model = createHierarchyModel(regionValidation);
const sessions = createMembershipSessionApi(model, regionValidation);
function value<T>(result: HierarchyResult<T>): T {
  if (!result.ok) throw Error(result.error.message);
  return result.value;
}
function rooted(doc = linear()) {
  return value(createHierarchyFromMenu(doc, { kind: 'rooted', stateId: doc.nodes[0].id }, model));
}

describe('F2 native SMD transactions', () => {
  it('creates rooted, enclosing and nested regions without altering original states or transitions', () => {
    const original = linear(); const before = JSON.stringify(original);
    const root = rooted(original);
    const enclosed = value(createHierarchyFromMenu(root.doc, { kind: 'enclosing', regionId: root.regionId }, model));
    const inside = value(createHierarchyFromMenu(enclosed.doc, { kind: 'nested', regionId: root.regionId }, model));
    expect(inside.doc.regions).toHaveLength(3);
    expect(value(model.get(inside.doc, inside.regionId)).memberStateIds).toEqual(original.nodes.map(n => n.id));
    expect(inside.doc.regions.find(r => r.id === root.regionId)?.parentId).toBe(enclosed.regionId);
    expect(inside.doc.regions.find(r => r.id === inside.regionId)?.parentId).toBe(root.regionId);
    expect(inside.doc.edges).toEqual(original.edges); expect(JSON.stringify(original)).toBe(before);
  });
  it('modifies a draft, marks PA pending once accepted, preserves fields and retains original for history', () => {
    const created = rooted();
    const original: StateMachineDocument = { ...created.doc, metadata: {
      ...created.doc.metadata, custom: { keep: true }, task2Hierarchy: {
        entryByRegionId: { [created.regionId]: 'S1' }, paStatus: 'synchronized',
      },
    } };
    const before = JSON.stringify(original);
    const begun = value(sessions.begin(original, created.regionId));
    const changed = value(sessions.toggle(original, begun, 'S5'));
    expect(JSON.stringify(original)).toBe(before);
    const accepted = value(sessions.accept(original, changed));
    expect(accepted.doc.metadata?.task2Hierarchy).toMatchObject({ paStatus: 'pending' });
    expect(accepted.doc.metadata?.custom).toEqual({ keep: true });
    expect(accepted.doc.edges).toEqual(original.edges);
    expect(accepted.doc.nodes.find(n => n.id === 'S5')?.regionId).toBeNull();
    expect(JSON.stringify(original)).toBe(before);
    // Host-owned undo/redo installs whole immutable documents, including entries and PA.
    const history = [original, accepted.doc];
    expect(value(model.get(history[0], created.regionId)).memberStateIds).toContain('S5');
    expect(value(model.get(history[1], created.regionId)).memberStateIds).not.toContain('S5');
    const restored = value(model.load(value(model.save(history[1]))));
    expect(restored.metadata?.task2Hierarchy).toEqual(accepted.doc.metadata?.task2Hierarchy);
    expect(restored.edges).toEqual(accepted.doc.edges);
  });
  it('keeps interior states fixed and allows removing, replacing and restoring an entry', () => {
    const { doc, regionId } = rooted(); const begun = value(sessions.begin(doc, regionId));
    expect(sessions.eligibility(doc, begun).get('S3')).toBe('fixed');
    expect(sessions.toggle(doc, begun, 'S3').ok).toBe(false);
    const changed = value(sessions.toggle(doc, begun, 'S1'));
    expect(changed.proposed.entryStateId).toBe('S2');
    const restored = value(sessions.toggle(doc, changed, 'S1'));
    expect(restored.proposed.entryStateId).toBe('S1');
    expect(value(sessions.accept(doc, restored)).doc.edges).toEqual(doc.edges);
  });
  it('rejects cancel, unknown and stale operations without model pollution', () => {
    const { doc, regionId } = rooted(); const before = JSON.stringify(doc);
    const begun = value(sessions.begin(doc, regionId));
    const changed = value(sessions.toggle(doc, begun, 'S5'));
    expect(sessions.toggle(doc, begun, 'missing')).toMatchObject({ error: { code: 'UNKNOWN_ID' } });
    expect(sessions.reject(changed)).toBeNull();
    expect(sessions.accept(doc, changed)).toMatchObject({ error: { code: 'STALE_SESSION' } });
    expect(sessions.accept({ ...doc }, changed)).toMatchObject({ error: { code: 'STALE_SESSION' } });
    expect(JSON.stringify(doc)).toBe(before);
  });
  it('rejects same-reference document mutation as stale', () => {
    const { doc, regionId } = rooted(); const begun = value(sessions.begin(doc, regionId));
    doc.edges[0].label = 'external change';
    expect(sessions.accept(doc, begun)).toMatchObject({ error: { code: 'STALE_SESSION' } });
    expect(sessions.toggle(doc, begun, 'S5')).toMatchObject({ error: { code: 'STALE_SESSION' } });
  });
  it('retains invalid branching drafts for repair while refusing accept', () => {
    const { doc, regionId } = rooted(alternatives());
    const begun = value(sessions.begin(doc, regionId));
    const changed = value(sessions.toggle(doc, begun, 'R'));
    expect(changed.diagnostics[0].code).toBe('DISCONNECTED');
    expect(sessions.accept(doc, changed).ok).toBe(false);
    expect(sessions.accept(doc, value(sessions.toggle(doc, changed, 'R'))).ok).toBe(true);
  });
  it('rejects new side entries and unknown selection IDs', () => {
    const doc = sideEntry(); const created = rooted(doc);
    const begun = value(sessions.begin(created.doc, created.regionId));
    expect(sessions.toggle(created.doc, begun, 'S2').ok).toBe(false);
    expect(createHierarchyFromMenu(doc, { kind: 'rooted', stateId: 'missing' }, model).ok).toBe(false);
  });
  it('preserves nested child regions as fixed units and parent boundaries', () => {
    const doc = nested(); const begun = value(sessions.begin(doc, 'outer'));
    expect(sessions.toggle(doc, begun, 'S2').ok).toBe(false);
    const inner = value(sessions.begin(doc, 'inner'));
    expect(sessions.toggle(doc, inner, 'S4').ok).toBe(false);
    expect(sessions.accept(doc, begun).ok).toBe(true);
  });
  it('isolates and reports a native writer that mutates its input then throws', () => {
    const { doc, regionId } = rooted(); const before = JSON.stringify(doc);
    const api = createMembershipSessionApi({ get: model.get, update(input) {
      input.nodes.length = 0;
      throw Error('writer failed');
    } }, regionValidation);
    const session = value(api.begin(doc, regionId));
    expect(api.accept(doc, session)).toMatchObject({ error: { code: 'STORAGE_ERROR' } });
    expect(JSON.stringify(doc)).toBe(before);
  });
  it('isolates creation failures from an impure native writer', () => {
    const doc = linear(); const before = JSON.stringify(doc);
    const result = createHierarchyFromMenu(doc, { kind: 'rooted', stateId: 'S1' }, { create(input) {
      input.nodes.length = 0;
      throw Error('creation failed');
    } });
    expect(result).toMatchObject({ error: { code: 'STORAGE_ERROR' } });
    expect(JSON.stringify(doc)).toBe(before);
  });
  it('rejects forged native proposals that change states or transition labels', () => {
    const created = rooted();
    for (const doc of [
      { ...created.doc, nodes: created.doc.nodes.slice(1) },
      { ...created.doc, edges: created.doc.edges.map(e => ({ ...e, label: 'changed' })) },
    ]) expect(commitSmdHierarchyChange(created.doc, { ...created, doc }).ok).toBe(false);
  });
  it('stops before checking SMD semantics when the shared structure validator rejects a proposal', () => {
    const original = linear();
    const change = rooted(original);
    const before = structuredClone(original);
    const semantic = vi.fn(regionValidation.validate);
    const guard = vi.spyOn(structure, 'validate').mockReturnValueOnce({ ok: false, error: {
      code: 'PARTIAL_OVERLAP', severity: 'error', source: 'structure',
      message: 'Unrelated hierarchies overlap.', ids: [],
    } });
    try {
      expect(commitSmdHierarchyChange(original, change, { validate: semantic })).toMatchObject({
        ok: false, error: { message: 'Unrelated hierarchies overlap.' },
      });
      expect(guard).toHaveBeenCalledWith(expect.anything(), { unrelatedMembership: 'disjoint' });
      expect(semantic).not.toHaveBeenCalled();
      expect(original).toEqual(before);
    } finally {
      guard.mockRestore();
    }
  });
  it('rejects moving orthogonal lanes or splitting their member sets', () => {
    const doc = nested(); doc.regions[1].role = 'orthogonal-region';
    const moved = { ...doc, regions: doc.regions.map(r => r.id === 'inner' ? { ...r, parentId: null } : r) };
    expect(commitSmdHierarchyChange(doc, { doc: moved, regionId: 'inner' }).ok).toBe(false);
    const split = { ...doc, nodes: doc.nodes.map(n => n.id === 'S3' ? { ...n, regionId: 'outer' } : n) };
    expect(commitSmdHierarchyChange(doc, { doc: split, regionId: 'outer' }).ok).toBe(false);
  });
  it('does not impose F&O single-entry rules on unmanaged UML composites', () => {
    const doc = nested(); delete doc.metadata;
    doc.regions[0].role = 'composite'; doc.regions[1].role = 'orthogonal-region';
    const { snapshot } = hierarchyFixture('smd');
    expect(createSmdRules(doc).validate(doc, snapshot, snapshot).ok).toBe(true);
  });
});
