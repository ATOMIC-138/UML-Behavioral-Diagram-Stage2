import { describe, expect, it, vi } from 'vitest';
import { ReferenceRegistry } from '../../src/references/referenceRegistry';
import {
  capture, captureCamera, deleteView, emptySession, materialize, newDrawing,
  renameView, saveView, switchWork, viewport,
} from '../../src/shared/namedViews/store';
import { unpack, validateProject } from '../../src/shared/namedViews/project';
import { prepareProject, PROJECT_KINDS, saveSession } from '../../src/shared/projectDocument';
import type { Session } from '../../src/shared/namedViews/types';
import type { DiagramWorkspaceHandle } from '../../src/shared/diagramContract';

const kind = 'state-machine';
function canvas(width = 800, height = 600) {
  return { getBoundingClientRect: () => ({ width, height }) } as SVGSVGElement;
}
const live = (zoom = 1) => ({ camera: captureCamera(canvas(), 15, -10, zoom) });
const drawing = (x = 12, collapsed = false) => ({
  format: 'state-machine-diagram', version: 2, nodes: [{ id: 'sample', x }], edges: [],
  metadata: { modelId: 'm', referenceDefinitions: [] }, regions: [{ id: 'r', collapsed }],
  meta: { source: 'P = stop', context: { key: 'value' }, sourceStale: true },
});
const snap = (s: Session, zoom = 1, x = 12) => capture(s, kind, drawing(x), live(zoom));
function pair() {
  const s = emptySession();
  const a = saveView(s, snap(s), ' A ');
  return saveView(a, snap(a, 2), 'B');
}
const sequence = () => ({
  format: 'sequence-diagram', version: 1, diagramId: 'root', lifelines: [], fragments: [], messages: [],
  navigation: { frames: {}, depth: null, externalContext: false, localLayouts: {}, viewport: { panX: 15, panY: -10, zoom: 1 } },
});
const activity = () => ({
  format: 'activity-diagram-layout', version: 2, nodes: [], edges: [], lanes: [], hierarchies: [], meta: { savedAt: 'today' },
});
function editors(apply = vi.fn()) {
  const result = {} as Record<typeof PROJECT_KINDS[number], DiagramWorkspaceHandle>;
  for (const k of PROJECT_KINDS) result[k] = {
    importJsonText() {}, fitToView() {}, getLiveView: live, prepareProjectSnapshot: () => apply,
    exportProjectSnapshot: () => k === kind ? drawing() : k === 'sequence' ? sequence() : k === 'activity' ? activity() : { keep: k },
  };
  return result;
}
const project = () => JSON.parse(saveSession(pair(), editors(), kind).text);

describe('named views', () => {
  it('freezes inputs before the prompt and does not register a cancelled capture', () => {
    const s = emptySession(), raw = drawing(), view = live();
    const before = capture(s, kind, raw, view);
    raw.nodes[0].x = 500;
    raw.meta.context.key = 'changed';
    expect(s.revisions).toEqual([]);
    expect(s.views).toEqual([]);
    expect(materialize(before.revision, before.work)).toEqual(drawing());
    expect(before.revision.drawing.meta).toEqual({});
    expect(before.revision.process.sourceStale).toBe(true);
  });
  it('reuses content across zoom and collapse while retaining each display', () => {
    const s = pair();
    const next = capture(s, kind, drawing(12, true), live(3));
    expect(s.revisions).toHaveLength(1);
    expect(next.revision).toBe(s.revisions[0]);
    expect(materialize(next.revision, next.work)).toEqual(drawing(12, true));
    expect(materialize(next.revision, s.views[0])).toEqual(drawing());
  });
  it('rejects invalid, duplicate or canonically equivalent names, preserving case', () => {
    const s = pair(), value = snap(s);
    for (const name of ['   ', ' A ']) expect(() => saveView(s, value, name)).toThrow();
    const n = saveView(s, value, 'é');
    expect(() => saveView(n, value, 'e\u0301')).toThrow();
    expect(saveView(n, value, 'a').views).toHaveLength(4);
    expect(() => renameView(s, s.views[0].id, 'B')).toThrow();
  });
  it('updates exactly one ID and renames without changing the snapshot', () => {
    const s = pair(), [a,b] = s.views;
    const changed = saveView(s, snap(s, 3, 90), 'A', a.id);
    expect(changed.views[0]).toMatchObject({ id: a.id, camera: { scale: 3 } });
    expect(changed.views[0].revisionId).not.toBe(a.revisionId);
    expect(changed.views[1]).toBe(b);
    const renamed = renameView(changed, b.id, '細節');
    expect(renamed.views[1]).toEqual({ ...b, name: '細節' });
    expect(renamed.views[0]).toBe(changed.views[0]);
  });
  it('keeps names local to the diagram and cannot replace a different diagram', () => {
    const first = pair(), s = newDrawing(first, kind), value = snap(s);
    expect(saveView(s, value, 'A').views).toHaveLength(3);
    expect(() => saveView(s, value, 'A', first.views[0].id)).toThrow();
    expect(() => saveView(s, snap(first), 'C')).toThrow();
  });
  it('preserves other views, working copies and parked edits until unreferenced', () => {
    const s = pair(), changed = snap(s, 2, 80);
    const copy = switchWork(s, changed, s.views[0]);
    expect(copy.parked[0].work).toEqual(changed.work);
    const one = deleteView(copy, s.views[0].id);
    expect(one.views).toEqual([s.views[1]]);
    expect(one.selected[kind]).toBeUndefined();
    const none = deleteView(one, s.views[1].id);
    expect(none.revisions).toHaveLength(2);
    const fresh = newDrawing(none, kind);
    expect(fresh.revisions).toEqual([changed.revision]);
  });
  it('returns to the prior document and parks an edited historical copy', () => {
    const s = pair(), pending = snap(s, 1, 25);
    const copy = switchWork(s, pending, s.views[1]);
    const edit = snap(copy, 2, 52);
    const [slot] = copy.parked;
    const restored = switchWork(copy, edit, slot.work, slot.id);
    expect(restored.heads[kind]).toEqual(pending.work);
    expect(restored.parked.map(p => p.work)).toEqual([edit.work]);
    expect(restored.views).toEqual(s.views);
  });
  it('restores pan exactly at the saved size and preserves the center after resizing', () => {
    const c = live(2).camera!;
    expect(viewport(c, canvas())).toEqual({ x: 15, y: -10, scale: 2 });
    expect(viewport(c, canvas(600, 500))).toEqual({ x: -85, y: -60, scale: 2 });
    const empty = emptySession();
    expect(() => saveView(empty, capture(empty, kind, drawing(), { camera: null }), 'C')).toThrow();
  });
  it('does not create a revision when only a timestamp or sequence frame changes', () => {
    const s = emptySession();
    const ad = saveView(s, capture(s, 'activity', activity(), live()), 'AD');
    expect(capture(ad, 'activity', { ...activity(), meta: { savedAt: 'later' } }, live()).revision).toBe(ad.revisions[0]);
    const sd = saveView(ad, capture(ad, 'sequence', sequence(), live()), 'SD');
    const next = capture(sd, 'sequence', { ...sequence(), showFrame: false }, live());
    expect(next.revision).toBe(sd.revisions[1]);
    expect(materialize(next.revision, next.work).showFrame).toBe(false);
  });
});

describe('project boundary', () => {
  it('isolates reference definitions of revisions sharing a native model ID', () => {
    const current = ReferenceRegistry.isolated('model');
    const past = ReferenceRegistry.isolated('model');
    current.create('P', 'a -> stop');
    past.create('P', 'b -> stop');
    past.update('P', 'c -> stop');
    expect(current.resolve('P').processAlgebra).toBe('a -> stop');
    expect(past.resolve('P').processAlgebra).toBe('c -> stop');
  });
  it('keeps an unmeasured legacy viewport out of the drawing revision', () => {
    const s = emptySession();
    const unmeasured = capture(s, 'sequence', sequence(), { camera: null });
    expect(unmeasured.revision.drawing).not.toHaveProperty('navigation');
    expect(materialize(unmeasured.revision, unmeasured.work).navigation).toEqual(sequence().navigation);
    const hidden = { ...s, lastCamera: { sequence: live(3).camera! } };
    const after = capture(hidden, 'sequence', sequence(), { camera: null });
    expect(after.work.camera?.scale).toBe(3);
    expect(after.revision.drawing).toEqual(unmeasured.revision.drawing);
  });
  it('keeps legacy saves at v1 and passes shared data through', () => {
    const original = JSON.parse(saveSession(emptySession(), editors(), kind, { custom: { a: 1 } }).text);
    expect(original.version).toBe(1);
    const opened = prepareProject(original, editors());
    expect(JSON.parse(saveSession(opened.session, editors(), kind).text)).toEqual(original);
  });
  it('preserves IDs, parked work and all other workspaces after reopening', () => {
    const s = pair();
    const parked = switchWork(s, snap(s, 2, 79), s.views[0]);
    const { text, next } = saveSession(parked, editors(), kind);
    const disk = JSON.parse(text);
    expect(next.status).toBe('downloaded');
    expect(disk.parked).toHaveLength(1);
    expect(unpack(disk).session.status).toBe('clean');
    const applied = vi.fn();
    const opened = prepareProject(disk, editors(applied));
    expect(applied).not.toHaveBeenCalled();
    opened.restore();
    expect(applied).toHaveBeenCalledTimes(6);
    expect(JSON.parse(saveSession(opened.session, editors(), kind).text)).toEqual(disk);
  });
  it.each(['duplicate', 'wrong project', 'missing revision', 'invalid camera', 'unknown region', 'wrong diagram'])(
    'refuses %s before touching any editor', problem => {
      const disk = project();
      const [view] = disk.views;
      if (problem === 'duplicate') disk.views[1].id = view.id;
      if (problem === 'wrong project') view.projectId = 'other';
      if (problem === 'missing revision') view.revisionId = 'gone';
      if (problem === 'invalid camera') view.camera.scale = 0;
      if (problem === 'unknown region') view.display.rootId = 'gone';
      if (problem === 'wrong diagram') view.diagramId = 'other';
      const apply = vi.fn();
      expect(() => validateProject(disk)).toThrow();
      expect(() => prepareProject(disk, editors(apply))).toThrow();
      expect(apply).not.toHaveBeenCalled();
    });
});
