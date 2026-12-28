import { collections, type Collection } from './model';

/** Raw, uncommitted record text is project-local, not part of the exchange format. */
export type LibraryDraft = {
  kind: Collection;
  id: string | null;
  text: string;
  original?: string;
  stale?: boolean;
};
type Workspace = { version: 1; drafts: { key: string; draft: LibraryDraft }[] };

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function snapshotLibraryDraftWorkspace(drafts: ReadonlyMap<string, LibraryDraft>): Workspace {
  return { version: 1, drafts: Array.from(drafts, ([key, draft]) => ({ key, draft: { ...draft } })) };
}

/** Validate the envelope before project restore, while allowing incomplete JSON text for recovery. */
export function readLibraryDraftWorkspace(value: unknown): Map<string, LibraryDraft> {
  if (value === undefined) return new Map();
  if (!object(value) || value.version !== 1 || !Array.isArray(value.drafts))
    throw Error('Invalid library manager draft workspace.');
  const result = new Map<string, LibraryDraft>();
  for (const entry of value.drafts) {
    if (!object(entry) || typeof entry.key !== 'string' || !entry.key || !object(entry.draft))
      throw Error('Invalid library manager draft entry.');
    const { key, draft } = entry;
    const { kind, id, text, original, stale } = draft;
    if (!collections.some(k => k === kind) || !(id === null || (typeof id === 'string' && id.trim())) ||
      typeof text !== 'string' || (original !== undefined && typeof original !== 'string') ||
      (stale !== undefined && typeof stale !== 'boolean') ||
      (id !== null && (key !== JSON.stringify([kind,id]) || typeof original !== 'string')) ||
      (id === null && (key.startsWith('[') || original !== undefined)) ||
      result.has(key)) throw Error('Invalid library manager draft entry.');
    // Raw text is deliberately not parsed. A deleted source is restored as stale by the manager.
    result.set(key, { kind: kind as Collection, id: id as string | null, text,
      ...(original !== undefined ? { original } : {}), ...(stale !== undefined ? { stale } : {}) });
  }
  return result;
}
