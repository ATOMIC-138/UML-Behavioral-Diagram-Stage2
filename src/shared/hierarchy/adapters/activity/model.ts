import { normalizer, type NormalizationInput } from '../../core/normalization';
import type { Result } from '../../validation/diagnostics';
import type { HierarchyId, MemberId, HierarchySnapshot } from '../../contracts/types';
import { buildHierarchyQueries } from '../../core';
import { hierarchyFailure } from '../../core/queries';
import { mutations, type HierarchyOperation } from '../../core/mutations';
// Owner: I1. Minimal structural type for objects produced by the classic JS engine.

export interface ActivityHierarchyRecord {
  readonly id: string;
  readonly parentId?: string | null;
  readonly entryNode: string;
  readonly memberNodes: readonly string[];
  readonly childIds?: readonly string[];
  readonly boundaryControlFlows?: readonly unknown[];
  readonly boundaryObjectFlows?: readonly unknown[];
  readonly interface?: Readonly<Record<string, unknown>>;
  readonly [nativeField: string]: unknown;
}

export interface ActivityDocument {
  readonly nodes: readonly Readonly<{ id: string; [nativeField: string]: unknown }>[];
  readonly edges: readonly Readonly<{ id: string; from: string; to: string; [nativeField: string]: unknown }>[];
  readonly hierarchies?: readonly ActivityHierarchyRecord[];
  readonly [nativeField: string]: unknown;
}

export interface ActivityModelAdapter {
  read(document: ActivityDocument, documentKey: string, revision: string): Result<NormalizationInput>;
}



const hierarchy = (id: string): HierarchyId => `activity:hierarchy:${id}`;
const member = (id: string): MemberId => `activity:member:${id}`;

export const activityModelAdapter: ActivityModelAdapter = {
  read(document, documentKey, revision) {
    const records = document.hierarchies ?? [];
    return { ok: true, value: {
      legacyParentInference: 'disabled',
      source: {
        diagram: 'activity', documentKey, revision, metadata: { document },
        capabilities: {
          create: ['rooted', 'enclosing', 'nested'], reparent: true, editMembership: true,
          ungroup: true, deleteNativeMember: false, nativeCollapse: false, nativeNavigation: false,
        },
        members: document.nodes.map(n => ({
          id: member(n.id), nativeId: n.id, kind: String(n.type ?? 'node'), metadata: n,
        })),
        nodes: records.map(h => ({
          id: hierarchy(h.id), nativeId: h.id, kind: 'subactivity', metadata: h,
          parentId: h.parentId == null ? null : hierarchy(h.parentId),
          membership: { kind: 'recursive', ids: h.memberNodes.map(member) },
        })),
      },
    } };
  },
};

// A1 normalization now serves native AD as well as SD. No native write-back changes.
export function activitySnapshot(document: ActivityDocument, key: string, revision: string): Result<HierarchySnapshot> {
  const input = activityModelAdapter.read(document, key, revision);
  return input.ok ? normalizer.normalize(input.value) : input;
}

type ActivityEdit =
  | { kind: 'create' | 'accept'; record: ActivityHierarchyRecord }
  | { kind: 'remove'; id: string };

function changeMembers(ops: HierarchyOperation[], id: HierarchyId, before: readonly MemberId[], after: Set<MemberId>) {
  const old = new Set(before);
  const add = [...after].filter(m => !old.has(m));
  const remove = before.filter(m => !after.has(m));
  if (add.length || remove.length) ops.push({ kind: 'set-membership', id, add, remove });
}

// Called after native entry/flow checks. Return detached records for refresh before installation.
export function stageActivityEdit(document: ActivityDocument, edit: ActivityEdit): Result<ActivityHierarchyRecord[]> {
  const snapshot = activitySnapshot(document, 'active', 'draft');
  if (!snapshot.ok) return snapshot;
  const base = snapshot.value;
  const built = buildHierarchyQueries(base);
  if (!built.ok) return built;
  const index = built.value.index;
  const ops: HierarchyOperation[] = [];
  if (edit.kind === 'remove') {
    ops.push({ kind: 'ungroup', id: hierarchy(edit.id) });
  } else {
    const h = edit.record;
    const id = hierarchy(h.id);
    const parentId = h.parentId == null ? null : hierarchy(h.parentId);
    const old = index.nodesById.get(id);
    const direct = new Set(h.memberNodes.map(member));
    const moves: HierarchyOperation[] = [];
    for (const child of h.childIds ?? []) {
      const childId = hierarchy(child);
      const members = built.value.memberIds(childId, 'recursive');
      if (!members.ok) return members;
      for (const m of members.value) direct.delete(m);
      if (index.nodesById.get(childId)?.parentId !== id) moves.push({ kind: 'reparent', id: childId, parentId: id });
    }
    if (edit.kind === 'create') {
      ops.push({ kind: 'add', node: { id, parentId, nativeId: h.id, kind: 'subactivity',
        directMemberIds: [...direct], metadata: h } });
    } else {
      if (!old) return hierarchyFailure('UNKNOWN_ID', 'Missing subactivity.', [id]);
      changeMembers(ops, id, old.directMemberIds, direct);
    }
    ops.push(...moves);
    // Members leaving a nested activity stay in its enclosing activity.
    const parent = parentId && index.nodesById.get(parentId);
    if (parent) {
      const remaining = new Set([...parent.directMemberIds, ...(old?.directMemberIds ?? [])]);
      for (const m of direct) remaining.delete(m);
      changeMembers(ops, parent.id, parent.directMemberIds, remaining);
    }
  }
  const proposal = mutations.propose({ base, operations: ops });
  if (!proposal.ok) return proposal;
  const result = buildHierarchyQueries(proposal.value);
  if (!result.ok) return result;
  const q = result.value;
  const records = [];
  for (const n of proposal.value.nodes) {
    const original = edit.kind !== 'remove' && edit.record.id === n.nativeId ? edit.record : n.metadata as ActivityHierarchyRecord;
    const members = q.memberIds(n.id, 'recursive');
    if (!members.ok) return members;
    const actual = new Set(members.value);
    if (actual.size !== original.memberNodes.length || original.memberNodes.some(m => !actual.has(member(m)))) {
      return hierarchyFailure('INVALID_MEMBERSHIP', 'Inconsistent subactivity scope.', [n.id]);
    }
    records.push({ ...original, memberNodes: [...original.memberNodes],
      parentId: n.parentId === null ? null : q.index.nodesById.get(n.parentId)!.nativeId,
      childIds: (q.index.childrenById.get(n.id) ?? []).map(c => q.index.nodesById.get(c)!.nativeId) });
  }
  return { ok: true, value: records };
}
