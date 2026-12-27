import type { ProcessTarget } from '../../conversion/processCompatibility';
import type { DiagramProcessAlgebra } from '../diagramContract';
import type { Library, RecordData } from './model';
import { movePicks, type PickedReference } from './process';

export interface ProcessDraft {
  processId: string;
  processName: string;
  referenceId: string;
  picks?: PickedReference[];
  source: string;
  contextText: string;
  target: ProcessTarget;
  project: DiagramProcessAlgebra | null;
}
export interface ProcessWorkspace {
  version: 1;
  draft?: ProcessDraft;
  issues: string[];
}

export const DEFAULT_PROCESS_EXPRESSION = 'i1 alt[g1,g2] i2';

export function hasProcessDraftEdits(draft: ProcessDraft, saved?: RecordData) {
  const source = saved?.expression ?? draft.project?.source ?? DEFAULT_PROCESS_EXPRESSION;
  const context = saved?.context ?? draft.project?.context ?? {};
  if (draft.source !== source || draft.processName !== (saved?.name ?? '') || draft.picks?.length) return true;
  try {
    const editedContext = draft.contextText.trim() ? JSON.parse(draft.contextText) : draft.project?.context ?? {};
    return JSON.stringify(editedContext) !== JSON.stringify(context);
  } catch {
    return true;
  }
}

// Follow bound identities even if the PA inspector is unmounted on a structural tab.
export function refreshDraft(draft: ProcessDraft, before: Library, after: Library): ProcessDraft {
  const old = before.processes.find(p => p.id === draft.processId);
  const owner = after.processes.find(p => p.id === draft.processId);
  const processName = old && owner?.name && old.name === draft.processName ? owner.name : draft.processName;
  let source = draft.source;
  let picks = draft.picks ?? [];
  if (old && owner && old.expression === source && !picks.length)
    return { ...draft, processName, source: String(owner.expression) };
  const saved = old ? movePicks(String(old.expression), source, old.references as PickedReference[]) : [];
  for (const ref of [...saved, ...picks].sort((a,b) => b.start - a.start)) {
    const name = after.processes.find(p => p.id === ref.targetProcessId)?.name;
    if (!name || name === ref.token || source.slice(ref.start, ref.end) !== ref.token) continue;
    const delta = name.length - ref.token.length;
    source = source.slice(0, ref.start) + name + source.slice(ref.end);
    picks = picks.map(p => p.id === ref.id ? { ...p, token: name, end: p.end + delta }
      : p.start >= ref.end ? { ...p, start: p.start + delta, end: p.end + delta } : p);
  }
  return { ...draft, source, processName, ...(picks.length ? { picks } : {}) };
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// A record removed through the manager leaves a recoverable, detached text draft.
export function snapshotDraft(draft: ProcessDraft | undefined, library: Library) {
  if (!draft) return undefined;
  const known = (id: string) => library.processes.some(p => p.id === id) ? id : '';
  return { ...draft, processId: known(draft.processId), referenceId: known(draft.referenceId) };
}

export function readProcessWorkspace(value: unknown, library?: Library): ProcessWorkspace {
  if (value === undefined) return { version: 1, issues: [] };
  if (!object(value) || value.version !== 1 || !Array.isArray(value.issues) ||
      value.issues.some(item => typeof item !== 'string')) throw Error('Invalid process workspace.');
  const draft = value.draft;
  if (draft !== undefined) {
    if (!object(draft) || ['processId','processName','referenceId','source','contextText'].some(k => typeof draft[k] !== 'string') ||
        typeof draft.target !== 'string' || !['SD','AD','SMD','IOD'].includes(draft.target))
      throw Error('Invalid PA draft.');
    const project = draft.project;
    if (draft.picks !== undefined) {
      const ids = new Set<string>();
      const text = String(draft.source);
      if (!Array.isArray(draft.picks)) throw Error('Invalid PA draft references.');
      for (const pick of draft.picks) {
        if (!object(pick) || typeof pick.id !== 'string' || !pick.id || ids.has(pick.id) ||
            typeof pick.targetProcessId !== 'string' || typeof pick.token !== 'string' ||
            typeof pick.start !== 'number' || typeof pick.end !== 'number' ||
            !Number.isInteger(pick.start) || pick.start < 0 || pick.end !== pick.start + pick.token.length ||
            text.slice(pick.start, pick.end) !== pick.token ||
            (library && !library.processes.some(p => p.id === pick.targetProcessId && p.name === pick.token)))
          throw Error('Invalid PA draft reference.');
        ids.add(pick.id);
      }
    }
    if (library && [draft.processId, draft.referenceId].some(id => id && !library.processes.some(p => p.id === id)))
      throw Error('Invalid PA draft: unknown process ID.');
    if (project !== null && (!object(project) || typeof project.source !== 'string' ||
        typeof project.name !== 'string' || !object(project.context))) throw Error('Invalid PA draft context.');
  }
  // The raw text may intentionally be incomplete PA or JSON.
  return structuredClone(value) as unknown as ProcessWorkspace;
}
