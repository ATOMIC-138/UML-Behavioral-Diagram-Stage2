// Owner: F2.
import type { HierarchyOperation, MutationApi } from '../core/mutations';
import type { HierarchySnapshot } from '../contracts/types';
import type { DiagnosticsApi, Result, WarningDiagnostic } from './diagnostics';
import type { StructureApi, StructurePolicy } from './structure';

export interface SemanticRules<Native> {
  readonly structurePolicy: StructurePolicy;
  validate(original: Readonly<Native>, base: HierarchySnapshot, candidate: HierarchySnapshot): Result<void>;
}
export interface TransactionDraft<Native> {
  readonly original: Readonly<Native>;
  readonly base: HierarchySnapshot;
  readonly operations: readonly HierarchyOperation[];
}
export interface TransactionCandidate<Native> {
  readonly draft: TransactionDraft<Native>;
  readonly snapshot: HierarchySnapshot;
}
export interface TransactionDependencies<Native> {
  readonly mutations: MutationApi;
  readonly structure: StructureApi;
  readonly diagnostics: DiagnosticsApi;
  readonly rules: SemanticRules<Native>;
  /** Prepare a replacement only; the host owns history, persistence and revision. */
  readonly stage: (candidate: TransactionCandidate<Native>) => Result<Native>;
}
export interface TransactionApi<Native> {
  begin(original: Readonly<Native>, base: HierarchySnapshot): Result<TransactionDraft<Native>>;
  propose(draft: TransactionDraft<Native>, operation: HierarchyOperation): Result<TransactionDraft<Native>>;
  validate(draft: TransactionDraft<Native>): Result<TransactionCandidate<Native>>;
  commit(draft: TransactionDraft<Native>, currentRevision: string): Result<Native>;
  cancel(draft: TransactionDraft<Native>): null;
}

/** JSON documents and normalized snapshots must never alias caller-owned drafts. */
function copy<T>(value: T): T { return structuredClone(value); }

/** One validation/commit pipeline for every diagram; no editor or storage writes. */
export function createTransactionApi<Native>(deps: TransactionDependencies<Native>): TransactionApi<Native> {
  // Private records prevent forged, edited, cancelled or already committed tokens.
  const active = new WeakMap<TransactionDraft<Native>, TransactionDraft<Native>>();
  const fail = (code: string, message: string): Result<never> => ({ ok: false,
    error: deps.diagnostics.error({ code, source: 'transaction', message, ids: [] }) });
  function token(record: TransactionDraft<Native>): TransactionDraft<Native> {
    const visible = copy(record);
    active.set(visible, record);
    return visible;
  }
  function validate(draft: TransactionDraft<Native>): Result<TransactionCandidate<Native>> {
    const record = active.get(draft);
    if (!record) return fail('INACTIVE_DRAFT', 'Begin a new transaction; this draft is no longer active.');
    const proposal = deps.mutations.propose(copy({ base: record.base, operations: record.operations }));
    if (!proposal.ok) return proposal;
    const candidate = proposal.value;
    if (candidate.diagram !== record.base.diagram || candidate.documentKey !== record.base.documentKey ||
        candidate.revision !== record.base.revision) {
      return fail('CANDIDATE_IDENTITY', 'A proposal must preserve diagram, document identity and revision.');
    }
    const structure = deps.structure.validate(copy(candidate), deps.rules.structurePolicy);
    if (!structure.ok) return structure;
    const semantic = deps.rules.validate(copy(record.original), copy(record.base), copy(candidate));
    if (!semantic.ok) return semantic;
    const warnings: WarningDiagnostic[] = [...(proposal.warnings ?? []), ...(structure.warnings ?? []), ...(semantic.warnings ?? [])];
    return { ok: true, value: { draft: copy(record), snapshot: copy(candidate) },
      ...(warnings.length ? { warnings } : {}) };
  }
  const api: TransactionApi<Native> = {
    begin(original, base) {
      return { ok: true, value: token({ original: copy(original), base: copy(base), operations: [] }) };
    },
    propose(draft, operation) {
      const record = active.get(draft);
      if (!record) return fail('INACTIVE_DRAFT', 'The draft is no longer active.');
      // Replacing the token prevents accidentally committing an older proposal.
      const next = token({ ...record, operations: [...record.operations, copy(operation)] });
      active.delete(draft);
      return { ok: true, value: next };
    },
    validate,
    commit(draft, currentRevision) {
      const record = active.get(draft);
      if (!record) return fail('INACTIVE_DRAFT', 'The draft is no longer active.');
      if (record.base.revision !== currentRevision) return fail('STALE_DRAFT', 'The document changed; restart the transaction.');
      const checked = validate(draft);
      if (!checked.ok) return checked;
      const staged = deps.stage(checked.value);
      if (!staged.ok) return staged; // Keep retryable after validation or staging failure.
      active.delete(draft);
      const warnings = [...(checked.warnings ?? []), ...(staged.warnings ?? [])];
      return { ok: true, value: staged.value, ...(warnings.length ? { warnings } : {}) };
    },
    cancel(draft) { active.delete(draft); return null; },
  };
  function guarded<T>(operation: () => Result<T>): Result<T> {
    try { return operation(); }
    catch (cause) {
      return fail('TRANSACTION_FAILURE', cause instanceof Error ? cause.message : String(cause));
    }
  }
  return {
    begin: (original, base) => guarded(() => api.begin(original, base)),
    propose: (draft, operation) => guarded(() => api.propose(draft, operation)),
    validate: draft => guarded(() => api.validate(draft)),
    commit: (draft, revision) => guarded(() => api.commit(draft, revision)),
    cancel: api.cancel,
  };
}
