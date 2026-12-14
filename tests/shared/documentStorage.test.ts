import { describe, expect, it } from 'vitest';
import {
  deleteSavedStateMachine,
  listSavedStateMachines,
  loadStateMachineLayout,
  saveStateMachineLayout,
  SMD_STORAGE_PREFIX,
} from '../../src/editor/browserStorage';
import { importExternalGraph } from '../../src/model/serialization';
import {
  deleteSavedLayout,
  listSavedDiagramIds,
  loadLayout,
  saveLayout,
  STORAGE_PREFIX as SEQ_STORAGE_PREFIX,
} from '../../src/sequence/persistence/storage.js';
import {
  createBrowserDocumentStore,
  extractSavedTimestamp,
  installSharedStorageBridge,
  sanitizeDocumentName,
} from '../../src/shared/documentStorage';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Task 6 consolidated browser document storage', () => {
  it('sanitizes names across ASCII, CJK, punctuation, and fallback values', () => {
    expect(sanitizeDocumentName('  Order Flow / v2!  ')).toBe('Order-Flow-v2');
    expect(sanitizeDocumentName('訂單流程_01')).toBe('訂單流程_01');
    expect(sanitizeDocumentName('   ***   ', 'fallback-doc')).toBe('fallback-doc');
    expect(sanitizeDocumentName('a'.repeat(100), 'x', 16)).toBe('a'.repeat(16));
  });

  it('extracts timestamps from both meta.savedAt and top-level savedAt', () => {
    expect(extractSavedTimestamp({ meta: { savedAt: '2026-01-02T00:00:00.000Z' } })).toBe(
      '2026-01-02T00:00:00.000Z',
    );
    expect(extractSavedTimestamp({ savedAt: '2026-01-03T00:00:00.000Z' })).toBe(
      '2026-01-03T00:00:00.000Z',
    );
    expect(extractSavedTimestamp({})).toBe('');
  });

  it('performs CRUD, timestamp sorting, and corrupt-entry tolerance via createBrowserDocumentStore', () => {
    const storage = createMemoryStorage();
    const store = createBrowserDocumentStore<{ id: string; value: number }>({
      prefix: 'test:doc:',
      defaultName: 'doc',
      serialize: (doc, key, savedAt) => JSON.stringify({ ...doc, name: key, meta: { savedAt } }),
      parse: (raw) => {
        const parsed = JSON.parse(raw) as { id?: string; value?: number };
        return typeof parsed.id === 'string' && typeof parsed.value === 'number'
          ? { id: parsed.id, value: parsed.value }
          : null;
      },
    });

    store.save('alpha', { id: 'a', value: 1 }, storage);
    storage.setItem(
      'test:doc:beta',
      JSON.stringify({ id: 'b', value: 2, meta: { savedAt: '2099-01-01T00:00:00.000Z' } }),
    );
    storage.setItem('test:doc:broken', '{not-json');
    storage.setItem('other:prefix:ignored', '{}');

    const entries = store.list(storage);
    expect(entries.map((entry) => entry.name)).toEqual(['beta', 'alpha', 'broken']);
    expect(store.load('alpha', storage)).toEqual({ id: 'a', value: 1 });
    expect(store.load('broken', storage)).toBeNull();

    store.remove('alpha', storage);
    expect(store.load('alpha', storage)).toBeNull();
  });

  it('keeps State Machine and Sequence browser storage compatible with legacy prefixes', () => {
    const storage = createMemoryStorage();

    // State Machine via shared store
    const smDoc = importExternalGraph({
      nodes: [{ id: 's1', label: 'Idle' }],
      edges: [],
      meta: { name: 'sm-demo', source: 'a . 0' },
    });
    const smEntry = saveStateMachineLayout('Order SM', smDoc, storage);
    expect(storage.getItem(`${SMD_STORAGE_PREFIX}${smEntry.name}`)).not.toBeNull();
    expect(listSavedStateMachines(storage).map((item) => item.name)).toEqual(['Order-SM']);
    const reloadedSm = loadStateMachineLayout(smEntry.name, storage);
    expect(reloadedSm?.meta?.source).toBe('a . 0');
    deleteSavedStateMachine(smEntry.name, storage);
    expect(listSavedStateMachines(storage)).toEqual([]);

    // Sequence via shared store
    const seqModel = {
      diagramId: 'seq-order',
      title: 'Order Sequence',
      lifelines: [{ id: 'A', label: 'A', x: 120 }],
      messages: [{ id: 'm1', interaction: 'pay', sender: 'A', receiver: 'A', y: 180 }],
      fragments: [],
    };
    saveLayout(seqModel, storage);
    expect(storage.getItem(`${SEQ_STORAGE_PREFIX}seq-order`)).not.toBeNull();
    expect(listSavedDiagramIds(storage)).toEqual(['seq-order']);
    expect(loadLayout('seq-order', storage)?.lifelines[0].x).toBe(120);
    deleteSavedLayout('seq-order', storage);
    expect(listSavedDiagramIds(storage)).toEqual([]);
  });

  it('installs the shared storage bridge for classic Activity scripts', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      'adle:doc:flow1',
      JSON.stringify({ meta: { savedAt: '2026-05-01T10:00:00.000Z' } }),
    );
    installSharedStorageBridge();
    const bridge = (globalThis as Record<string, unknown>).__UML_SHARED_DOCUMENT_STORAGE__ as {
      sanitizeDocumentName: (raw: string, fallback?: string) => string;
      listPrefixedEntries: (prefix: string, store?: Storage) => Array<{ name: string; savedAt: string }>;
    };
    expect(bridge).toBeDefined();
    expect(bridge.sanitizeDocumentName('My Activity!')).toBe('My-Activity');
    expect(bridge.listPrefixedEntries('adle:doc:', storage)).toEqual([
      { name: 'flow1', savedAt: '2026-05-01T10:00:00.000Z' },
    ]);
  });
});
