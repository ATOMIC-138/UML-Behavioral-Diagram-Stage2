import type { HierarchyId, HierarchyNode, HierarchySnapshot, MemberId } from '../contracts/types';
import type { QueryApi } from './queries';
import type { Result } from '../validation/diagnostics';
import { hierarchyQuery } from './index';
import { hierarchyFailure } from './queries';
// Owner: I1.

export type HierarchyOperation =
  | { readonly kind: 'add'; readonly node: HierarchyNode }
  | { readonly kind: 'reparent'; readonly id: HierarchyId; readonly parentId: HierarchyId | null }
  | { readonly kind: 'set-membership'; readonly id: HierarchyId; readonly add: readonly MemberId[]; readonly remove: readonly MemberId[] }
  | { readonly kind: 'ungroup'; readonly id: HierarchyId };

export interface HierarchyProposal {
  readonly base: HierarchySnapshot;
  readonly operations: readonly HierarchyOperation[];
}

export interface MutationApi {
  propose(proposal: HierarchyProposal): Result<HierarchySnapshot>;
}

export interface MutationDependencies {
  readonly queries: QueryApi;
}



export function createMutations({ queries }: MutationDependencies): MutationApi {
  return {
    propose({ base, operations }) {
      let candidate = base;
      let built = queries.build(base);
      for (const op of operations) {
        if (!built.ok) return built;
        const { nodes } = candidate;
        if (op.kind === 'add') {
          candidate = { ...candidate, nodes: [...nodes, op.node] };
        } else {
          const current = built.value.index.nodesById.get(op.id);
          if (!current) return hierarchyFailure('UNKNOWN_ID', 'Unknown hierarchy.', [op.id]);
          if (op.kind === 'ungroup') {
            // Promote immediate children and transfer only the removed level's own members.
            candidate = { ...candidate, nodes: nodes.filter(n => n.id !== op.id).map(n => {
              if (n.parentId === op.id) return { ...n, parentId: current.parentId };
              if (n.id !== current.parentId) return n;
              return { ...n, directMemberIds: [...new Set([...n.directMemberIds, ...current.directMemberIds])] };
            }) };
          } else {
            let next: HierarchyNode;
            if (op.kind === 'reparent') {
              next = { ...current, parentId: op.parentId };
            } else {
              const remove = new Set(op.remove);
              const direct = new Set(current.directMemberIds);
              if (remove.size !== op.remove.length || op.remove.some(m => !direct.has(m)) ||
                  op.add.some(m => remove.has(m))) {
                return hierarchyFailure('INVALID_MEMBERSHIP', 'Invalid direct membership change.', [op.id]);
              }
              next = { ...current, directMemberIds: [...current.directMemberIds.filter(m => !remove.has(m)), ...op.add] };
            }
            candidate = { ...candidate, nodes: nodes.map(n => n.id === op.id ? next : n) };
          }
        }
        // Each subsequent operation sees the previous change, including its new child index.
        built = queries.build(candidate);
      }
      return built.ok ? { ok: true, value: candidate } : built;
    },
  };
}

export const mutations = createMutations({ queries: hierarchyQuery });
