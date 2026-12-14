import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';
import { publishActivityHierarchyBridge } from '../../../src/shared/hierarchy/adapters/activity/bridge';


test('a classic script can read the bridge without an ESM import', () => {
  const window = {};
  publishActivityHierarchyBridge(window);
  const first = window.AFIActivityHierarchy;
  const result = runInNewContext('window.AFIActivityHierarchy.protocolVersion + ":" + window.AFIActivityHierarchy.status', { window });
  expect(result).toBe('1:ready');
  expect(typeof first.stageEdit).toBe('function');
  expect(typeof first.validate).toBe('function');
  expect(typeof first.projectView).toBe('function');
  expect(Object.isFrozen(first)).toBe(true);
  publishActivityHierarchyBridge(window);
  expect(window.AFIActivityHierarchy).toBe(first);
});

test('reopening respects a bridge already provided by the host', () => {
  const installed = { protocolVersion: 1, status: 'ready' };
  const window = { AFIActivityHierarchy: installed };
  publishActivityHierarchyBridge(window);
  expect(window.AFIActivityHierarchy).toBe(installed);
});

test('the bridge projects native node IDs without changing the activity document', () => {
  const window = {};
  publishActivityHierarchyBridge(window);
  const { projectView } = window.AFIActivityHierarchy;
  const document = {
    nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    edges: [],
    hierarchies: [
      { id: 'outer', entryNode: 'a', memberNodes: ['a', 'b'] },
      { id: 'inner', parentId: 'outer', entryNode: 'b', memberNodes: ['b'] },
    ],
  };
  const before = structuredClone(document);
  const collapsed = projectView(document, null, { kind: 'node', id: 'b' }, { kind: 'toggle', id: 'outer' });
  expect(collapsed.value).toMatchObject({
    hierarchyIds: ['outer'], nodeIds: ['c'], collapsedIds: ['outer'], selectionVisible: false,
  });
  const focused = projectView(document, collapsed.value.state, null, { kind: 'locate', id: 'inner' });
  expect(focused.value).toMatchObject({ currentId: 'inner', hierarchyIds: ['inner'], nodeIds: ['b'] });
  expect(document).toEqual(before);
});
