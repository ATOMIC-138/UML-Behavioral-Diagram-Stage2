import type { DiagramWorkspaceHandle } from './diagramContract';

export const PROJECT_FORMAT = 'uml-behavioral-project';
const OPTIONAL_KINDS = ['block-definition', 'interaction-overview', 'internal-block'] as const;
export const PROJECT_KINDS = ['state-machine', 'sequence', 'activity', ...OPTIONAL_KINDS] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];
type DiagramSnapshot = Record<string, unknown>;
type ProjectWorkspaces = Record<ProjectKind, DiagramWorkspaceHandle>;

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

export function serializeProject(
  workspaces: ProjectWorkspaces,
  activeDiagram: ProjectKind,
  sharedLibraries?: Record<string, unknown> | null,
): string {
  const diagrams = Object.fromEntries(PROJECT_KINDS.map((kind) => {
    const workspace = workspaces[kind];
    if (!workspace.exportProjectSnapshot) throw new Error(`${kind}: workspace cannot save project data.`);
    return [kind, workspace.exportProjectSnapshot()];
  }));
  const payload: Record<string, unknown> = { format: PROJECT_FORMAT, version: 1, activeDiagram, diagrams };
  if (sharedLibraries && Object.keys(sharedLibraries).length) {
    payload.sharedLibraries = sharedLibraries;
  }
  return JSON.stringify(readProject(payload), null, 2);
}

export function prepareProject(
  value: unknown,
  workspaces: ProjectWorkspaces,
  prepareSharedLibraries?: (sharedLibraries: Record<string, unknown> | undefined) => () => void,
) {
  const project = readProject(value);
  const restoreShared = prepareSharedLibraries ? prepareSharedLibraries(project.sharedLibraries) : null;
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
    restore: () => {
      restoreShared?.();
      apply.forEach((restore) => restore());
    },
  };
}
