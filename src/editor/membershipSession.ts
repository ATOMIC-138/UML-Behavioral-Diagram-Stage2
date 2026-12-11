import type { StateMachineDocument } from '../types/graph';
import type {
  HierarchyDiagnostic, HierarchyModelApi, HierarchyResult, MembershipProposal,
  MembershipSession, MembershipSessionApi, RegionValidationApi, StateEligibility,
} from '../types/hierarchy';

const failure = (code: HierarchyDiagnostic['code'], message: string): HierarchyResult<never> =>
  ({ ok: false, error: { code, message } });

/** F3 only: F2 owns graph legality; F1 owns model changes and persistence.
 * O3 saves the accepted document before applying it and clearing the session.
 */
export function createMembershipSessionApi(
  model: Pick<HierarchyModelApi, 'get' | 'update'>,
  validation: Pick<RegionValidationApi, 'validate'>,
): MembershipSessionApi {
  function scope(doc: StateMachineDocument, session: MembershipSession) {
    return { regionId: session.regionId,
      parentId: doc.regions.find(r => r.id === session.regionId)?.parentId ?? null };
  }

  function check(doc: StateMachineDocument, session: MembershipSession, proposed: MembershipProposal) {
    const context = scope(doc, session);
    let checked = validation.validate(doc, context, proposed);
    // Prefer the current entry, then let F2 establish a unique replacement.
    if (!checked.result.ok && proposed.entryStateId !== null) {
      const inferred = validation.validate(doc, context, { ...proposed, entryStateId: null });
      if (inferred.result.ok) checked = inferred;
    }
    return checked;
  }

  function trial(doc: StateMachineDocument, session: MembershipSession, stateId: string) {
    const included = session.proposed.memberStateIds.includes(stateId);
    const members = included
      ? session.proposed.memberStateIds.filter(id => id !== stateId)
      : [...session.proposed.memberStateIds, stateId];
    const entry = session.proposed.entryStateId;
    const proposed: MembershipProposal = {
      entryStateId: entry !== null && members.includes(entry) ? entry : null,
      memberStateIds: members,
    };
    const checked = check(doc, session, proposed);
    // The branching-root special case is retained for correction, never committed.
    const disconnectedRootRemoval = included && stateId === entry && members.length > 0
      && !checked.result.ok && checked.result.error.code === 'DISCONNECTED';
    return { checked, proposed, allowed: checked.result.ok || disconnectedRootRemoval };
  }

  return {
    begin(doc, regionId) {
      const region = model.get(doc, regionId);
      if (!region.ok) return region;
      const original = { entryStateId: region.value.entryStateId,
        memberStateIds: [...region.value.memberStateIds] };
      const checked = validation.validate(doc, { regionId, parentId: region.value.parentId }, original);
      if (!checked.result.ok) return checked.result;
      return { ok: true, value: { baseDocument: doc, regionId, original,
        proposed: { ...original, memberStateIds: [...original.memberStateIds] },
        diagnostics: checked.result.diagnostics ?? [] } };
    },
    toggle(doc, session, stateId) {
      if (doc !== session.baseDocument) return failure('STALE_SESSION', 'The document changed; restart modification.');
      if (!doc.nodes.some(n => n.id === stateId)) return failure('UNKNOWN_ID', `Unknown state: ${stateId}`);
      const candidate = trial(doc, session, stateId);
      if (!candidate.allowed) return candidate.checked.result.ok
        ? failure('INVALID_MEMBERSHIP', 'State cannot be toggled.') : candidate.checked.result;
      const result = candidate.checked.result;
      return { ok: true, value: { ...session,
        proposed: result.ok
          ? { ...result.value, memberStateIds: [...result.value.memberStateIds] }
          : candidate.proposed,
        diagnostics: result.ok ? result.diagnostics ?? [] : [result.error],
      } };
    },
    eligibility(doc, session) {
      const states = new Map<string, StateEligibility>();
      for (const node of doc.nodes) {
        const included = session.proposed.memberStateIds.includes(node.id);
        const allowed = doc === session.baseDocument && trial(doc, session, node.id).allowed;
        states.set(node.id, included ? allowed ? 'removable' : 'fixed' : allowed ? 'addable' : 'unavailable');
      }
      return states;
    },
    accept(doc, session) {
      if (doc !== session.baseDocument) return failure('STALE_SESSION', 'The document changed; restart modification.');
      const checked = check(doc, session, session.proposed);
      if (!checked.result.ok) return checked.result;
      // F1 updates geometry, boundary connections and PA pending metadata together.
      // Do not mutate session: save failures must preserve a retryable proposal.
      return model.update(doc, session.regionId, checked.result.value);
    },
    reject(_session) { return null; },
  };
}
