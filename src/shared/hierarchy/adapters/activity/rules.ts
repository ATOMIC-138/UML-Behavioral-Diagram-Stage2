// Owner: I2.
import type { SemanticRules } from '../../validation/transactions';
import { activitySnapshot, type ActivityDocument } from './model';

export type ActivityRules = SemanticRules<ActivityDocument>;

import type { HierarchyId } from '../../contracts/types';
import { hierarchyQuery } from '../../core';
import { defaultDiagnostics, structure } from '../../validation/structure';
import type { DiagnosticsApi, Result } from '../../validation/diagnostics';

type NativeCheck = (doc: ActivityDocument, ids: string[], entry: string) =>
  { ok: true } | { ok: false; message: string; code: string };

const policy = { unrelatedMembership: 'disjoint' } as const;

// Use the same native control-flow analysis for transaction drafts and the editor.
export function createActivityRules(check: NativeCheck, diagnostics: DiagnosticsApi = defaultDiagnostics): ActivityRules {
  return {
    structurePolicy: policy,
    validate(original, base, candidate) {
      if (candidate.diagram !== 'activity' || base.diagram !== 'activity' || base.documentKey !== candidate.documentKey)
        return { ok: false, error: diagnostics.error({ source: 'semantic', code: 'activity:WRONG_DOCUMENT',
          message: 'Expected the same activity document.', ids: [] }) };
      const built = hierarchyQuery.build(candidate);
      if (!built.ok) return built;
      const members = built.value.index.membersById;
      for (const node of candidate.nodes) {
        const result = built.value.memberIds(node.id, 'recursive');
        if (!result.ok) return result;
        const ids = result.value.map(id => members.get(id)!.nativeId);
        const entry = node.metadata.entryNode;
        const checked = typeof entry === 'string' ? check(original, ids, entry)
          : { ok: false as const, code: 'INVALID_ENTRY', message: 'Missing activity entry.' };
        if (!checked.ok) return { ok: false, error: diagnostics.error({
          source: 'semantic', code: 'activity:' + checked.code, message: checked.message, ids: [node.id],
        }) };
      }
      return { ok: true, value: undefined };
    },
  };
}

const hid = (id: string): HierarchyId => `activity:hierarchy:${id}`;

// Native memberNodes are inclusive. Check child scope before projecting to direct IDs.
export function validateNative(doc: ActivityDocument, check: NativeCheck): Result<void> {
  const records = doc.hierarchies ?? [];
  const fail = (code: string, message: string, ids: HierarchyId[] = []): Result<void> =>
    ({ ok: false, error: defaultDiagnostics.error({ code, message, source: 'structure', ids }) });
  if (!Array.isArray(records) || records.some(h => !h || typeof h.id !== 'string' || !h.id ||
      !Array.isArray(h.memberNodes) || h.memberNodes.some((id: unknown) => typeof id !== 'string') ||
      (h.parentId != null && typeof h.parentId !== 'string')))
    return fail('INVALID_RECORD', 'Invalid hierarchy records.');
  const all = new Map(records.map(h => [h.id, new Set(h.memberNodes)]));
  for (const h of records) {
    if (all.get(h.id)!.size !== h.memberNodes.length) return fail('INVALID_MEMBERSHIP', 'Duplicate member node.', [hid(h.id)]);
    if (h.parentId != null && all.has(h.parentId) && h.memberNodes.some((id: string) => !all.get(h.parentId!)!.has(id)))
      return fail('PARENT_BOUNDARY', 'Cannot cross the parent boundary.', [hid(h.id),hid(h.parentId)]);
  }
  const normalized = activitySnapshot(doc, 'native-validation', 'current');
  if (!normalized.ok) return normalized;
  const snapshot = normalized.value;
  const result = structure.validate(snapshot, policy);
  if (!result.ok) return result;
  return createActivityRules(check).validate(doc, snapshot, snapshot);
}
