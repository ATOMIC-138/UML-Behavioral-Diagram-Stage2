/**
 * Consolidated browser document storage infrastructure (Task 6).
 *
 * Unifies the duplicated localStorage persistence logic previously spread across
 * State Machine (`smd:layout:`), Sequence (`dsd:layout:`), Activity (`adle:doc:`),
 * and the unified project store (`uml:project:`), while preserving each editor's
 * legacy storage key prefix and internal document format.
 */

export interface StoredDocumentEntry {
  name: string;
  savedAt: string;
}

export interface BrowserDocumentStoreOptions<T> {
  prefix: string;
  defaultName: string;
  sanitizeKey?: (raw: string) => string;
  serialize: (doc: T, key: string, savedAt: string) => string;
  parse: (raw: string) => T | null;
  extractSavedAt?: (parsed: Record<string, unknown>) => string;
}

export interface BrowserDocumentStore<T> {
  readonly prefix: string;
  save: (name: string, doc: T, storage?: Storage) => StoredDocumentEntry;
  load: (name: string, storage?: Storage) => T | null;
  list: (storage?: Storage) => StoredDocumentEntry[];
  remove: (name: string, storage?: Storage) => void;
}

/** Resolves an injected Storage instance or safely falls back to `globalThis.localStorage`. */
export function resolveBrowserStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Normalizes a document or project name for safe storage keys and filenames.
 * Preserves Unicode letters/digits (including CJK), underscores, and hyphens.
 */
export function sanitizeDocumentName(raw: string, fallback = 'untitled', maxLength = 64): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength);
  return cleaned || fallback;
}

/** Extracts an ISO timestamp from either `meta.savedAt` or top-level `savedAt`. */
export function extractSavedTimestamp(parsed: Record<string, unknown>): string {
  const meta = parsed.meta;
  if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
    const metaSavedAt = (meta as Record<string, unknown>).savedAt;
    if (typeof metaSavedAt === 'string') return metaSavedAt;
  }
  return typeof parsed.savedAt === 'string' ? parsed.savedAt : '';
}

/** Creates a typed browser Storage repository sharing one common persistence implementation. */
export function createBrowserDocumentStore<T>(
  options: BrowserDocumentStoreOptions<T>,
): BrowserDocumentStore<T> {
  const {
    prefix,
    defaultName,
    sanitizeKey = (raw: string) => sanitizeDocumentName(raw, defaultName),
    serialize,
    parse,
    extractSavedAt = extractSavedTimestamp,
  } = options;

  return {
    prefix,

    save(name: string, doc: T, storage?: Storage): StoredDocumentEntry {
      const store = resolveBrowserStorage(storage);
      if (!store) throw new Error('Browser localStorage is unavailable.');
      const keyName = sanitizeKey(name);
      const savedAt = new Date().toISOString();
      const serialized = serialize(doc, keyName, savedAt);
      store.setItem(`${prefix}${keyName}`, serialized);
      return { name: keyName, savedAt };
    },

    load(name: string, storage?: Storage): T | null {
      if (!name) return null;
      const store = resolveBrowserStorage(storage);
      if (!store) return null;
      const raw = store.getItem(`${prefix}${name}`);
      if (!raw) return null;
      try {
        return parse(raw);
      } catch {
        return null;
      }
    },

    list(storage?: Storage): StoredDocumentEntry[] {
      const store = resolveBrowserStorage(storage);
      if (!store) return [];
      const items: StoredDocumentEntry[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (!key || !key.startsWith(prefix)) continue;
        const name = key.slice(prefix.length);
        let savedAt = '';
        try {
          const parsed = JSON.parse(store.getItem(key) ?? '{}');
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            savedAt = extractSavedAt(parsed as Record<string, unknown>);
          }
        } catch {
          // Ignore malformed entry metadata while still listing the key.
        }
        items.push({ name, savedAt });
      }
      items.sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.name.localeCompare(b.name));
      return items;
    },

    remove(name: string, storage?: Storage): void {
      if (!name) return;
      const store = resolveBrowserStorage(storage);
      if (!store) return;
      store.removeItem(`${prefix}${name}`);
    },
  };
}

/**
 * Exposes shared storage utilities to classic script engines (e.g. `public/activity-lib/storage.js`)
 * so that non-bundled scripts reuse the exact same normalization and prefix-listing rules.
 */
export function installSharedStorageBridge(): void {
  if (typeof globalThis === 'undefined') return;
  (globalThis as Record<string, unknown>).__UML_SHARED_DOCUMENT_STORAGE__ = {
    resolveBrowserStorage,
    sanitizeDocumentName,
    extractSavedTimestamp,
    listPrefixedEntries(prefix: string, storage?: Storage): StoredDocumentEntry[] {
      return createBrowserDocumentStore<unknown>({
        prefix,
        defaultName: 'untitled',
        serialize: (value) => JSON.stringify(value),
        parse: (raw) => JSON.parse(raw),
      }).list(storage);
    },
  };
}
