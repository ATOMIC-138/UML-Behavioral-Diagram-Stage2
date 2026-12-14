// Owner: A1.
import type { HierarchyNode, HierarchySnapshot } from '../contracts/types';
import { diagnostics, type Result } from '../validation/diagnostics';

export type SourceHierarchyNode = Omit<HierarchyNode, 'parentId' | 'directMemberIds'> & {
  /** Omitted means inference is allowed by policy; null explicitly means root. */
  readonly parentId?: HierarchyNode['parentId'];
  readonly membership:
    | { readonly kind: 'direct'; readonly ids: HierarchyNode['directMemberIds'] }
    | { readonly kind: 'recursive'; readonly ids: HierarchyNode['directMemberIds'] };
};
export type HierarchySource = Omit<HierarchySnapshot, 'nodes'> & {
  readonly nodes: readonly SourceHierarchyNode[];
};

export interface NormalizationInput {
  readonly source: HierarchySource;
  readonly legacyParentInference: 'disabled' | 'strict-membership';
}

export interface NormalizationApi {
  normalize(input: NormalizationInput): Result<HierarchySnapshot>;
}


import { hierarchyQuery } from './index';
import type { EntityId, HierarchyId, MemberId } from '../contracts/types';

const fail = (code: string, message: string, ids: readonly EntityId[]): Result<never> =>
  ({ ok: false, error: diagnostics.error({ code, message, ids, source: 'normalization' }) });
const subset = (a: ReadonlySet<MemberId>, b: ReadonlySet<MemberId>) => [...a].every(id => b.has(id));

/** Explicit parents (including null) are authoritative. Infer only a unique smallest strict superset. */
export const normalizer: NormalizationApi = {
  normalize({ source, legacyParentInference }) {
    const sets = new Map<HierarchyId, Set<MemberId>>();
    for (const node of source.nodes) {
      if (sets.has(node.id)) return fail('DUPLICATE_ID', 'Duplicate hierarchy ID.', [node.id]);
      const ids = new Set(node.membership.ids);
      if (ids.size !== node.membership.ids.length) return fail('INVALID_MEMBERSHIP', 'Repeated membership ID.', [node.id]);
      sets.set(node.id, ids);
    }
    const nodes: HierarchyNode[] = [];
    for (const node of source.nodes) {
      const ids = sets.get(node.id)!;
      let parent = node.parentId;
      if (parent === undefined) {
        parent = null;
        if (legacyParentInference === 'strict-membership' && node.membership.kind === 'recursive' && ids.size) {
          const candidates = source.nodes.filter(other => other.id !== node.id && other.membership.kind === 'recursive' &&
            sets.get(other.id)!.size > ids.size && subset(ids, sets.get(other.id)!));
          const minimal = candidates.filter(a => !candidates.some(b => b !== a && sets.get(b.id)!.size < sets.get(a.id)!.size && subset(sets.get(b.id)!, sets.get(a.id)!)));
          if (minimal.length > 1) return fail('AMBIGUOUS_PARENT', 'Legacy membership has multiple possible parents.', [node.id, ...minimal.map(n => n.id)]);
          parent = minimal[0]?.id ?? null;
        }
      }
      const { membership, ...rest } = node;
      nodes.push({ ...rest, parentId: parent, directMemberIds: [...membership.ids] });
    }
    const provisional = { ...source, nodes };
    const built = hierarchyQuery.build(provisional);
    if (!built.ok) return { ok: false, error: { ...built.error, source: 'normalization' } };
    const byId = new Map(source.nodes.map(n => [n.id, n]));
    // A recursive source owns the entire subtree; subtract descendants' union once.
    const normalized: HierarchyNode[] = [];
    for (const node of nodes) {
      const direct = new Set(node.directMemberIds);
      if (byId.get(node.id)!.membership.kind === 'recursive') {
        const descendants = built.value.descendants(node.id);
        if (!descendants.ok) return descendants;
        for (const child of descendants.value) {
          for (const member of sets.get(child)!) {
            if (!sets.get(node.id)!.has(member)) return fail('INVALID_MEMBERSHIP', 'Child membership lies outside recursive parent.', [node.id, child, member]);
            direct.delete(member);
          }
        }
      }
      normalized.push({ ...node, directMemberIds: [...direct] });
    }
    return { ok: true, value: { ...source, nodes: normalized } };
  },
};
