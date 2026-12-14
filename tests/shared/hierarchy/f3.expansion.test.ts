import { describe, expect, it } from 'vitest';
import { nested } from '../../fixtures/hierarchy';
import { indexSmdHierarchy, smdHierarchyId, smdMemberId } from '../../../src/shared/hierarchy/adapters/smd/model';
import { restoreSmdCollapseDefaults, smdViewAdapter } from '../../../src/shared/hierarchy/adapters/smd/view';
import { hierarchyExpansion } from '../../../src/shared/hierarchy/view/expansion';
import { hierarchyQuery } from '../../../src/shared/hierarchy/core/index';
import { hierarchyFixture } from './fixtures';

function value<T>(result: { ok: true; value: T } | { ok: false; error: { message: string } }): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

describe('shared hierarchy expansion', () => {
  it.each(['activity', 'sequence'] as const)('applies independent overrides with a %s index', (diagram) => {
    const { snapshot } = hierarchyFixture(diagram);
    const queries = value(hierarchyQuery.build(snapshot));
    const id = queries.index.roots[0];
    const start = { currentId: id, selectedId: id, expansion: {} };
    const fallback = () => true;
    const closed = value(hierarchyExpansion.toggle(start, id, queries, fallback));
    expect(hierarchyExpansion.isExpanded(closed, id, fallback)).toBe(false);
    expect(start.expansion).toEqual({});
    expect(hierarchyExpansion.reset(closed)).toEqual(start);
    expect(value(hierarchyExpansion.toggle(closed, id, queries, fallback))).toEqual(start);
    expect(hierarchyExpansion.toggle(start, smdHierarchyId('unknown'), queries, fallback)).toMatchObject({
      ok: false, error: { code: 'UNKNOWN_ID', source: 'view' },
    });
  });

  it('retains descendant preferences, maps visible proxies and restores hidden focus', () => {
    const doc = nested();
    doc.regions[1].collapsed = true;
    const queries = value(indexSmdHierarchy(doc));
    const outer = smdHierarchyId('outer');
    const inner = smdHierarchyId('inner');
    const fallback = smdViewAdapter.defaultFor(queries);
    const state = { ...smdViewAdapter.read(doc), currentId: inner, selectedId: smdMemberId('S2') };
    const innerOpen = value(hierarchyExpansion.toggle(state, inner, queries, fallback));
    const outerClosed = value(hierarchyExpansion.toggle(innerOpen, outer, queries, fallback));
    const graph = smdViewAdapter.project(doc, outerClosed);
    const visible = smdViewAdapter.visibleHierarchy(doc, graph);
    expect(visible.hierarchyIds).toEqual([outer]);
    expect(visible.hiddenIds).toContain(inner);
    expect(visible.memberIds).toContain(smdMemberId('S4'));
    expect(smdViewAdapter.clearHiddenFocus(outerClosed, visible, queries)).toMatchObject({
      currentId: outer, selectedId: null, expansion: { [inner]: true },
    });
    const reopened = value(hierarchyExpansion.toggle(outerClosed, outer, queries, fallback));
    expect(smdViewAdapter.project(doc, reopened).regions.map(({ id }) => id)).toEqual(['outer', 'inner']);

    const saved = smdViewAdapter.apply(doc, reopened);
    expect(saved.regions[1].collapsed).toBe(false);
    expect(saved.metadata).toBe(doc.metadata);
    expect(saved.nodes).toBe(doc.nodes);
    expect(saved.edges).toBe(doc.edges);
    expect(restoreSmdCollapseDefaults(doc, saved)).toEqual(doc);
    expect(doc.regions[1].collapsed).toBe(true);
  });

  it('forgets overrides for deleted regions and leaves other choices alone', () => {
    const doc = nested();
    const inner = smdHierarchyId('inner');
    const outer = smdHierarchyId('outer');
    const view = { currentId: inner, selectedId: inner, expansion: { [outer]: false, [inner]: false } };
    doc.regions = doc.regions.filter(({ id }) => id !== 'inner');
    doc.nodes = doc.nodes.map((node) => node.regionId === 'inner' ? { ...node, regionId: 'outer' } : node);
    const queries = value(indexSmdHierarchy(doc));
    const retained = hierarchyExpansion.reconcile(view, queries);
    expect(retained.expansion).toEqual({ [outer]: false });
    const visible = smdViewAdapter.visibleHierarchy(doc, smdViewAdapter.project(doc, retained));
    expect(smdViewAdapter.clearHiddenFocus(retained, visible, queries)).toMatchObject({
      currentId: null, selectedId: null, expansion: { [outer]: false },
    });
  });
});
