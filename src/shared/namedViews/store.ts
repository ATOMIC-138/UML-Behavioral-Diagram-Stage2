import type { Camera, Fields, Kind, LiveView, NamedView, Occurrence, Revision, Session, Snapshot, Working } from './types';
import { absolutePath, localPath } from '../../sequence/editor/occurrence';
import type { SequenceLayoutModel } from '../../sequence/types';
import { normalizeCameraScale } from './framing';

export const namedKinds = ['state-machine', 'sequence', 'activity'] as const;
export const supportsViews = (k: string): k is Kind => namedKinds.some(kind => kind === k);
export const newId = () => crypto.randomUUID();

export function emptySession(): Session {
  return {
    projectId: newId(), ids: { 'state-machine': newId(), sequence: newId(), activity: newId() },
    views: [], parked: [], revisions: [], heads: {}, selected: {}, status: 'clean', upgraded: false,
  };
}

export function captureCamera(svg: SVGSVGElement | null, x: number, y: number, scale: number): Camera | null {
  const box = svg?.getBoundingClientRect();
  if (!box?.width || !box.height) return null;
  const { width, height } = box;
  return { scale, pan: { x, y }, canvas: { width, height }, scroll: [],
    center: { x: (width / 2 - x) / scale, y: (height / 2 - y) / scale } };
}

export function viewport(camera: Camera, svg?: SVGSVGElement | null) {
  const { scale, center, pan, canvas } = camera;
  const box = svg?.getBoundingClientRect();
  if (!box?.width || !box.height || (box.width === canvas.width && box.height === canvas.height)) {
    return { ...pan, scale };
  }
  return { x: box.width / 2 - scale * center.x, y: box.height / 2 - scale * center.y, scale };
}

// Compare JSON objects by property name, retaining array order.
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key =>
    Object.hasOwn(b, key) && same(Reflect.get(a, key), Reflect.get(b, key)));
}

export function resolveRevision(s: Pick<Session, 'revisions'>, target: Working) {
  const rev = s.revisions.find(r => r.revisionId === target.revisionId);
  if (!rev || rev.kind !== target.kind || rev.diagramId !== target.diagramId)
    throw new Error('找不到對應的圖形版本 ' + target.revisionId);
  return rev;
}

// Snapshot normalization happens only at an editor boundary. Never edit an object owned by the canvas.
export function capture(s: Session, kind: Kind, raw: Record<string, unknown>, live: LiveView): Snapshot {
  if (raw.closed) throw new Error('請先開啟一張圖。');
  const diagramId = s.ids[kind];
  const drawing = structuredClone(raw);
  const meta = drawing.meta as Record<string, unknown> | undefined;
  const process: Record<string, unknown> = {};
  if (meta) {
    for (const key of ['source', 'context', 'sourceStale']) {
      if (Object.hasOwn(meta, key)) process[key] = meta[key];
      delete meta[key];
    }
    delete meta.savedAt;
  }
  delete drawing.savedAt;
  const head = s.heads[kind];
  const rawCamera = live.camera ?? s.lastCamera?.[kind] ?? head?.camera ?? null;
  const camera = rawCamera ? normalizeCameraScale(rawCamera, kind) : null;
  let unmeasuredViewport: Working['unmeasuredViewport'];
  let display;
  let localLayouts: Revision<'sequence'>['localLayouts'] | undefined;
  if (kind === 'sequence') {
    const nav = drawing.navigation as { localLayouts: Revision<'sequence'>['localLayouts']; frames: Record<string, string>; depth: number | null;
      externalContext: boolean; viewport: { zoom: number; panX: number; panY: number } };
    localLayouts = nav.localLayouts;
    // A background tab may never have been measured. Its native pan and zoom still matter.
    if (!camera && nav.viewport && (nav.viewport.zoom !== 1 || nav.viewport.panX || nav.viewport.panY)) {
      const { zoom, panX, panY } = nav.viewport;
      unmeasuredViewport = { zoom, panX, panY };
    }
    delete drawing.navigation;
    const model = drawing as unknown as SequenceLayoutModel;
    display = {
      focusPath: absolutePath(model, live.focusPath ?? [['diagram', model.diagramId]]),
      ...(live.returnViews?.length ? { returnViews: live.returnViews } : {}),
      frames: Object.entries(nav.frames).map(([path, mode]) => ({ path: absolutePath(model, JSON.parse(path) as Occurrence), mode })),
      depth: nav.depth, externalContext: nav.externalContext, showFrame: drawing.showFrame !== false,
    };
    delete drawing.showFrame;
  } else {
    const expansion: Record<string, boolean> = Object.create(null);
    const modes: Record<string, import("./types").Mode> = Object.create(null);
    if (kind === 'state-machine') {
      for (const region of drawing.regions as { id: string; collapsed: boolean; displayMode?: import("./types").Mode }[]) {
        if (region.collapsed) expansion[region.id] = false;
        if (region.displayMode) modes[region.id] = region.displayMode;
        delete region.displayMode;
        region.collapsed = false;
      }
    }
    if (kind === "state-machine") delete drawing.navigation;
    display = live.hierarchy ?? { rootId: null, depth: null, expansion, ...(Object.keys(modes).length ? { modes } : {}) };
  }
  const resources = head ? resolveRevision(s, head).resources : [];
  const revision = { kind, diagramId, revisionId: newId(), drawing, process, resources,
    ...(kind === 'sequence' ? { localLayouts } : {}) } as unknown as Revision;
  const reused = s.revisions.find(r => r.kind === kind && r.diagramId === diagramId &&
    same(r.drawing, drawing) && same(r.process, process) && same(r.resources, resources) &&
    same(r.localLayouts, localLayouts));
  const work = { kind, diagramId, revisionId: (reused ?? revision).revisionId, display, camera,
    ...(unmeasuredViewport ? { unmeasuredViewport } : {}) } as Working;
  return { revision: reused ?? revision, work: structuredClone(work) };
}

export function materialize(r: Revision, work: Working): Record<string, unknown> {
  const d: Record<string, unknown> = structuredClone(r.drawing);
  if (Object.keys(r.process).length) d.meta = { ...(d.meta as Fields), ...structuredClone(r.process) };
  if (work.kind === 'state-machine') {
    const flags = work.display.expansion;
    for (const region of d.regions as {id: string; collapsed: boolean; displayMode?: import("./types").Mode}[]) {
      const mode = work.display.modes?.[region.id];
      region.collapsed = mode ? mode === 'collapsed' : flags[region.id] === false;
      if (mode) region.displayMode = mode;
      else delete region.displayMode;
    }
  }
  if (work.kind === 'sequence') {
    const v = work.display;
    const cam = work.camera;
    d.showFrame = v.showFrame;
    d.navigation = {
      localLayouts: structuredClone(r.localLayouts), depth: v.depth, externalContext: v.externalContext,
      frames: Object.fromEntries(v.frames.map(f => [JSON.stringify(localPath(d as unknown as SequenceLayoutModel, f.path)), f.mode])),
      viewport: cam ? { zoom: cam.scale, panX: cam.pan.x, panY: cam.pan.y } :
        work.unmeasuredViewport ?? { zoom: 1, panX: 0, panY: 0 },
    };
  }
  return d;
}

export function remember(s: Session, snap: Snapshot): Session {
  const { revision, work } = snap;
  const revisions = s.revisions.some(r => r.revisionId === revision.revisionId) ? s.revisions : [...s.revisions, revision];
  return { ...s, revisions, heads: { ...s.heads, [work.kind]: work } };
}

export function compact(s: Session): Session {
  const roots = [...s.views, ...s.parked.map(p => p.work), ...Object.values(s.heads)];
  const used = new Set(roots.map(t => t.revisionId));
  return { ...s, revisions: s.revisions.filter(r => used.has(r.revisionId)) };
}

export function newDrawing(s: Session, kind: Kind): Session {
  const heads = { ...s.heads }, selected = { ...s.selected }, lastCamera = { ...s.lastCamera };
  delete heads[kind]; delete selected[kind]; delete lastCamera[kind];
  return compact({ ...s, ids: { ...s.ids, [kind]: newId() }, heads, selected, lastCamera });
}

export function cleanName(name: string) {
  const value = name.normalize('NFC').trim();
  if (!value) throw new Error('請輸入視圖名稱。');
  return value;
}

export function checkName(s: Session, diagramId: string, input: string, except?: string) {
  const name = cleanName(input);
  if (s.views.some(v => v.diagramId === diagramId && v.name === name && v.id !== except))
    throw new Error('這張圖已經有同名視圖，請使用其他名稱。');
  return name;
}

export function saveView(s: Session, snap: Snapshot, input: string, replace?: string): Session {
  const { work } = snap;
  if (!work.camera) throw new Error('請等畫布顯示完成後再儲存。');
  if (s.ids[work.kind] !== work.diagramId) throw new Error('圖形已切換，請重新擷取。');
  if (replace && !s.views.some(v => v.id === replace && v.diagramId === work.diagramId))
    throw new Error('無法更新其他圖形的視圖。');
  const name = checkName(s, work.diagramId, input, replace);
  const id = replace ?? newId();
  const item = { ...structuredClone(work), version: 1, id, name, projectId: s.projectId } as NamedView;
  const views = replace ? s.views.map(v => v.id === id ? item : v) : [...s.views, item];
  return compact({ ...remember(s, snap), views, status: 'dirty', selected: { ...s.selected, [work.kind]: id } });
}

export function renameView(s: Session, id: string, input: string): Session {
  const view = s.views.find(v => v.id === id);
  if (!view) throw new Error('視圖不存在。');
  const name = checkName(s, view.diagramId, input, id);
  return name === view.name ? s : { ...s, status: 'dirty', views: s.views.map(v => v.id === id ? { ...v, name } : v) };
}

export function deleteView(s: Session, id: string): Session {
  const selected = { ...s.selected };
  for (const k of namedKinds) if (selected[k] === id) delete selected[k];
  return compact({ ...s, selected, status: 'dirty', views: s.views.filter(v => v.id !== id) });
}

export function asWork(v: Working): Working {
  const { kind, revisionId, diagramId, display, camera } = v;
  return { kind, revisionId, diagramId, display, camera } as Working;
}

// Call only after user confirmation and successful preparation. A saved view is never a mutable editor.
export function switchWork(s: Session, current: Snapshot | null, target: Working, resumeId?: string): Session {
  resolveRevision(s, target);
  const { kind, diagramId } = target;
  const next = current ? remember(s, current) : s;
  const parked = s.parked.filter(p => p.id !== resumeId);
  const different = current && current.work.revisionId !== target.revisionId;
  // Returning from a clean copy need not park it if a named view already preserves it.
  if (different && !(resumeId && s.views.some(v => same(asWork(v), current.work))) &&
      !parked.some(p => same(p.work, current.work))) {
    parked.push({ id: newId(), work: current.work });
  }
  const selected = 'id' in target ? String(target.id) : undefined;
  return compact({ ...next, parked, ids: { ...s.ids, [kind]: diagramId },
    selected: { ...s.selected, [kind]: selected }, heads: { ...next.heads, [kind]: asWork(target) },
    status: different || resumeId ? 'dirty' : s.status });
}
