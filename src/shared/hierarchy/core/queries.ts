// Owner: F1.
import type { EntityId, HierarchyId, HierarchyMember, HierarchyNode, HierarchySnapshot, MemberId } from '../contracts/types';
import type { Diagnostic, Result } from '../validation/diagnostics';

export interface HierarchyIndex {
  readonly nodesById: ReadonlyMap<HierarchyId, HierarchyNode>;
  readonly membersById: ReadonlyMap<MemberId, HierarchyMember>;
  readonly roots: readonly HierarchyId[];
  readonly childrenById: ReadonlyMap<HierarchyId, readonly HierarchyId[]>;
  readonly membershipById: ReadonlyMap<MemberId, readonly HierarchyId[]>;
}

export interface HierarchyQueries {
  readonly index: HierarchyIndex;
  parent(id: HierarchyId): Result<HierarchyId | null>;
  children(id: HierarchyId): Result<readonly HierarchyId[]>;
  memberIds(id: HierarchyId, scope: 'direct' | 'recursive'): Result<readonly MemberId[]>;
  ancestors(id: EntityId): Result<readonly HierarchyId[]>;
  descendants(id: HierarchyId): Result<readonly HierarchyId[]>;
  depth(id: HierarchyId): Result<number>;
  commonAncestor(left: EntityId, right: EntityId): Result<HierarchyId | null>;
  contains(container: HierarchyId, target: EntityId, scope: 'direct' | 'recursive'): Result<boolean>;
}

export interface QueryApi {
  build(snapshot: HierarchySnapshot): Result<HierarchyQueries>;
}


export interface PreparedHierarchyIndex extends HierarchyIndex {
  readonly parentsById: ReadonlyMap<HierarchyId, HierarchyId | null>;
  readonly depthsById: ReadonlyMap<HierarchyId, number>;
}

export interface IndexedHierarchyQueries extends HierarchyQueries {
  readonly index: PreparedHierarchyIndex;
  getHierarchy(id: HierarchyId): Result<HierarchyNode>;
  getMember(id: MemberId): Result<HierarchyMember>;
  memberships(id: MemberId, scope: 'direct' | 'recursive'): Result<readonly HierarchyId[]>;
  path(id: HierarchyId): Result<readonly HierarchyId[]>;
  root(id: HierarchyId): Result<HierarchyId>;
  isAncestor(ancestor: HierarchyId, descendant: HierarchyId): Result<boolean>;
  isDescendant(descendant: HierarchyId, ancestor: HierarchyId): Result<boolean>;
}

export interface ForestRanges {
  readonly preorder: readonly HierarchyId[];
  readonly positions: ReadonlyMap<HierarchyId, number>;
  readonly ends: ReadonlyMap<HierarchyId, number>;
  readonly rootById: ReadonlyMap<HierarchyId, HierarchyId>;
}

export function hierarchyFailure(
  code: string, message: string, ids: readonly EntityId[], nativeIds?: Diagnostic['nativeIds'],
): Result<never> {
  return { ok: false, error: { code, message, ids, ...(nativeIds && { nativeIds }), source: 'structure', severity: 'error' } };
}

function unknown(id: EntityId): Result<never> {
  return hierarchyFailure('UNKNOWN_ID', 'Unknown hierarchy or element ID.', [id]);
}

function success<T>(value: T): Result<T> {
  return { ok: true, value };
}

const empty: readonly never[] = Object.freeze([]);

export function makeHierarchyQueries(index: PreparedHierarchyIndex, ranges: ForestRanges): IndexedHierarchyQueries {
  function chain(start: HierarchyId | null): HierarchyId[] {
    const ids: HierarchyId[] = [];
    for (let current = start; current !== null; current = index.parentsById.get(current)!) ids.push(current);
    return ids.reverse();
  }

  function ancestors(id: EntityId): Result<readonly HierarchyId[]> {
    const parent = index.parentsById.get(id as HierarchyId);
    if (parent !== undefined) return success(chain(parent));
    if (!index.membersById.has(id as MemberId)) return unknown(id);
    const owners = index.membershipById.get(id as MemberId) ?? empty;
    if (owners.length <= 1) return success(chain(owners[0] ?? null));
    const found = new Set<HierarchyId>();
    for (const owner of owners) {
      for (let current: HierarchyId | null = owner; current !== null && !found.has(current); current = index.parentsById.get(current)!) {
        found.add(current);
      }
    }
    return success([...found].sort((a, b) => index.depthsById.get(a)! - index.depthsById.get(b)!
      || ranges.positions.get(a)! - ranges.positions.get(b)!));
  }

  function strictlyInside(container: HierarchyId, target: HierarchyId): boolean {
    const position = ranges.positions.get(target)!;
    return position > ranges.positions.get(container)! && position < ranges.ends.get(container)!;
  }

  function contains(container: HierarchyId, target: EntityId, scope: 'direct' | 'recursive'): Result<boolean> {
    if (!index.nodesById.has(container)) return unknown(container);
    const parent = index.parentsById.get(target as HierarchyId);
    if (parent !== undefined) return success(scope === 'direct'
      ? parent === container : strictlyInside(container, target as HierarchyId));
    if (!index.membersById.has(target as MemberId)) return unknown(target);
    const owners = index.membershipById.get(target as MemberId) ?? empty;
    return success(scope === 'direct' ? owners.includes(container)
      : owners.some((owner) => owner === container || strictlyInside(container, owner)));
  }

  function commonAncestor(left: EntityId, right: EntityId): Result<HierarchyId | null> {
    const leftRoot = ranges.rootById.get(left as HierarchyId);
    const rightRoot = ranges.rootById.get(right as HierarchyId);
    if (leftRoot !== undefined && rightRoot !== undefined) {
      if (leftRoot !== rightRoot) return success(null);
      let a = left as HierarchyId;
      let b = right as HierarchyId;
      let aDepth = index.depthsById.get(a)!;
      let bDepth = index.depthsById.get(b)!;
      while (a !== b) {
        if (aDepth >= bDepth) {
          a = index.parentsById.get(a)!;
          aDepth--;
        } else {
          b = index.parentsById.get(b)!;
          bDepth--;
        }
      }
      return success(a);
    }
    const leftAncestors = ancestors(left);
    if (!leftAncestors.ok) return leftAncestors;
    const rightAncestors = ancestors(right);
    if (!rightAncestors.ok) return rightAncestors;
    const leftSet = new Set(leftAncestors.value);
    if (index.nodesById.has(left as HierarchyId)) leftSet.add(left as HierarchyId);
    const rightCandidates = index.nodesById.has(right as HierarchyId)
      ? [...rightAncestors.value, right as HierarchyId] : rightAncestors.value;
    let lowestDepth = -1;
    let deepest: HierarchyId[] = [];
    for (const id of rightCandidates) {
      if (!leftSet.has(id)) continue;
      const depth = index.depthsById.get(id)!;
      if (depth > lowestDepth) {
        lowestDepth = depth;
        deepest = [id];
      } else if (depth === lowestDepth) deepest.push(id);
    }
    if (deepest.length > 1) {
      return hierarchyFailure('AMBIGUOUS_ANCESTOR', 'The entities share several equally deep containers.', [left, right, ...deepest]);
    }
    return success(deepest[0] ?? null);
  }

  return {
    index,
    getHierarchy(id) {
      const node = index.nodesById.get(id);
      return node ? success(node) : unknown(id);
    },
    getMember(id) {
      const member = index.membersById.get(id);
      return member ? success(member) : unknown(id);
    },
    parent(id) {
      const value = index.parentsById.get(id);
      return value === undefined ? unknown(id) : success(value);
    },
    children(id) {
      return index.nodesById.has(id) ? success(index.childrenById.get(id) ?? empty) : unknown(id);
    },
    memberIds(id, scope) {
      const node = index.nodesById.get(id);
      if (!node) return unknown(id);
      if (scope === 'direct') return success(node.directMemberIds);
      const result = new Set<MemberId>();
      const end = ranges.ends.get(id)!;
      for (let i = ranges.positions.get(id)!; i < end; i++) {
        for (const member of index.nodesById.get(ranges.preorder[i])!.directMemberIds) result.add(member);
      }
      return success([...result]);
    },
    memberships(id, scope) {
      if (!index.membersById.has(id)) return unknown(id);
      return scope === 'direct' ? success(index.membershipById.get(id) ?? empty) : ancestors(id);
    },
    ancestors,
    descendants(id) {
      const position = ranges.positions.get(id);
      return position === undefined ? unknown(id) : success(ranges.preorder.slice(position + 1, ranges.ends.get(id)!));
    },
    depth(id) {
      const value = index.depthsById.get(id);
      return value === undefined ? unknown(id) : success(value);
    },
    path(id) {
      return index.nodesById.has(id) ? success(chain(id)) : unknown(id);
    },
    root(id) {
      const idOfRoot = ranges.rootById.get(id);
      return idOfRoot === undefined ? unknown(id) : success(idOfRoot);
    },
    commonAncestor,
    contains,
    isAncestor(ancestor, descendant) {
      return contains(ancestor, descendant, 'recursive');
    },
    isDescendant(descendant, ancestor) {
      return contains(ancestor, descendant, 'recursive');
    },
  };
}
