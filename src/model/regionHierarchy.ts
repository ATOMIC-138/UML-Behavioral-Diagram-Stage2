import { indexSmdHierarchy, smdHierarchyId, smdMemberId, smdNativeRegionId } from '../shared/hierarchy/adapters/smd/model';
import type { HierarchyId } from '../shared/hierarchy/contracts/types';
import type { StateMachineDocument } from '../types/graph';

/** Semantically, a transition to a composite targets its containing scope. */
export function indexEndpointRegions(doc: StateMachineDocument) {
  const indexed = indexSmdHierarchy(doc);
  const chains = new Map<string, readonly HierarchyId[]>();
  function ancestors(id: string): readonly HierarchyId[] {
    const cached = chains.get(id);
    if (cached) return cached;
    // A malformed drawing is still editable and UML diagnostics are non-blocking.
    if (!indexed.ok) return [];
    const queries = indexed.value;
    const region = smdHierarchyId(id);
    const result = queries.ancestors(queries.index.nodesById.has(region) ? region : smdMemberId(id));
    const chain = result.ok ? result.value : [];
    chains.set(id, chain);
    return chain;
  }
  return {
    chain(id: string) {
      return ancestors(id).map(smdNativeRegionId);
    },
    common(left: string, right: string) {
      const a = ancestors(left).at(-1);
      const b = ancestors(right).at(-1);
      if (!a || !b || !indexed.ok) return null;
      const result = indexed.value.commonAncestor(a, b);
      return result.ok && result.value !== null ? smdNativeRegionId(result.value) : null;
    },
  };
}
