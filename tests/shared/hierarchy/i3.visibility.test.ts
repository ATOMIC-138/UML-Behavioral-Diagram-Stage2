import { expect, test } from 'vitest';
import { buildHierarchyQueries } from '../../../src/shared/hierarchy/core';
import { navigation } from '../../../src/shared/hierarchy/view/navigation';
import { visibility } from '../../../src/shared/hierarchy/view/visibility';
import type { Result } from '../../../src/shared/hierarchy/validation/diagnostics';
import { diagrams, hierarchyFixture } from './fixtures';

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

test.each(diagrams)('projects %s focus and nested collapse without modifying the snapshot', (diagram) => {
  const { snapshot, ids } = hierarchyFixture(diagram);
  const before = structuredClone(snapshot);
  const queries = value(buildHierarchyQueries(snapshot));
  const state = { currentId: null, selectedId: ids.leaf, expansion: { [ids.middle]: false } };
  const expanded = () => true;
  const collapsed = value(visibility.project(state, queries, expanded));
  expect(collapsed.hierarchyIds).toEqual([ids.outer, ids.middle, ids.sibling]);
  expect(collapsed.memberIds).toEqual([ids.first, ids.loose]);
  expect(visibility.clearHiddenSelection(state, collapsed).selectedId).toBeNull();

  const focused = value(navigation.locate(state, ids.middle, queries));
  const visible = value(visibility.project(focused, queries, expanded));
  expect(visible.hierarchyIds).toEqual([ids.middle, ids.inner]);
  expect(visible.memberIds).toEqual([ids.leaf]);
  expect(visibility.clearHiddenSelection(focused, visible)).toBe(focused);
  expect(snapshot).toEqual(before);
});

test('keeps a shared member visible by any expanded branch and clears stale selection', () => {
  const { snapshot, ids } = hierarchyFixture('sequence');
  const nodes = snapshot.nodes.map(node => node.id === ids.sibling
    ? { ...node, directMemberIds: [ids.leaf] } : node);
  const queries = value(buildHierarchyQueries({ ...snapshot, nodes }));
  const state = { currentId: 'sequence:hierarchy:deleted' as const,
    selectedId: 'sequence:member:deleted' as const, expansion: { [ids.middle]: false } };
  const visible = value(visibility.project(state, queries, () => true));
  expect(visible.memberIds).toContain(ids.leaf);
  expect(visible.hiddenIds).not.toContain(ids.leaf);
  expect(visibility.clearHiddenSelection(state, visible).selectedId).toBeNull();
});
