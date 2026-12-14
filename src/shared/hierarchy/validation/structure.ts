// Owner: I2.
import type { HierarchySnapshot } from '../contracts/types';
import { diagnostics as sharedDiagnostics, type DiagnosticsApi, type Result } from './diagnostics';

export interface StructurePolicy {
  readonly unrelatedMembership: 'allow' | 'forbid-partial-overlap' | 'disjoint';
}

export interface StructureApi {
  validate(candidate: HierarchySnapshot, policy: StructurePolicy): Result<void>;
}

export interface StructureDependencies {
  readonly diagnostics: DiagnosticsApi;
}

import { hierarchyQuery } from '../core';
import type { HierarchyId, MemberId } from '../contracts/types';

export const defaultDiagnostics: DiagnosticsApi = sharedDiagnostics;

export function createStructure({ diagnostics }: StructureDependencies): StructureApi {
  return {
    validate(candidate, { unrelatedMembership }) {
      // Reuse F1 for scoped IDs, duplicates, dangling references and parent cycles.
      const built = hierarchyQuery.build(candidate);
      if (!built.ok) return { ok: false, error: diagnostics.error(built.error) };
      const success = { ok: true, value: undefined } as const;
      if (unrelatedMembership === 'allow') return success;
      const index = built.value;
      // Single direct ownership makes overlap between unrelated subtrees impossible.
      if (unrelatedMembership === 'disjoint' &&
          [...index.index.membershipById.values()].every(owners => owners.length === 1)) return success;
      const scopes = new Map<HierarchyId | null, Map<MemberId, HierarchyId>>();
      const previous = new Map<HierarchyId, Set<MemberId>>();
      for (const node of candidate.nodes) {
        const result = index.memberIds(node.id, 'recursive');
        if (!result.ok) return result;
        const current = new Set(result.value);
        const reject = (other: HierarchyId, member: MemberId) => ({
          ok: false as const, error: diagnostics.error({
            source: 'structure', code: 'PARTIAL_OVERLAP', message: 'Unrelated hierarchies overlap.',
            ids: [other, node.id, member],
          }),
        });
        if (unrelatedMembership === 'disjoint') {
          // Any unrelated overlap also appears in two sibling subtrees.
          const owners = scopes.get(node.parentId) ?? new Map<MemberId, HierarchyId>();
          scopes.set(node.parentId, owners);
          for (const id of current) {
            const other = owners.get(id);
            if (other) return reject(other, id);
            owners.set(id, node.id);
          }
        } else {
          // Nested sets and equal sets are legal. Check every pair, including cousins.
          for (const [other, members] of previous) {
            let shared: MemberId | undefined;
            let count = 0;
            for (const id of current) if (members.has(id)) { shared = id; count++; }
            if (shared && count < members.size && count < current.size) return reject(other, shared);
          }
          previous.set(node.id, current);
        }
      }
      return success;
    },
  };
}

export const structure = createStructure({ diagnostics: defaultDiagnostics });
