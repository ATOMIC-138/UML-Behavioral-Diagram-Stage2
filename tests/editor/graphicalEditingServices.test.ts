import { describe, expect, it, vi } from 'vitest';
import {
  clampEditorScale,
  classifyEdit,
  isEditorSelection,
  pointerDelta,
  registerEditorKeyboard,
  sameEditorSelection,
  selectionIdentity,
  translateViewport,
  zoomViewportAt,
} from '../../src/editor/graphicalEditingServices';

describe('shared graphical editing services', () => {
  it('normalizes editor selection identity while retaining each diagram tag convention', () => {
    const activitySelection = { kind: 'node', id: 'n1', extra: true };
    const stateSelection = { type: 'edge', id: 'e1', waypoint: 2 };
    expect(selectionIdentity(activitySelection)).toEqual({ kind: 'node', id: 'n1' });
    expect(selectionIdentity(stateSelection)).toEqual({ kind: 'edge', id: 'e1' });
    expect(sameEditorSelection({ kind: 'node', id: 'n1' }, { type: 'node', id: 'n1' })).toBe(true);
    expect(isEditorSelection({ type: 'edge', id: 'e1' }, 'edge', 'e1')).toBe(true);
  });

  it('keeps the world position under the zoom anchor fixed', () => {
    const before = { x: 20, y: -10, scale: 2 };
    const anchor = { x: 130, y: 90 };
    const world = { x: (anchor.x - before.x) / before.scale, y: (anchor.y - before.y) / before.scale };
    const after = zoomViewportAt(before, anchor, 1.5, { min: 0.2, max: 4 });
    expect(after.scale).toBe(3);
    expect({ x: (anchor.x - after.x) / after.scale, y: (anchor.y - after.y) / after.scale }).toEqual(world);
  });

  it('clamps scales and translates without changing diagram-specific view fields', () => {
    expect(clampEditorScale(9)).toBe(2.5);
    expect(clampEditorScale(0)).toBe(1);
    expect(translateViewport({ x: 1, y: 2, scale: 1, extra: 'kept' }, -3, 4)).toEqual({ x: -2, y: 6, scale: 1, extra: 'kept' });
    expect(pointerDelta({ x: 5, y: -2 }, { x: 8, y: 4 })).toEqual({ x: 3, y: 6 });
  });

  it('separates behavior changes from graphical layout changes', () => {
    const before = { label: 'A', x: 0, y: 0 };
    const layout = { label: 'A', x: 10, y: 5 };
    const behavior = { label: 'B', x: 0, y: 0 };
    const semantics = (v: typeof before) => v.label;
    const geometry = (v: typeof before) => [v.x, v.y];
    expect(classifyEdit(before, layout, semantics, geometry)).toBe('layout');
    expect(classifyEdit(before, behavior, semantics, geometry)).toBe('behavior');
    expect(classifyEdit(before, { ...behavior, x: 2 }, semantics, geometry)).toBe('mixed');
    expect(classifyEdit(before, before, semantics, geometry)).toBe('unchanged');
  });

  it('scopes keyboard handling by editor activity and editable focus', () => {
    const target = new EventTarget();
    const handler = vi.fn();
    let active = false;
    const unregister = registerEditorKeyboard({ target: target as Document, isActive: () => active, handler, ignoreEditable: false });
    const event = () => {
      target.dispatchEvent(new Event('keydown'));
    };
    event();
    expect(handler).not.toHaveBeenCalled();
    active = true;
    event();
    expect(handler).toHaveBeenCalledTimes(1);
    unregister();
    event();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('guards non-positive or non-finite scales in zoomViewportAt without producing NaN/Infinity', () => {
    const anchor = { x: 100, y: 80 };
    const fromZero = zoomViewportAt({ x: 10, y: 20, scale: 0 }, anchor, 2, { min: 0.2, max: 4 });
    expect(fromZero.scale).toBe(2);
    expect(Number.isFinite(fromZero.x)).toBe(true);
    expect(Number.isFinite(fromZero.y)).toBe(true);

    const fromNaN = zoomViewportAt({ x: 10, y: 20, scale: Number.NaN }, anchor, 0.5, { min: 0.2, max: 4 });
    expect(fromNaN.scale).toBe(0.5);
    expect(Number.isFinite(fromNaN.x)).toBe(true);
    expect(Number.isFinite(fromNaN.y)).toBe(true);
  });
});
