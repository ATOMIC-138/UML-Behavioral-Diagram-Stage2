import { describe, expect, test } from 'vitest';
import type { HierarchyId, HierarchySnapshot } from '../../../src/shared/hierarchy/contracts/types';
import { buildHierarchyQueries, hierarchyQuery } from '../../../src/shared/hierarchy/core/index';
import type { QueryApi } from '../../../src/shared/hierarchy/core/queries';
import type { Result } from '../../../src/shared/hierarchy/validation/diagnostics';
import { diagrams, hierarchyFixture } from './fixtures';
import { mockNormalization } from './mocks';

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

describe('F1 shared hierarchy index', () => {
  test.each(diagrams)('%s normalized fixture supports all common queries', (diagram) => {
    const { snapshot, ids } = hierarchyFixture(diagram);
    const before = structuredClone(snapshot);
    const index = value(hierarchyQuery.build(snapshot));
    expect(index.index.roots).toEqual([ids.outer]);
    expect(index.index.parentsById.get(ids.inner)).toBe(ids.middle);
    expect(index.index.membershipById.get(ids.leaf)).toEqual([ids.inner]);
    expect(value(index.getHierarchy(ids.inner)).nativeId).toBe('inner');
    expect(value(index.getMember(ids.leaf)).nativeId).toBe('leaf');
    expect(value(index.children(ids.outer))).toEqual([ids.middle, ids.sibling]);
    expect(value(index.parent(ids.outer))).toBeNull();
    expect(value(index.parent(ids.middle))).toBe(ids.outer);
    expect(value(index.ancestors(ids.inner))).toEqual([ids.outer, ids.middle]);
    expect(value(index.ancestors(ids.leaf))).toEqual([ids.outer, ids.middle, ids.inner]);
    expect(value(index.descendants(ids.outer))).toEqual([ids.middle, ids.inner, ids.sibling]);
    expect(value(index.memberIds(ids.sibling, 'recursive'))).toEqual([]);
    expect(value(index.memberIds(ids.outer, 'direct'))).toEqual([ids.first]);
    expect(value(index.memberIds(ids.outer, 'recursive'))).toEqual([ids.first, ids.leaf]);
    expect(value(index.memberships(ids.leaf, 'direct'))).toEqual([ids.inner]);
    expect(value(index.memberships(ids.loose, 'recursive'))).toEqual([]);
    expect(value(index.memberships(ids.leaf, 'recursive'))).toEqual([ids.outer, ids.middle, ids.inner]);
    expect(value(index.depth(ids.outer))).toBe(0);
    expect(value(index.depth(ids.inner))).toBe(2);
    expect(value(index.root(ids.inner))).toBe(ids.outer);
    expect(value(index.path(ids.inner))).toEqual([ids.outer, ids.middle, ids.inner]);
    expect(value(index.commonAncestor(ids.inner, ids.middle))).toBe(ids.middle);
    expect(value(index.commonAncestor(ids.inner, ids.sibling))).toBe(ids.outer);
    expect(value(index.commonAncestor(ids.first, ids.leaf))).toBe(ids.outer);
    expect(value(index.contains(ids.outer, ids.leaf, 'direct'))).toBe(false);
    expect(value(index.contains(ids.outer, ids.leaf, 'recursive'))).toBe(true);
    expect(value(index.contains(ids.outer, ids.inner, 'direct'))).toBe(false);
    expect(value(index.contains(ids.outer, ids.middle, 'direct'))).toBe(true);
    expect(value(index.contains(ids.outer, ids.outer, 'recursive'))).toBe(false);
    expect(value(index.isAncestor(ids.outer, ids.inner))).toBe(true);
    expect(value(index.isDescendant(ids.inner, ids.outer))).toBe(true);
    expect(snapshot).toEqual(before);
  });

  test('supports isolated roots and fully empty snapshots', () => {
    const { snapshot, ids } = hierarchyFixture('activity');
    const empty = value(buildHierarchyQueries({ ...snapshot, nodes: [], members: [] }));
    expect(empty.index.roots).toEqual([]);
    expect(empty.getHierarchy(ids.outer)).toMatchObject({ ok: false, error: { code: 'UNKNOWN_ID', ids: [ids.outer] } });

    const isolated = { ...snapshot.nodes[3], parentId: null };
    const queries = value(buildHierarchyQueries({ ...snapshot, nodes: [snapshot.nodes[0], isolated] }));
    expect(queries.index.roots).toEqual([ids.outer, ids.sibling]);
    expect(value(queries.commonAncestor(ids.outer, ids.sibling))).toBeNull();
    expect(value(queries.root(ids.sibling))).toBe(ids.sibling);
    expect(value(queries.path(ids.sibling))).toEqual([ids.sibling]);
    expect(queries.contains(ids.outer, ids.inner, 'direct')).toMatchObject({ ok: false, error: { code: 'UNKNOWN_ID' } });
    expect(queries.getMember('activity:member:missing')).toMatchObject({ ok: false, error: { code: 'UNKNOWN_ID' } });
  });

  test('shared occurrences keep both direct memberships, without duplicating recursive member lists', () => {
    const { snapshot, ids } = hierarchyFixture('sequence');
    const nodes = snapshot.nodes.map((node) => node.id === ids.sibling ? { ...node, directMemberIds: [ids.leaf] } : node);
    const queries = value(buildHierarchyQueries({ ...snapshot, nodes }));
    expect(value(queries.memberships(ids.leaf, 'direct'))).toEqual([ids.inner, ids.sibling]);
    expect(value(queries.memberIds(ids.outer, 'recursive'))).toEqual([ids.first, ids.leaf]);
    expect(value(queries.commonAncestor(ids.leaf, ids.first))).toBe(ids.outer);

    const repeated = nodes.map((node) => node.id === ids.middle || node.id === ids.sibling
      ? { ...node, directMemberIds: [ids.first], parentId: null }
      : node);
    const ambiguous = value(buildHierarchyQueries({ ...snapshot, nodes: repeated }));
    expect(ambiguous.commonAncestor(ids.first, ids.first)).toMatchObject({ ok: false, error: { code: 'AMBIGUOUS_ANCESTOR' } });
  });

  test('rejects malformed parents, cycles, duplicate IDs and corrupt direct memberships with shared diagnostics', () => {
    const { snapshot, ids } = hierarchyFixture('activity');
    const [outer, middle, ...rest] = snapshot.nodes;
    const cases: readonly [string, HierarchySnapshot][] = [
      ['DUPLICATE_ID', { ...snapshot, nodes: [...snapshot.nodes, outer] }],
      ['DUPLICATE_ID', { ...snapshot, members: [...snapshot.members, snapshot.members[0]] }],
      ['UNKNOWN_PARENT', { ...snapshot, nodes: [{ ...outer, parentId: 'activity:hierarchy:absent' }, middle, ...rest] }],
      ['CYCLE', { ...snapshot, nodes: [{ ...outer, parentId: ids.middle }, middle, ...rest] }],
      ['CYCLE', { ...snapshot, nodes: [{ ...outer, parentId: ids.outer }, middle, ...rest] }],
      ['INVALID_ID', { ...snapshot, nodes: [{ ...outer, id: 'smd:hierarchy:wrong' }, middle, ...rest] }],
      ['UNKNOWN_MEMBER', { ...snapshot, nodes: [{ ...outer, directMemberIds: ['activity:member:absent'] }, middle, ...rest] }],
      ['INVALID_MEMBERSHIP', { ...snapshot, nodes: [{ ...outer, directMemberIds: [ids.first, ids.first] }, middle, ...rest] }],
    ];
    for (const [code, input] of cases) {
      expect(buildHierarchyQueries(input)).toMatchObject({ ok: false, error: { code, source: 'structure', severity: 'error' } });
    }
    const incomplete = { ...snapshot, nodes: [{ ...outer, directMemberIds: undefined }, middle, ...rest] } as unknown as HierarchySnapshot;
    expect(buildHierarchyQueries(incomplete)).toMatchObject({ ok: false, error: { code: 'INVALID_MEMBERSHIP' } });
  });

  test('rebuilding after adding, moving and removing a hierarchy leaves the previous index unchanged', () => {
    const { snapshot, ids } = hierarchyFixture('smd');
    const previous = value(buildHierarchyQueries(snapshot));
    const newId: HierarchyId = 'smd:hierarchy:new';
    const nodes = snapshot.nodes.filter((node) => node.id !== ids.sibling)
      .map((node) => node.id === ids.inner ? { ...node, parentId: newId } : node);
    nodes.push({ id: newId, nativeId: 'new', kind: 'region', parentId: null, directMemberIds: [], metadata: {} });
    const next = value(buildHierarchyQueries({ ...snapshot, revision: '1', nodes }));
    expect(value(previous.root(ids.inner))).toBe(ids.outer);
    expect(value(previous.children(ids.outer))).toEqual([ids.middle, ids.sibling]);
    expect(value(next.root(ids.inner))).toBe(newId);
    expect(value(next.depth(ids.inner))).toBe(1);
    expect(value(next.memberIds(ids.outer, 'recursive'))).toEqual([ids.first]);
    expect(value(next.memberIds(newId, 'recursive'))).toEqual([ids.leaf]);
    expect(next.getHierarchy(ids.sibling).ok).toBe(false);
  });

  test('walks a 20,000-level forest without recursion', () => {
    const { snapshot } = hierarchyFixture('smd');
    const length = 20_000;
    const id = (level: number): HierarchyId => `smd:hierarchy:${level}`;
    const nodes = Array.from({ length }, (_, level) => ({
      id: id(level), nativeId: String(level), parentId: level ? id(level - 1) : null,
      kind: 'region', directMemberIds: [], metadata: {},
    }));
    const queries = value(buildHierarchyQueries({ ...snapshot, nodes }));
    expect(value(queries.depth(id(length - 1)))).toBe(length - 1);
    expect(value(queries.path(id(length - 1)))).toHaveLength(length);
    expect(value(queries.descendants(id(0)))).toHaveLength(length - 1);
    expect(value(queries.commonAncestor(id(100), id(length - 1)))).toBe(id(100));
  });

  test('keeps the Base QueryApi injectable for a consumer of A1 output', () => {
    const { snapshot, ids } = hierarchyFixture('sequence');
    const normalizer = mockNormalization();
    normalizer.normalize.mockReturnValue({ ok: true, value: snapshot });
    const normalized = value(normalizer.normalize({
      legacyParentInference: 'disabled',
      source: { ...snapshot, nodes: snapshot.nodes.map(({ directMemberIds, ...node }) =>
        ({ ...node, membership: { kind: 'direct', ids: directMemberIds } })) },
    }));
    const api: QueryApi = hierarchyQuery;
    const queries = value(api.build(normalized));
    expect(value(queries.depth(ids.inner))).toBe(2);
  });
});
