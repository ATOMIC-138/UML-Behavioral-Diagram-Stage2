// Owner: F2. Native graph rules remain specialized; transaction orchestration is shared.
import type { StateMachineDocument } from '../../../../types/graph';
import type { HierarchyChange, HierarchyResult, RegionValidationApi } from '../../../../types/hierarchy';
import { regionValidation } from '../../../../model/regionValidation';
import { readHierarchyMetadata } from '../../../../model/hierarchyMetadata';
import type { HierarchySnapshot } from '../../contracts/types';
import { diagnostics, type Diagnostic, type Result } from '../../validation/diagnostics';
import { structure } from '../../validation/structure';
import { createTransactionApi, type SemanticRules } from '../../validation/transactions';
import { indexSmdHierarchy, smdHierarchyId, smdMemberId } from './model';

export type SmdRules = SemanticRules<StateMachineDocument>;
function failure(code: string, message: string, ids: Diagnostic['ids'] = []): Result<never> {
  return { ok: false, error: diagnostics.error({ code, message, ids, source: 'semantic' }) };
}

/** Candidate native data is required: snapshots alone cannot establish SMD semantics. */
export function createSmdRules(
  candidate: Readonly<StateMachineDocument>,
  validation: Pick<RegionValidationApi, 'validate'> = regionValidation,
  membershipRules?: SmdRules,
): SmdRules {
  return {
    structurePolicy: { unrelatedMembership: 'disjoint' },
    validate(original, base, snapshot) {
      if (base.diagram !== 'smd' || snapshot.diagram !== 'smd') return failure('smd:WRONG_DIAGRAM', 'Expected SMD snapshots.');
      // Hierarchy edits must not delete states, change transitions or rewrite state semantics.
      const states = (doc: Readonly<StateMachineDocument>) => doc.nodes.map(({ regionId: _owner, ...node }) => node);
      if (JSON.stringify(original.edges) !== JSON.stringify(candidate.edges) ||
          JSON.stringify(states(original)) !== JSON.stringify(states(candidate))) {
        return failure('smd:NATIVE_GRAPH_CHANGED', 'A hierarchy edit must preserve native states and transitions.');
      }
      const indexed = indexSmdHierarchy(candidate);
      if (!indexed.ok) return indexed;
      const prior = indexSmdHierarchy(original);
      if (!prior.ok) return prior;
      for (const region of original.regions) {
        if (region.role !== 'orthogonal-region') continue;
        const next = candidate.regions.find(r => r.id === region.id);
        const oldMembers = prior.value.memberIds(smdHierarchyId(region.id), 'recursive');
        const newMembers = next && indexed.value.memberIds(smdHierarchyId(region.id), 'recursive');
        if (!next || next.parentId !== region.parentId || !oldMembers.ok || !newMembers || !newMembers.ok ||
            JSON.stringify(oldMembers.value) !== JSON.stringify(newMembers.value)) {
          return failure('smd:ORTHOGONAL_BOUNDARY', 'Orthogonal lanes and their membership must stay with the owning composite.', [smdHierarchyId(region.id)]);
        }
      }
      if (membershipRules) return membershipRules.validate(original, base, snapshot);
      // Only explicitly managed F&O regions have a single-entry contract. Legacy UML
      // composite states are deliberately not coerced into submachine semantics.
      const entries = readHierarchyMetadata(candidate)?.entryByRegionId ?? {};
      for (const [id, entryStateId] of Object.entries(entries)) {
        const region = candidate.regions.find(r => r.id === id);
        if (!region) return failure('smd:UNKNOWN_REGION', 'Entry references an unknown region.', [smdHierarchyId(id)]);
        const members = indexed.value.memberIds(smdHierarchyId(id), 'recursive');
        if (!members.ok) return members;
        const memberStateIds = members.value.map(id => indexed.value.index.membersById.get(id)!.nativeId);
        const checked = validation.validate(candidate, { regionId: id, parentId: region.parentId }, { entryStateId, memberStateIds });
        if (!checked.result.ok) {
          const error = checked.result.error;
          return failure(`smd:${error.code}`, error.message, [
            ...(error.regionIds ?? []).map(smdHierarchyId), ...(error.stateIds ?? []).map(smdMemberId),
          ]);
        }
      }
      return { ok: true, value: undefined };
    },
  };
}

/** Validate the immutable SMD proposal before the host installs it.
 * The native writer prepares geometry and metadata before this transaction.
 */
export function commitSmdHierarchyChange(
  original: StateMachineDocument, change: HierarchyChange,
  validation: Pick<RegionValidationApi, 'validate'> = regionValidation,
  semantic?: SmdRules,
): HierarchyResult<HierarchyChange> {
  const base = indexSmdHierarchy(original);
  if (!base.ok) return legacyFailure(base.error);
  const projected = indexSmdHierarchy(change.doc);
  if (!projected.ok) return legacyFailure(projected.error);
  const snapshot = (indexed: typeof base.value): HierarchySnapshot => ({
    diagram: 'smd', documentKey: 'smd-document', revision: 'current',
    nodes: [...indexed.index.nodesById.values()], members: [...indexed.index.membersById.values()],
    capabilities: { create: ['rooted', 'enclosing', 'nested'], reparent: false, editMembership: true,
      ungroup: true, deleteNativeMember: false, nativeCollapse: true, nativeNavigation: false }, metadata: {},
  });
  const transaction = createTransactionApi<StateMachineDocument>({
    diagnostics,
    // Native model already produced this proposal; do not duplicate its mutations.
    mutations: { propose: () => ({ ok: true, value: snapshot(projected.value) }) },
    structure,
    rules: createSmdRules(change.doc, validation, semantic),
    stage: () => ({ ok: true, value: change.doc }),
  });
  const begun = transaction.begin(original, snapshot(base.value));
  if (!begun.ok) return legacyFailure(begun.error);
  const committed = transaction.commit(begun.value, 'current');
  return committed.ok ? { ok: true, value: { ...change, doc: committed.value } } : legacyFailure(committed.error);
}
function legacyFailure(error: Diagnostic): HierarchyResult<never> {
  return { ok: false, error: { code: 'COMPLEX_REGION', message: error.message } };
}
