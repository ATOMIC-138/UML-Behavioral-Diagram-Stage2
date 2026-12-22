import { describe, expect, it } from 'vitest';
import orders from '../../examples/named-views/orders.ad.json';
import { projectActivityView, type ActivityViewAction } from '../../src/shared/hierarchy/adapters/activity/view';
import type { HierarchyViewState } from '../../src/shared/hierarchy/contracts/view';
import { capture, emptySession, materialize } from '../../src/shared/namedViews/store';

function show(state: HierarchyViewState | null, action?: ActivityViewAction, selected?: string) {
  const result = projectActivityView(orders, state, selected ? { kind: 'node', id: selected } : null, action);
  if (!result.ok) throw Error(result.error.message);
  return result.value;
}
const toggle = (id: string) => ({ kind: 'toggle', id } as const);
const focus = (id: string) => ({ kind: 'locate', id } as const);
const one = { kind: 'depth', depth: 1 } as const;
const back = { kind: 'back' } as const;

describe('Activity named views', () => {
  it('measures depth relative to the visible root without pinning open its ancestors', () => {
    const limited = show(null, one);
    expect(limited.nodeIds).toEqual(['A1']);
    expect(limited.collapsedIds).toEqual(['processing']);
    const entered = show(limited.state, focus('processing'));
    expect(entered.nodeIds).toEqual(['A2','A3','A4','A5','A6','A7']);
    expect(entered.state.expansion).toEqual({});
    const parent = show(entered.state, back);
    expect(parent.currentId).toBe('order');
    expect(parent.collapsedIds).toEqual(['receipt', 'notice']);
    expect(show(parent.state, back).nodeIds).toEqual(limited.nodeIds);
  });

  it('keeps exceptions inside a closed parent and leaves its sibling visible', () => {
    const limited = show(null, one);
    const opened = show(limited.state, toggle('processing'));
    const branch = show(opened.state, toggle('notice'));
    expect(branch.nodeIds).toEqual(['A1','A2','A3','A6','A7']);
    const closed = show(branch.state, toggle('processing'), 'A6');
    expect(closed.selectionVisible).toBe(false);
    expect(closed.nodeIds).toEqual(['A1']);
    expect(show(structuredClone(closed.state), toggle('processing'))).toEqual(branch);
  });

  it('does not mutate the document when focusing, collapsing or resetting', () => {
    const before = structuredClone(orders);
    const focusState = show(null, focus('processing'));
    const hidden = show(focusState.state, toggle('receipt'), 'A5');
    expect(hidden.selectionVisible).toBe(false);
    expect(hidden.nodeIds).toEqual(['A2','A3','A6','A7']);
    expect(show(hidden.state, { kind: 'reset' })).toEqual(show(null));
    expect(orders).toEqual(before);
    expect(projectActivityView(orders, null, null, focus('absent')).ok).toBe(false);
  });

  it('shares versions for navigation only and freezes node and manual route edits', () => {
    const s = emptySession();
    const raw = structuredClone(orders);
    const first = capture(s, 'activity', raw, { camera: null });
    const session = { ...s, revisions: [first.revision] };
    const live = { camera: null, hierarchy: { rootId: 'processing', depth: 1, expansion: { receipt: false } } };
    const detail = capture(session, 'activity', raw, live);
    expect(detail.revision).toBe(first.revision);
    raw.nodes[2].y += 20;
    Object.assign(raw.edges[1], { manual: true, waypoints: [{ x: 540, y: 280 }] });
    const edited = capture(session, 'activity', raw, live);
    expect(edited.revision.revisionId).not.toBe(first.revision.revisionId);
    expect(materialize(first.revision, first.work)).toEqual(orders);
    const restored = materialize(edited.revision, edited.work);
    expect(restored).toEqual(raw);
    raw.edges.length = 0;
    expect(materialize(edited.revision, edited.work)).toEqual(restored);
  });
});
