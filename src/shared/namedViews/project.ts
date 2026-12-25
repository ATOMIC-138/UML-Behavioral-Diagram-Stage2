import type { DiagramWorkspaceHandle } from '../diagramContract';
import { localPath, resolveOccurrence, validateTrail } from '../../sequence/editor/occurrence';
import type { SequenceLayoutModel } from '../../sequence/types';
import type { Fields, Kind, NamedView, ProjectV2, Session, Working } from './types';
import { DIAGRAM_FORMATS } from '../diagramContract';
import { validateSequenceLinks } from '../../sequence/editor/occurrence';
import { asWork, capture, compact, emptySession, materialize, namedKinds, remember, resolveRevision, same, supportsViews } from './store';
import { SCALE_LIMITS } from './framing';

type ObjectData = Record<string, unknown>;
type Native = { activeDiagram: ProjectV2['activeDiagram']; diagrams: Partial<Record<ProjectV2['activeDiagram'], ObjectData>>; sharedLibraries?: ObjectData };
type Editors = Record<Kind, DiagramWorkspaceHandle>;

export function buildProject(native: Native, editors: Editors, session: Session) {
  let next = session;
  const diagrams: Record<string, unknown> = { ...native.diagrams };
  for (const kind of namedKinds) {
    const raw = native.diagrams[kind]!;
    if (kind === 'state-machine' && raw.closed === true) continue;
    const live = editors[kind].getLiveView?.() ?? { camera: null };
    const snap = capture(next, kind, raw, live);
    next = remember(next, snap);
    diagrams[kind] = snap.work;
  }
  next = compact({ ...next, upgraded: true, status: 'downloaded' });
  const sharedLibraries = { ...session.sharedLibraries, ...native.sharedLibraries };
  const project: ProjectV2 = {
    format: 'uml-behavioral-project', version: 2, activeDiagram: native.activeDiagram,
    projectId: next.projectId, diagrams: diagrams as ProjectV2['diagrams'],
    revisions: next.revisions, views: next.views, parked: next.parked,
    ...(Object.keys(sharedLibraries).length ? { sharedLibraries: sharedLibraries as Fields } : {}),
  };
  validateProject(project);
  return { project, next };
}

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error('命名視圖專案無效。' + message);
}
const record = (x: unknown): x is ObjectData => !!x && typeof x === 'object' && !Array.isArray(x);
const id = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
function unique(ids: unknown[]) {
  check(ids.every(id) && new Set(ids).size === ids.length, '識別碼重複或為空。');
}

function validatePresentation(work: Working) {
  check(record(work) && supportsViews(work.kind) && id(work.diagramId) && id(work.revisionId), '缺少圖形、圖種或版本。');
  const c = work.camera;
  if (work.unmeasuredViewport !== undefined) {
    const v = work.unmeasuredViewport;
    check(work.kind === 'sequence' && c === null && v && Number.isFinite(v.zoom) && v.zoom >= 0.05 && v.zoom <= 64 &&
      Number.isFinite(v.panX) && Number.isFinite(v.panY), '循序圖原始取景無效。');
  }
  if (c !== null) {
    check(c && c.canvas && c.center && c.pan && Array.isArray(c.scroll), '缺少取景資料。');
    const { width, height } = c.canvas;
    check([c.scale, width, height].every(n => Number.isFinite(n) && n > 0) &&
      [c.pan.x, c.pan.y, c.center.x, c.center.y].every(Number.isFinite), '倍率或畫布尺寸不正確。');
    check(!c.scroll.length, '這個版本尚不支援獨立捲動容器。');
    const [min, max] = SCALE_LIMITS[work.kind];
    check(c.scale >= min && c.scale <= max, '縮放倍率超出可還原範圍 ' + min + '–' + max + '。');
    check(Math.abs(c.center.x * c.scale + c.pan.x - width / 2) < 1e-5 &&
      Math.abs(c.center.y * c.scale + c.pan.y - height / 2) < 1e-5, '取景中心不符。');
  }
  check(record(work.display), '缺少顯示設定。');
}

export function validateViewRecord(value: unknown): asserts value is NamedView {
  check(record(value) && value.version === 1 && id(value.id) && id(value.projectId) && id(value.name) &&
    value.name === value.name.trim().normalize('NFC') && record(value.camera), '請檢查視圖名稱、專案 ID、取景或視圖版本。');
  const view = value as unknown as NamedView;
  validatePresentation(view);
}

export function validateWork(p: Pick<Session, 'revisions'>, work: Working) {
  validatePresentation(work);
  const r = resolveRevision(p, work);
  if (work.kind === 'sequence' && r.kind === 'sequence') {
    const d = work.display;
    check(Array.isArray(d.frames) && [1, 2, 3, null].includes(d.depth) &&
      typeof d.showFrame === 'boolean' && typeof d.externalContext === 'boolean', '循序圖顯示設定錯誤。');
    check(d.frames.every(f => record(f) && Array.isArray(f.path)), '循序圖框線路徑損壞。');
    const model = r.drawing as unknown as SequenceLayoutModel;
    const layouts = r.localLayouts as unknown as Record<string, SequenceLayoutModel>;
    const path = (parts: typeof d.focusPath) => {
      const local = localPath(model, parts);
      resolveOccurrence(model, local, layouts);
      return local;
    };
    const focused = path(d.focusPath);
    validateTrail(focused, d.returnViews ?? []);
    unique(d.frames.map(f => JSON.stringify(f.path)));
    const modes = new Map<string, string>();
    for (const f of d.frames) {
      const local = path(f.path);
      check(local.length > 1 && ['expanded','collapsed','hidden','compact','faded'].includes(f.mode), '無效的框線模式。');
      modes.set(JSON.stringify(local), f.mode);
    }
    for (let n = 2; n < focused.length; n++) {
      const mode = modes.get(JSON.stringify(focused.slice(0, n))) ??
        (d.depth !== null && n - 1 >= d.depth ? 'collapsed' : 'expanded');
      check(mode !== 'hidden' && mode !== 'collapsed', '聚焦的引用被上層框線隱藏。');
    }
  } else if (work.kind !== 'sequence') {
    const { rootId, expansion, depth } = work.display;
    const regions = work.kind === 'activity' ? r.drawing.hierarchies : r.drawing.regions;
    const known = new Set(Array.isArray(regions) ? regions.map(n => n.id) : []);
    check(rootId === null || (id(rootId) && known.has(rootId)), '找不到聚焦區域 ' + rootId + '。');
    check(depth === null || (Number.isSafeInteger(depth) && depth > 0), '展開層數錯誤。');
    check(record(expansion), '缺少分支設定。');
    for (const [key, open] of Object.entries(expansion)) {
      check(known.has(key), '版本 ' + r.revisionId + ' 找不到分支區域 ' + key + '。');
      check(typeof open === 'boolean', '分支設定錯誤 ' + key + '。');
    }
    if (work.kind === 'state-machine') {
      const { modes, depthConvention, showExternalConnections } = work.display;
      check(depthConvention === undefined || depthConvention === 'visible-levels', '展開層數模式錯誤。');
      check(showExternalConnections === undefined || typeof showExternalConnections === 'boolean', '外部連線設定錯誤。');
      if (modes !== undefined) {
        check(record(modes), '顯示模式設定錯誤。');
        for (const [key, mode] of Object.entries(modes))
          check(known.has(key) && ['expanded','collapsed','faded','hidden','compact'].includes(mode), '顯示模式錯誤 ' + key);
      }
    }
  }
}

export function validateProject(value: unknown): asserts value is ProjectV2 {
  check(record(value) && value.format === 'uml-behavioral-project' && value.version === 2 && id(value.projectId) &&
    record(value.diagrams) && Array.isArray(value.revisions) && Array.isArray(value.views) && Array.isArray(value.parked), '格式或版本錯誤。');
  const p = value as ProjectV2;
  check(Object.hasOwn(DIAGRAM_FORMATS, p.activeDiagram) && Object.hasOwn(p.diagrams, p.activeDiagram), '找不到使用中的圖形。');
  check(p.sharedLibraries === undefined || record(p.sharedLibraries), '共用函式庫格式錯誤。');
  check(p.revisions.every(record) && p.parked.every(record), '圖形版本或暫存紀錄損壞。');
  for (const v of p.views) validateViewRecord(v);
  unique(p.revisions.map(r => r.revisionId));
  unique(p.views.map(v => v.id));
  unique(p.parked.map(w => w.id));
  const owners = new Map<string, Kind>();
  for (const r of p.revisions) {
    check(supportsViews(r.kind) && id(r.diagramId) && record(r.drawing) && record(r.process) &&
      Array.isArray(r.resources) && (!owners.has(r.diagramId) || owners.get(r.diagramId) === r.kind), '圖形版本不完整。');
    owners.set(r.diagramId, r.kind);
    const { drawing, process } = r;
    check(drawing.format === DIAGRAM_FORMATS[r.kind] && drawing.version === (r.kind === 'sequence' ? 1 : 2),
      '原圖格式或版本不符，請檢查 ' + r.revisionId);
    check((process.source === undefined || typeof process.source === 'string' || record(process.source)) &&
      (process.context === undefined || record(process.context)) &&
      (process.sourceStale === undefined || typeof process.sourceStale === 'boolean'), '方程式來源或狀態格式錯誤。');
    check(r.resources.every(e => record(e) && id(e.libraryId) && id(e.entryId) && record(e.data)), '函式庫條目不完整。');
    unique(r.resources.map(e => JSON.stringify([e.libraryId, e.entryId])));
    if (r.kind === 'sequence') {
      check(record(r.localLayouts), '缺少循序圖局部排版。');
      validateSequenceLinks(r.drawing as unknown as SequenceLayoutModel, r.localLayouts as unknown as Record<string, SequenceLayoutModel>);
    } else {
      check(Array.isArray(drawing.nodes) && Array.isArray(drawing.edges), '缺少節點或連線。');
      const groups = r.kind === 'activity' ? r.drawing.hierarchies ?? [] : r.drawing.regions;
      check(Array.isArray(groups) && groups.every(record), '缺少區域或階層資料。');
      unique(groups.map(g => g.id));
    }
  }
  for (const k of namedKinds) {
    const w = p.diagrams[k];
    if (k === 'state-machine' && record(w) && 'closed' in w && w.closed === true && Object.keys(w).length === 1) continue;
    check(record(w) && !('closed' in w) && 'kind' in w && w.kind === k, '工作區與圖種不符。');
    validateWork(p, w);
  }
  unique(p.views.map(v => JSON.stringify([v.diagramId, v.name?.trim().normalize('NFC')])));
  for (const v of p.views) {
    check(v.projectId === p.projectId, '視圖所需專案為 ' + v.projectId);
    validateWork(p, v);
  }
  for (const slot of p.parked) validateWork(p, slot.work);
}

// Reuse the existing native validators and the atomic prepare/restore boundary.
export function unpack(value: unknown) {
  validateProject(value);
  const { projectId, revisions, parked, views, sharedLibraries } = value;
  const session: Session = { ...emptySession(), projectId, revisions, parked, views, sharedLibraries, upgraded: true };
  const diagrams: Record<string, unknown> = { ...value.diagrams };
  for (const kind of namedKinds) {
    const w = value.diagrams[kind];
    if ('closed' in w) continue;
    const rev = resolveRevision(session, w);
    session.ids[kind] = w.diagramId;
    session.heads[kind] = w;
    session.selected[kind] = views.find(v => same(asWork(v), w))?.id;
    diagrams[kind] = materialize(rev, w);
  }
  return { session, native: { format: value.format, version: 1, activeDiagram: value.activeDiagram, diagrams, sharedLibraries } };
}
