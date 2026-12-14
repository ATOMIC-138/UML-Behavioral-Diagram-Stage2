import type { HierarchyId, HierarchyMember, HierarchyNode, HierarchySnapshot, MemberId } from '../contracts/types';
import type { Result } from '../validation/diagnostics';
import { hierarchyFailure, makeHierarchyQueries, type IndexedHierarchyQueries, type PreparedHierarchyIndex, type QueryApi } from './queries';

const empty: readonly never[] = Object.freeze([]);

function append<Key, Value>(index: Map<Key, Value[]>, id: Key, value: Value): void {
  const existing = index.get(id);
  if (existing) existing.push(value);
  else index.set(id, [value]);
}

function freezeLists<Key, Value>(map: Map<Key, Value[]>): void {
  for (const list of map.values()) Object.freeze(list);
}

/** Build from a normalized snapshot. Rebuild after a structural revision. */
export function buildHierarchyQueries(snapshot: HierarchySnapshot): Result<IndexedHierarchyQueries> {
  const nodesById = new Map<HierarchyId, HierarchyNode>();
  const membersById = new Map<MemberId, HierarchyMember>();
  const parentsById = new Map<HierarchyId, HierarchyId | null>();
  const childrenById = new Map<HierarchyId, HierarchyId[]>();
  const membershipById = new Map<MemberId, HierarchyId[]>();
  const roots: HierarchyId[] = [];
  const memberPrefix = `${snapshot.diagram}:member:`;
  const hierarchyPrefix = `${snapshot.diagram}:hierarchy:`;
  for (const member of snapshot.members) {
    const { id } = member;
    if (typeof id !== 'string' || !id.startsWith(memberPrefix) || id.length === memberPrefix.length) {
      return hierarchyFailure('INVALID_ID', 'Expected a diagram-scoped member ID.', [], [member.nativeId]);
    }
    if (membersById.has(id)) return hierarchyFailure('DUPLICATE_ID', 'Duplicate hierarchy member ID.', [id]);
    membersById.set(id, { ...member });
  }
  for (const node of snapshot.nodes) {
    const { id, parentId, directMemberIds } = node;
    if (typeof id !== 'string' || !id.startsWith(hierarchyPrefix) || id.length === hierarchyPrefix.length) {
      return hierarchyFailure('INVALID_ID', 'Expected a diagram-scoped hierarchy ID.', [], [node.nativeId]);
    }
    if (nodesById.has(id)) return hierarchyFailure('DUPLICATE_ID', 'Duplicate hierarchy ID.', [id]);
    if (!Array.isArray(directMemberIds as unknown)) {
      return hierarchyFailure('INVALID_MEMBERSHIP', 'Expected a direct membership list.', [id]);
    }
    const seen = new Set<MemberId>();
    for (const memberId of directMemberIds) {
      if (typeof memberId !== 'string') return hierarchyFailure('INVALID_MEMBERSHIP', 'Expected a member ID.', [id]);
      if (!membersById.has(memberId)) {
        return hierarchyFailure('UNKNOWN_MEMBER', 'Membership points to an unknown element.', [id, memberId]);
      }
      if (seen.has(memberId)) {
        return hierarchyFailure('INVALID_MEMBERSHIP', 'Direct membership repeats an element.', [id, memberId]);
      }
      seen.add(memberId);
      append(membershipById, memberId, id);
    }
    nodesById.set(id, { ...node, directMemberIds: directMemberIds.length ? Object.freeze([...directMemberIds]) : empty });
    parentsById.set(id, parentId);
    if (parentId === null) roots.push(id);
    else append(childrenById, parentId, id);
  }
  for (const { id, parentId } of nodesById.values()) {
    if (parentId !== null && !nodesById.has(parentId)) {
      return hierarchyFailure('UNKNOWN_PARENT', 'Hierarchy points to an unknown parent.',
        parentId === undefined ? [id] : [id, parentId]);
    }
  }

  // DFS preorder makes each subtree a contiguous range. It also builds depth and
  // roots in one pass, without recursion or a separate ancestry walk per node.
  const preorder: HierarchyId[] = [];
  const positions = new Map<HierarchyId, number>();
  const ends = new Map<HierarchyId, number>();
  const depthsById = new Map<HierarchyId, number>();
  const rootById = new Map<HierarchyId, HierarchyId>();
  const pending = [...roots].reverse();
  while (pending.length) {
    const id = pending.pop()!;
    const parent = parentsById.get(id)!;
    depthsById.set(id, parent === null ? 0 : depthsById.get(parent)! + 1);
    rootById.set(id, parent === null ? id : rootById.get(parent)!);
    positions.set(id, preorder.length);
    preorder.push(id);
    const children = childrenById.get(id) ?? empty;
    for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]);
  }
  if (preorder.length !== nodesById.size) {
    // With all parent references resolved, a component without a root must cycle.
    let id = [...nodesById.keys()].find((key) => !positions.has(key))!;
    const trail: HierarchyId[] = [];
    const visited = new Map<HierarchyId, number>();
    while (!visited.has(id)) {
      visited.set(id, trail.length);
      trail.push(id);
      id = parentsById.get(id)!;
    }
    return hierarchyFailure('CYCLE', 'The hierarchy contains a parent cycle.', trail.slice(visited.get(id)!));
  }
  for (let i = preorder.length - 1; i >= 0; i--) {
    const id = preorder[i];
    const lastChild = childrenById.get(id)?.at(-1);
    ends.set(id, lastChild === undefined ? i + 1 : ends.get(lastChild)!);
  }
  freezeLists(childrenById);
  freezeLists(membershipById);

  const index: PreparedHierarchyIndex = {
    nodesById, membersById, parentsById, childrenById, membershipById, depthsById, roots: Object.freeze(roots),
  };
  return {
    ok: true,
    value: makeHierarchyQueries(index, { preorder, positions, ends, rootById }),
  };
}


export const hierarchyQuery = { build: buildHierarchyQueries } satisfies QueryApi;
