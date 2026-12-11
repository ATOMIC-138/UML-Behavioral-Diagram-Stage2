import { describe, expect, it, vi } from 'vitest';
import { createMembershipSessionApi } from '../../src/editor/membershipSession';
import { alternatives, linear, nested, parallelJoin, sideEntry } from '../fixtures/hierarchy';
import type { Membership, RegionValidationApi, HierarchyModelApi } from '../../src/types/hierarchy';

// An independent, intentionally small F2 test double, not a production validator.
const validate: RegionValidationApi['validate'] = (doc, scope, p) => {
  const ids = new Set(p.memberStateIds);
  const fail = (code: 'DISCONNECTED' | 'INVALID_MEMBERSHIP' | 'SIDE_ENTRY' | 'PARENT_BOUNDARY') =>
    ({ entryCandidates: [], result: { ok: false as const, error: { code, message: code } } });
  if (!ids.size) return fail('INVALID_MEMBERSHIP');
  if (scope.parentId && [...ids].some(id => doc.nodes.find(n => n.id === id)?.regionId !== scope.parentId))
    return fail('PARENT_BOUNDARY');
  const candidates = [...ids].filter(root => {
    const seen = new Set([root]);
    for (let size = -1; size !== seen.size;) {
      size = seen.size;
      for (const e of doc.edges) if (seen.has(e.source) && ids.has(e.target)) seen.add(e.target);
    }
    return seen.size === ids.size;
  });
  if (!candidates.length) return fail('DISCONNECTED');
  const legal = candidates.filter(root => doc.edges.every(e => !ids.has(e.target) || ids.has(e.source) || e.target === root));
  const entry = p.entryStateId ?? (legal.length === 1 ? legal[0] : null);
  if (!entry || !legal.includes(entry)) return fail('SIDE_ENTRY');
  return { entryCandidates: legal, result: { ok: true, value: { entryStateId: entry, memberStateIds: [...ids] } } };
};
function setup(doc = linear(), members = doc.nodes.map(n => n.id), entry = members[0]) {
  const update = vi.fn<HierarchyModelApi['update']>((d, regionId, membership) => ({ ok: true, value: {
    regionId, doc: { ...d, metadata: { ...d.metadata, task2Hierarchy: { entryByRegionId: { edit: membership.entryStateId }, paStatus: 'pending' } } },
  } }));
  const get = vi.fn<HierarchyModelApi['get']>(() => ({ ok: true, value: {
    id: 'edit', parentId: null, childRegionIds: [], incomingTransitionIds: [], outgoingTransitionIds: [],
    entryStateId: entry, memberStateIds: members,
  } }));
  const api = createMembershipSessionApi({ get, update }, { validate });
  const begun = api.begin(doc, 'edit');
  if (!begun.ok) throw Error(begun.error.message);
  let session = begun.value;
  return { api, doc, update, get, get session() { return session; }, click(id: string) {
    const r = api.toggle(doc, session, id); if (!r.ok) throw Error(r.error.message); session = r.value; return session;
  } };
}
describe('F3 membership sessions', () => {
  it('recomputes bottom eligibility for successive removal and restoration', () => {
    const t = setup(); const before = JSON.stringify(t.doc);
    expect(t.api.eligibility(t.doc, t.session).get('S3')).toBe('fixed');
    t.click('S5');
    expect(t.api.eligibility(t.doc, t.session).get('S4')).toBe('removable');
    expect(t.api.eligibility(t.doc, t.session).get('S5')).toBe('addable');
    t.click('S4'); expect(t.api.eligibility(t.doc, t.session).get('S5')).toBe('unavailable');
    t.click('S4'); t.click('S5');
    expect(new Set(t.session.proposed.memberStateIds)).toEqual(new Set(t.session.original.memberStateIds));
    expect(JSON.stringify(t.doc)).toBe(before); expect(t.update).not.toHaveBeenCalled();
  });
  it('moves and restores the entry while preserving the original snapshot', () => {
    const t = setup(); t.click('S1'); t.click('S2');
    expect(t.session.proposed.entryStateId).toBe('S3');
    t.click('S2'); expect(t.session.proposed.entryStateId).toBe('S2');
    t.click('S1'); expect(t.session.proposed.entryStateId).toBe('S1');
    expect(t.session.original.entryStateId).toBe('S1');
  });
  it('rejects empty, unknown, illegal and stale operations', () => {
    const t = setup(linear(), ['S1']);
    expect(t.api.toggle(t.doc, t.session, 'S1').ok).toBe(false);
    expect(t.api.toggle(t.doc, t.session, 'missing').ok).toBe(false);
    expect(t.api.toggle(t.doc, t.session, 'S5').ok).toBe(false);
    const other = { ...t.doc };
    expect(t.api.toggle(other, t.session, 'S2')).toMatchObject({ error: { code: 'STALE_SESSION' } });
    expect(t.api.accept(other, t.session)).toMatchObject({ error: { code: 'STALE_SESSION' } });
    expect([...t.api.eligibility(other, t.session).values()]).not.toContain('addable');
  });
  it('retains disconnected branch proposals, blocks accept, and allows repair', () => {
    const t = setup(alternatives(), ['R', 'A', 'B']); t.click('R');
    expect(t.session.diagnostics[0].code).toBe('DISCONNECTED');
    expect(t.api.accept(t.doc, t.session).ok).toBe(false); expect(t.update).not.toHaveBeenCalled();
    t.click('R'); expect(t.api.accept(t.doc, t.session).ok).toBe(true);
  });
  it('delegates side entry and parallel join restrictions to F2', () => {
    for (const [doc, members, blocked] of [[sideEntry(), ['S1'], 'S2'], [parallelJoin(), ['A'], 'Join']] as const) {
      const t = setup(doc, [...members]);
      expect(t.api.eligibility(doc, t.session).get(blocked)).toBe('unavailable');
    }
  });
  it('passes nested region scope to F2 without implementing hierarchy rules', () => {
    const doc = nested(); const spy = vi.fn(validate);
    const model = { get: () => ({ ok: true as const, value: { id: 'inner', parentId: 'outer', childRegionIds: [], incomingTransitionIds: [], outgoingTransitionIds: [], entryStateId: 'S1', memberStateIds: ['S1'] } }), update: vi.fn() };
    const api = createMembershipSessionApi(model, { validate: spy });
    const begun = api.begin(doc, 'inner'); expect(begun.ok).toBe(true);
    if (begun.ok) expect(api.toggle(doc, begun.value, 'S4').ok).toBe(false);
    expect(spy).toHaveBeenCalledWith(doc, { regionId: 'inner', parentId: 'outer' }, expect.anything());
  });
  it('accepts through F1, preserves retry on failure, and rejects without writes', () => {
    const t = setup(); t.click('S5'); const snapshot = JSON.stringify(t.session);
    t.update.mockReturnValueOnce({ ok: false, error: { code: 'STORAGE_ERROR', message: 'failed' } });
    expect(t.api.accept(t.doc, t.session).ok).toBe(false);
    expect(JSON.stringify(t.session)).toBe(snapshot);
    expect(t.api.accept(t.doc, t.session).ok).toBe(true);
    expect(t.update).toHaveBeenLastCalledWith(t.doc, 'edit', t.session.proposed as Membership);
    const calls = t.update.mock.calls.length;
    expect(t.api.reject(t.session)).toBeNull(); expect(t.update).toHaveBeenCalledTimes(calls);
  });
  it('revalidates at accept rather than trusting saved diagnostics', () => {
    const t = setup();
    const invalid = { ...t.session, proposed: { entryStateId: 'S1', memberStateIds: ['S1', 'S5'] }, diagnostics: [] };
    expect(t.api.accept(t.doc, invalid).ok).toBe(false); expect(t.update).not.toHaveBeenCalled();
  });
});
