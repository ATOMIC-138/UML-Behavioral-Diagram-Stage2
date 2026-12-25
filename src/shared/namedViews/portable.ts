import type { NamedView, ProjectV2, Session, ViewFile } from './types';
import { validateViewRecord, validateWork } from './project';
import { asWork, checkName, newId, resolveRevision, same, switchWork } from './store';

const format = 'uml-named-view';

export function isViewFile(value: unknown) {
  return !!value && typeof value === 'object' && 'format' in value && value.format === format;
}

function fields(value: object, allowed: string[]) {
  if (Object.keys(value).some(k => !allowed.includes(k))) {
    throw new Error('視圖包含不支援的欄位。請使用 Export View 匯出單一視圖。');
  }
}

export function readViewFile(value: unknown): NamedView {
  if (!isViewFile(value) || (value as ViewFile).version !== 1) throw new Error('不支援的視圖檔格式或版本。請使用 v1。');
  const file = value as ViewFile;
  fields(file, ['format', 'version', 'view']);
  const v = file.view;
  validateViewRecord(v);
  fields(v, ['version','id','name','kind','projectId','diagramId','revisionId','display','camera']);
  fields(v.camera, ['canvas','pan','center','scale','scroll']);
  fields(v.camera.canvas, ['width','height']);
  fields(v.camera.center, ['x','y']);
  fields(v.camera.pan, ['x','y']);
  fields(v.display, v.kind === 'sequence'
    ? ['depth','frames','focusPath','showFrame','externalContext','returnViews']
    : v.kind === 'state-machine' ? ['rootId','depth','expansion','modes','depthConvention','showExternalConnections'] : ['rootId','depth','expansion']);
  return structuredClone(v);
}

export function exportView(s: Session, view: NamedView) {
  if (s.projectId !== view.projectId) throw new Error('視圖不屬於目前專案。');
  validateWork(s, view);
  const file: ViewFile = { format, version: 1, view };
  readViewFile(file);
  return JSON.stringify(file, null, 2);
}

// Only a missing dependency is recoverable by locating another file. A
// conflicting identity or broken display must never fall back to a full graph.
export function needsProject(s: Session, view: NamedView) {
  if (s.projectId !== view.projectId || !s.revisions.some(r => r.revisionId === view.revisionId)) return true;
  validateWork(s, view);
  return false;
}

export function withLocatedRevision(current: Session, located: Session, view: NamedView) {
  if (needsProject(located, view)) throw new Error('所選專案不含下方指定的圖形版本。請選擇另一份專案。');
  if (current.projectId !== located.projectId) return located;
  if (!needsProject(current, view)) return current;
  const revision = resolveRevision(located, view);
  if (current.revisions.some(r => r.diagramId === revision.diagramId && r.kind !== revision.kind)) {
    throw new Error('這個圖形 ID 已由其他圖種使用。');
  }
  return { ...current, revisions: [...current.revisions, revision] };
}

export function importOptions(s: Session, view: NamedView) {
  if (needsProject(s, view)) throw new Error('需要專案 ' + view.projectId + ' 的版本 ' + view.revisionId);
  const byId = s.views.find(v => v.id === view.id);
  const byName = s.views.find(v => v.diagramId === view.diagramId && v.name === view.name);
  if (byId && same(byId, view)) return { mode: 'open' as const, existing: byId };
  if (!byId && !byName) return { mode: 'add' as const };
  const existing = byId ?? byName;
  const replace = existing?.diagramId === view.diagramId && (!byId || !byName || byId === byName);
  return { mode: 'conflict' as const, existing: replace ? existing : undefined };
}

export type ImportChoice = 'open' | 'add' | 'copy' | 'replace';
export function mergeView(s: Session, incoming: NamedView, choice: ImportChoice, name = '') {
  const { mode, existing } = importOptions(s, incoming);
  if (mode === 'open' && choice === 'open') return { session: s, target: existing! };
  const replace = choice === 'replace' && mode === 'conflict' && existing;
  if (!replace && !(choice === 'copy' && mode === 'conflict') && !(choice === 'add' && mode === 'add'))
    throw new Error('清單已變更，請重新確認匯入方式。');
  const target: NamedView = {
    ...structuredClone(incoming),
    id: replace ? replace.id : choice === 'copy' ? newId() : incoming.id,
    name: checkName(s, incoming.diagramId, choice === 'copy' ? name : incoming.name, replace ? replace.id : undefined),
  };
  const views = replace ? s.views.map(v => v.id === target.id ? target : v) : [...s.views, target];
  return { session: { ...s, views, status: 'dirty' as const }, target };
}

// Stage an unopened project and the requested view in one transaction. Do
// not first install the project and risk failing on its requested detail.
export function stageLocatedProject(project: ProjectV2, session: Session, target: NamedView): ProjectV2 {
  const head = session.heads[target.kind];
  const current = head && { revision: resolveRevision(session, head), work: head };
  const next = switchWork(session, current ?? null, target);
  return { ...project, activeDiagram: target.kind, views: next.views, parked: next.parked, revisions: next.revisions,
    diagrams: { ...project.diagrams, [target.kind]: asWork(target) } };
}
