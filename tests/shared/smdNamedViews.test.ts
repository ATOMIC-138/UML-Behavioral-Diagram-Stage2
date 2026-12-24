import { describe, expect, it } from 'vitest';
import { nested } from '../fixtures/hierarchy';
import { smdViewAdapter } from '../../src/shared/hierarchy/adapters/smd/view';
import { readScope, restoreScope, visibleBranch } from '../../src/shared/hierarchy/adapters/smd/scope';
import { frameCamera } from '../../src/ui/useSmdCamera';
import type { Camera } from '../../src/shared/namedViews/types';
import { capture, emptySession, materialize, saveView } from '../../src/shared/namedViews/store';

const camera: Camera = { canvas: { width: 1000, height: 600 }, center: { x: 600, y: 300 },
  scale: 2, pan: { x: -700, y: -300 }, scroll: [] };

describe('state machine scope', () => {
  it('shows a focused child inside a hidden parent without deleting outside transitions', () => {
    const doc = nested();
    doc.regions[0].collapsed = true;
    const before = structuredClone(doc);
    const scope = { rootId: 'inner', depth: null, expansion: { outer: false } };
    const view = restoreScope(doc, scope);
    const projected = smdViewAdapter.project(doc, view);
    expect(projected.nodes.map(n => n.id)).toEqual(['S2', 'S3']);
    expect(projected.edges.map(e => e.id)).toEqual(['S2-S3']);
    expect(projected.regions.map(r => r.parentId)).toEqual([null]);
    expect(readScope(doc, view)).toEqual(scope);
    expect(doc).toEqual(before);
    expect(visibleBranch(doc, null)).toBe(doc);
    expect(smdViewAdapter.project(doc, { ...view, visibleRoot: null }).nodes.map(n => n.id)).toEqual(['outer', 'S4']);
  });
  it('applies depth relative to the visible root and keeps explicit exceptions', () => {
    const doc = nested();
    const state = restoreScope(doc, { rootId: null, depth: 1, expansion: {} });
    expect(smdViewAdapter.project(doc, state).regions.map(r => r.id)).toEqual(['outer']);
    expect(smdViewAdapter.project(doc, { ...state, visibleRoot: 'outer' }).regions).toHaveLength(2);
    const open = restoreScope(doc, { rootId: null, depth: 1, expansion: { inner: true } });
    expect(smdViewAdapter.project(doc, open).regions).toHaveLength(2);
    const shut = restoreScope(doc, { rootId: null, depth: 2, expansion: { inner: false } });
    expect(smdViewAdapter.project(doc, shut).regions).toHaveLength(1);
  });
  it('keeps a descendant override under a closed parent when reopening a snapshot', () => {
    const doc = nested();
    const hierarchy = { rootId: null, depth: 1, expansion: { outer: false, inner: true } };
    const view = restoreScope(doc, hierarchy);
    const s = emptySession();
    const input = { ...smdViewAdapter.apply(doc, view) };
    const snap = capture(s, 'state-machine', input, { camera, hierarchy: readScope(doc, view) });
    const first = saveView(s, snap, 'one');
    const data = materialize(snap.revision, first.views[0]);
    expect(data.regions).toMatchObject([{ collapsed: true }, { collapsed: false }]);
    expect(first.views[0].display).toEqual(hierarchy);
    const after = { ...hierarchy, expansion: { inner: true } };
    const next = capture(first, 'state-machine', { ...doc }, { camera, hierarchy: after });
    expect(next.revision).toBe(snap.revision);
    expect(smdViewAdapter.project(doc, restoreScope(doc, after)).regions).toHaveLength(2);
  });
  it('treats a parallel lane as an independent root without rewriting its native role', () => {
    const doc = nested();
    doc.regions[1].role = 'orthogonal-region';
    const branch = visibleBranch(doc, 'inner');
    expect(branch.regions[0]).toMatchObject({ parentId: null, role: 'composite' });
    expect(doc.regions[1]).toMatchObject({ parentId: 'outer', role: 'orthogonal-region' });
  });
  it('rejects unknown scope or expansion targets before applying a view', () => {
    expect(() => restoreScope(nested(), { rootId: 'removed', depth: null, expansion: {} })).toThrow();
    expect(() => restoreScope(nested(), { rootId: null, depth: null, expansion: { removed: true } })).toThrow();
  });
});

describe('SMD framing', () => {
  it('preserves unrounded translations and scale at the original size', () => {
    const source = { ...camera, pan: { x: -100.3125, y: 8.225 }, scale: 1.435 };
    for (const mode of ['keep-center', 'original-extent'] as const)
      expect(frameCamera(source, camera.canvas, mode).viewport).toEqual({ ...source.pan, scale: source.scale });
  });
  it('shows extra content in a wider canvas while keeping scale and center', () => {
    const { viewport } = frameCamera(camera, { width: 1200, height: 600 }, 'keep-center');
    expect(viewport).toEqual({ scale: 2, x: -600, y: -300 });
    expect([-viewport.x / viewport.scale, (1200 - viewport.x) / viewport.scale]).toEqual([300, 900]);
  });
  it.each([[1200, 600, 1000, 600, 2], [500, 400, 500, 300, 1], [2400, 1200, 2000, 1200, 4]])(
    'preserves the original bounds inside %i by %i', (width, height, w, h, scale) => {
      const result = frameCamera(camera, { width, height }, 'original-extent');
      expect([result.width, result.height, result.viewport.scale]).toEqual([w, h, scale]);
      const { x, y } = result.viewport;
      expect([-x / scale, (w - x) / scale, -y / scale, (h - y) / scale]).toEqual([350, 850, 150, 450]);
    });
});
