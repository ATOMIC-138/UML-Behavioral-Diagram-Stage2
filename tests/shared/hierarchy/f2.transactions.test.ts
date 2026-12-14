import { describe, expect, it, vi } from 'vitest';
import { createTransactionApi, type TransactionDependencies } from '../../../src/shared/hierarchy/validation/transactions';
import { buildHierarchyQueries } from '../../../src/shared/hierarchy/core/index';
import type { DiagnosticsApi, Result } from '../../../src/shared/hierarchy/validation/diagnostics';
import { diagrams, hierarchyFixture } from './fixtures';

const diagnostics: DiagnosticsApi = {
  error: d => ({ ...d, severity: 'error' }), warning: d => ({ ...d, severity: 'warning' }),
};
const denied: Result<void> = { ok: false, error: diagnostics.error({ code: 'DENIED', source: 'semantic', message: 'Denied', ids: [] }) };
function setup(diagram: typeof diagrams[number] = 'smd') {
  const { snapshot, ids } = hierarchyFixture(diagram);
  const original = { payload: { label: 'before' } };
  const order: string[] = [];
  const deps: TransactionDependencies<typeof original> = {
    diagnostics,
    mutations: { propose: vi.fn<TransactionDependencies<typeof original>['mutations']['propose']>(({ base, operations }) => {
      order.push('propose');
      let candidate = structuredClone(base);
      for (const op of operations) {
        if (op.kind === 'reparent') candidate = { ...candidate, nodes: candidate.nodes.map(n => n.id === op.id ? { ...n, parentId: op.parentId } : n) };
      }
      return { ok: true, value: candidate };
    }) },
    structure: { validate: vi.fn<TransactionDependencies<typeof original>['structure']['validate']>(candidate => {
      order.push('structure'); const checked = buildHierarchyQueries(candidate);
      return checked.ok ? { ok: true, value: undefined } : checked;
    }) },
    rules: { structurePolicy: { unrelatedMembership: 'disjoint' }, validate: vi.fn<TransactionDependencies<typeof original>['rules']['validate']>(() => {
      order.push('semantic'); return { ok: true, value: undefined };
    }) },
    stage: vi.fn<TransactionDependencies<typeof original>['stage']>(({ draft }) => { order.push('stage'); return { ok: true, value: { ...draft.original, payload: { label: 'after' } } }; }),
  };
  const api = createTransactionApi(deps);
  const begun = api.begin(original, snapshot);
  if (!begun.ok) throw Error(begun.error.message);
  return { api, deps, original, snapshot, ids, order, draft: begun.value };
}

describe('F2 diagram-independent transactions', () => {
  it.each(diagrams)('%s runs mutation, structure, semantic then stage without installing native state', diagram => {
    const t = setup(diagram); const before = JSON.stringify([t.original, t.snapshot]);
    const proposal = t.api.propose(t.draft, { kind: 'reparent', id: t.ids.inner, parentId: t.ids.outer });
    expect(proposal.ok).toBe(true); if (!proposal.ok) return;
    expect(t.order).toEqual([]);
    const checked = t.api.validate(proposal.value); expect(checked.ok).toBe(true);
    expect(t.deps.stage).not.toHaveBeenCalled();
    t.order.length = 0;
    expect(t.api.commit(proposal.value, '0')).toEqual({ ok: true, value: { payload: { label: 'after' } } });
    expect(t.order).toEqual(['propose', 'structure', 'semantic', 'stage']);
    expect(JSON.stringify([t.original, t.snapshot])).toBe(before);
    expect(t.api.commit(proposal.value, '0')).toMatchObject({ error: { code: 'INACTIVE_DRAFT' } });
  });
  it('rejects stale drafts before touching any dependency, retaining a retryable token', () => {
    const t = setup(); expect(t.api.commit(t.draft, '1')).toMatchObject({ error: { code: 'STALE_DRAFT' } });
    expect(t.order).toEqual([]); expect(t.api.commit(t.draft, '0').ok).toBe(true);
  });
  it('rejects cycles structurally before semantic validation or staging', () => {
    const t = setup(); const p = t.api.propose(t.draft, { kind: 'reparent', id: t.ids.outer, parentId: t.ids.inner });
    if (!p.ok) throw Error();
    expect(t.api.commit(p.value, '0')).toMatchObject({ error: { code: 'CYCLE' } });
    expect(t.deps.rules.validate).not.toHaveBeenCalled(); expect(t.deps.stage).not.toHaveBeenCalled();
  });
  it('revalidates on commit even after a successful preview', () => {
    const t = setup(); expect(t.api.validate(t.draft).ok).toBe(true);
    vi.mocked(t.deps.rules.validate).mockReturnValueOnce(denied);
    expect(t.api.commit(t.draft, '0')).toEqual(denied); expect(t.deps.stage).not.toHaveBeenCalled();
    expect(t.api.commit(t.draft, '0').ok).toBe(true);
  });
  it('keeps drafts retryable on staging failure', () => {
    const t = setup(); vi.mocked(t.deps.stage).mockReturnValueOnce(denied as Result<typeof t.original>);
    expect(t.api.commit(t.draft, '0')).toEqual(denied); expect(t.api.commit(t.draft, '0').ok).toBe(true);
  });
  it('reports dependency exceptions without consuming the draft', () => {
    const t = setup(); vi.mocked(t.deps.stage).mockImplementationOnce(() => { throw Error('storage unavailable'); });
    expect(t.api.commit(t.draft, '0')).toMatchObject({ error: { code: 'TRANSACTION_FAILURE' } });
    expect(t.api.commit(t.draft, '0').ok).toBe(true);
  });
  it('cancels without writes and rejects forged or superseded tokens', () => {
    const t = setup(); const p = t.api.propose(t.draft, { kind: 'ungroup', id: t.ids.inner });
    expect(p.ok).toBe(true); if (!p.ok) return;
    expect(t.api.validate(t.draft).ok).toBe(false);
    expect(t.api.validate({ ...p.value }).ok).toBe(false);
    expect(t.api.cancel(p.value)).toBeNull(); expect(t.api.commit(p.value, '0').ok).toBe(false);
    expect(t.order).toEqual([]);
  });
  it('isolates original data, exposed tokens, operation input and validation output', () => {
    const t = setup(); t.original.payload.label = 'changed externally';
    (t.draft.original as typeof t.original).payload.label = 'tampered';
    const op = { kind: 'reparent' as const, id: t.ids.inner, parentId: t.ids.outer };
    const p = t.api.propose(t.draft, op); if (!p.ok) throw Error(); op.parentId = t.ids.inner;
    const preview = t.api.validate(p.value); if (!preview.ok) throw Error();
    expect(preview.value.draft.original.payload.label).toBe('before');
    expect(preview.value.snapshot.nodes.find(n => n.id === t.ids.inner)?.parentId).toBe(t.ids.outer);
    (preview.value.draft.original as typeof t.original).payload.label = 'bad preview';
    expect(t.api.commit(p.value, '0').ok).toBe(true);
  });
  it.each(['revision', 'documentKey', 'diagram'] as const)('rejects candidate %s changes', key => {
    const t = setup(); vi.mocked(t.deps.mutations.propose).mockReturnValueOnce({ ok: true,
      value: { ...t.snapshot, [key]: key === 'diagram' ? 'activity' : 'other' } });
    expect(t.api.commit(t.draft, '0')).toMatchObject({ error: { code: 'CANDIDATE_IDENTITY' } });
    expect(t.deps.stage).not.toHaveBeenCalled();
  });
  it('forwards mutation errors and aggregates warnings from every successful step', () => {
    const t = setup(); vi.mocked(t.deps.mutations.propose).mockReturnValueOnce(denied as Result<typeof t.snapshot>);
    expect(t.api.validate(t.draft)).toEqual(denied);
    const warning = diagnostics.warning({ code: 'LIMIT', source: 'semantic', message: 'Limit', ids: [] });
    vi.mocked(t.deps.rules.validate).mockReturnValueOnce({ ok: true, value: undefined, warnings: [warning] });
    expect(t.api.commit(t.draft, '0')).toMatchObject({ ok: true, warnings: [warning] });
  });
  it('does not let an impure dependency contaminate the source or private base', () => {
    const t = setup(); vi.mocked(t.deps.rules.validate).mockImplementationOnce((original, base, candidate) => {
      (original as typeof t.original).payload.label = 'bad';
      (base.metadata as Record<string, unknown>).bad = true;
      (candidate.nodes as unknown[]).length = 0;
      return { ok: true, value: undefined };
    });
    const checked = t.api.validate(t.draft); expect(checked.ok && checked.value.snapshot.nodes).toHaveLength(4);
    expect(t.original.payload.label).toBe('before'); expect(t.snapshot.metadata).not.toHaveProperty('bad');
  });
});
