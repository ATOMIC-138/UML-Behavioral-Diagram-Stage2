import type { DiagramWorkspaceHandle } from './diagramContract';
import { buildProject, unpack } from './namedViews/project';
import type { Session } from './namedViews/types';
import { emptySession, materialize, supportsViews } from './namedViews/store';

export const PROJECT_FORMAT = 'uml-behavioral-project';
const OPTIONAL_KINDS = ['block-definition', 'interaction-overview', 'internal-block'] as const;
export const PROJECT_KINDS = ['state-machine', 'sequence', 'activity', ...OPTIONAL_KINDS] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];
type DiagramSnapshot = Record<string, unknown>;
type ProjectWorkspaces = Record<ProjectKind, DiagramWorkspaceHandle>;
type PrepareSharedLibraries = (sharedLibraries: ProjectDocument['sharedLibraries'], diagrams: ProjectDocument['diagrams']) => () => void;

interface ProjectDocument {
  format: typeof PROJECT_FORMAT;
  version: 1;
  activeDiagram: ProjectKind;
  diagrams: Partial<Record<ProjectKind, DiagramSnapshot>>;
  sharedLibraries?: Record<string, unknown>;
}

function isRecord(value: unknown): value is DiagramSnapshot {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isProjectKind(value: unknown): value is ProjectKind {
  return PROJECT_KINDS.some((kind) => kind === value);
}

export function isProjectFile(value: unknown): boolean {
  return isRecord(value) && value.format === PROJECT_FORMAT;
}

export function readProject(value: unknown): ProjectDocument {
  if (!isRecord(value) || value.format !== PROJECT_FORMAT || value.version !== 1) {
    throw new Error('Unsupported project format or version.');
  }
  if (!isProjectKind(value.activeDiagram) || !isRecord(value.diagrams)) {
    throw new Error('Invalid project workspace data.');
  }
  const { 'state-machine': stateMachine, sequence, activity } = value.diagrams;
  if (!isRecord(stateMachine) || !isRecord(sequence) || !isRecord(activity)) {
    throw new Error('The project must contain State Machine, Sequence, and Activity diagrams.');
  }
  const diagrams: Partial<Record<ProjectKind, DiagramSnapshot>> = { 'state-machine': stateMachine, sequence, activity };
  for (const kind of OPTIONAL_KINDS) {
    if (Object.hasOwn(value.diagrams, kind)) {
      const snapshot = value.diagrams[kind];
      if (!isRecord(snapshot)) throw new Error(`Invalid ${kind} snapshot.`);
      diagrams[kind] = snapshot;
    }
  }
  if (!diagrams[value.activeDiagram]) throw new Error('Active diagram is missing from project.');
  let sharedLibraries: Record<string, unknown> | undefined;
  if (Object.hasOwn(value, 'sharedLibraries') && value.sharedLibraries !== undefined) {
    if (!isRecord(value.sharedLibraries)) throw new Error('Invalid sharedLibraries section.');
    sharedLibraries = value.sharedLibraries;
  }
  return {
    format: PROJECT_FORMAT,
    version: 1,
    activeDiagram: value.activeDiagram,
    diagrams,
    ...(sharedLibraries ? { sharedLibraries } : {}),
  };
}

function snapshotProject(
  workspaces: ProjectWorkspaces,
  activeDiagram: ProjectKind,
  sharedLibraries?: Record<string, unknown> | null,
): ProjectDocument {
  const diagrams = Object.fromEntries(PROJECT_KINDS.map((kind) => {
    const workspace = workspaces[kind];
    if (!workspace.exportProjectSnapshot) throw new Error(`${kind}: workspace cannot save project data.`);
    return [kind, workspace.exportProjectSnapshot()];
  }));
  const payload: Record<string, unknown> = { format: PROJECT_FORMAT, version: 1, activeDiagram, diagrams };
  if (sharedLibraries && Object.keys(sharedLibraries).length) {
    payload.sharedLibraries = sharedLibraries;
  }
  return readProject(payload);
}

export function serializeProject(...args: Parameters<typeof snapshotProject>): string {
  return JSON.stringify(snapshotProject(...args), null, 2);
}

export function saveSession(session: Session, ...args: Parameters<typeof snapshotProject>) {
  const native = snapshotProject(args[0], args[1], { ...session.sharedLibraries, ...args[2] });
  if (!session.upgraded && !session.views.length && !session.parked.length && session.status !== 'dirty') {
    return { text: JSON.stringify(native, null, 2), next: session };
  }
  const { project, next } = buildProject(native, args[0], session);
  return { text: JSON.stringify(project, null, 2), next };
}

export function decodeProjectFile(value: unknown) {
  if (isRecord(value) && value.version === 1 && ['views', 'revisions', 'parked'].some(k => Object.hasOwn(value, k))) {
    throw new Error('舊版專案含有命名視圖資料。請選擇原始的 v2 專案，避免遺失視圖。');
  }
  const decoded = isRecord(value) && value.version === 2 ? unpack(value) : null;
  const session = decoded?.session ?? emptySession();
  const project = readProject(decoded ? decoded.native : value);
  session.sharedLibraries = project.sharedLibraries as Session['sharedLibraries'];
  return { session, project };
}

export function prepareDecodedProject(
  { session, project }: ReturnType<typeof decodeProjectFile>,
  workspaces: ProjectWorkspaces,
  prepareSharedLibraries?: PrepareSharedLibraries,
) {
  const restoreShared = prepareSharedLibraries ? prepareSharedLibraries(project.sharedLibraries, project.diagrams) : null;
  // Check historical drawings with the same native parsers. Discard their
  // restore closures, so a bad archived drawing never replaces live work.
  const checked = new Set(Object.values(session.heads).map(w => w.revisionId));
  const targets = [...session.views, ...session.parked.map(slot => slot.work)];
  for (const revision of session.revisions) {
    if (checked.has(revision.revisionId)) continue;
    const work = targets.find(w => w.revisionId === revision.revisionId);
    if (!work) continue;
    try {
      const editor = workspaces[revision.kind];
      if (!editor.prepareProjectSnapshot) throw new Error('Workspace unavailable.');
      editor.prepareProjectSnapshot(materialize(revision, work), work);
    } catch (error) {
      throw new Error('無法準備歷史版本 ' + revision.revisionId + '。' + (error instanceof Error ? error.message : String(error)));
    }
  }
  const apply = PROJECT_KINDS.flatMap((kind) => {
    const snapshot = project.diagrams[kind];
    if (!snapshot) return [];
    try {
      const workspace = workspaces[kind];
      if (!workspace.prepareProjectSnapshot) throw new Error('Workspace cannot reopen project data.');
      return [workspace.prepareProjectSnapshot(snapshot, supportsViews(kind) ? session.heads[kind] : undefined)];
    } catch (error) {
      throw new Error(`${kind}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  // State Machine applies its reference registry first, before any diagram is replaced.
  return {
    session,
    activeDiagram: project.activeDiagram,
    restore: () => {
      restoreShared?.();
      apply.forEach((restore) => restore());
    },
  };
}

export function prepareProject(value: unknown, workspaces: ProjectWorkspaces, prepareSharedLibraries?: PrepareSharedLibraries) {
  return prepareDecodedProject(decodeProjectFile(value), workspaces, prepareSharedLibraries);
}
