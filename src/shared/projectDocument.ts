import type { DiagramWorkspaceHandle } from './diagramContract';
import {
  createBrowserDocumentStore,
  sanitizeDocumentName,
  type StoredDocumentEntry,
} from './documentStorage';

export const PROJECT_FORMAT = 'uml-behavioral-project';
export const PROJECT_STORAGE_PREFIX = 'uml:project:';
export const PROJECT_KINDS = ['state-machine', 'sequence', 'activity', 'block-definition', 'interaction-overview'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];
export type SavedProjectEntry = StoredDocumentEntry;
type DiagramSnapshot = Record<string, unknown>;
type ProjectWorkspaces = Record<ProjectKind, DiagramWorkspaceHandle>;

export interface ProjectMeta {
  name?: string;
  savedAt?: string;
}

export interface ProjectDocument {
  format: typeof PROJECT_FORMAT;
  version: 1;
  activeDiagram: ProjectKind;
  meta?: ProjectMeta;
  diagrams: Partial<Record<ProjectKind, DiagramSnapshot>>;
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

export function sanitizeProjectName(raw: string): string {
  return sanitizeDocumentName(raw, 'behavioral-diagrams');
}

function normalizeProjectMeta(value: unknown): ProjectMeta | undefined {
  if (!isRecord(value)) return undefined;
  const meta: ProjectMeta = {};
  if (typeof value.name === 'string' && value.name.trim()) meta.name = value.name.trim();
  if (typeof value.savedAt === 'string' && value.savedAt.trim()) meta.savedAt = value.savedAt.trim();
  return Object.keys(meta).length > 0 ? meta : undefined;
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
  for (const kind of ['block-definition', 'interaction-overview'] as const) {
    if (Object.hasOwn(value.diagrams, kind)) {
      const snapshot = value.diagrams[kind];
      if (!isRecord(snapshot)) throw new Error(`Invalid ${kind} snapshot.`);
      diagrams[kind] = snapshot;
    }
  }
  if (!diagrams[value.activeDiagram]) throw new Error('Active diagram is missing from project.');
  const meta = normalizeProjectMeta(value.meta);
  return {
    format: PROJECT_FORMAT,
    version: 1,
    activeDiagram: value.activeDiagram,
    ...(meta ? { meta } : {}),
    diagrams,
  };
}

export function buildProjectDocument(
  workspaces: ProjectWorkspaces,
  activeDiagram: ProjectKind,
  meta?: ProjectMeta,
): ProjectDocument {
  const diagrams = Object.fromEntries(PROJECT_KINDS.map((kind) => {
    const workspace = workspaces[kind];
    if (!workspace.exportProjectSnapshot) throw new Error(`${kind}: workspace cannot save project data.`);
    return [kind, workspace.exportProjectSnapshot()];
  }));
  return readProject({ format: PROJECT_FORMAT, version: 1, activeDiagram, ...(meta ? { meta } : {}), diagrams });
}

export function serializeProject(
  workspaces: ProjectWorkspaces,
  activeDiagram: ProjectKind,
  meta?: ProjectMeta,
): string {
  return JSON.stringify(buildProjectDocument(workspaces, activeDiagram, meta), null, 2);
}

export function prepareProject(value: unknown, workspaces: ProjectWorkspaces) {
  const project = readProject(value);
  const apply = PROJECT_KINDS.flatMap((kind) => {
    const snapshot = project.diagrams[kind];
    if (!snapshot) return [];
    try {
      const workspace = workspaces[kind];
      if (!workspace.prepareProjectSnapshot) throw new Error('Workspace cannot reopen project data.');
      return [workspace.prepareProjectSnapshot(snapshot)];
    } catch (error) {
      throw new Error(`${kind}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  // State Machine applies its reference registry first, before any diagram is replaced.
  return {
    activeDiagram: project.activeDiagram,
    meta: project.meta,
    restore: () => apply.forEach((restore) => restore()),
  };
}

const projectStore = createBrowserDocumentStore<ProjectDocument>({
  prefix: PROJECT_STORAGE_PREFIX,
  defaultName: 'behavioral-diagrams',
  sanitizeKey: sanitizeProjectName,
  serialize: (project, key, savedAt) =>
    JSON.stringify(
      readProject({
        ...project,
        meta: {
          ...project.meta,
          name: key,
          savedAt,
        },
      }),
      null,
      2,
    ),
  parse: (raw) => readProject(JSON.parse(raw)),
});

export function saveProjectToBrowser(
  name: string,
  workspaces: ProjectWorkspaces,
  activeDiagram: ProjectKind,
  storage?: Storage,
): SavedProjectEntry {
  const project = buildProjectDocument(workspaces, activeDiagram, { name: sanitizeProjectName(name) });
  return projectStore.save(name, project, storage);
}

export function loadProjectFromBrowser(name: string, storage?: Storage): ProjectDocument | null {
  return projectStore.load(name, storage);
}

export function listSavedProjects(storage?: Storage): SavedProjectEntry[] {
  return projectStore.list(storage);
}

export function deleteSavedProject(name: string, storage?: Storage): void {
  projectStore.remove(name, storage);
}
