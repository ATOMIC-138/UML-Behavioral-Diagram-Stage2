/** Task 4: one shared interaction definition store, independent of diagram geometry. */
export const INTERACTION_STORAGE_KEY = 'uml-stage2:shared-interactions:v1';
export const INTERACTION_FIELDS = [
  ['name', 'Interaction name'], ['caller', 'Caller'], ['callee', 'Callee'],
  ['operation', 'Operation'], ['arguments', 'Arguments (verbatim)'],
  ['returnValues', 'Return values (verbatim)'], ['guard', 'Guard'],
  ['behaviorRef', 'Behavior reference'],
];

const text = value => typeof value === 'string' ? value : '';
export function normalizeDefinition(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid interaction definition');
  const result = {};
  for (const [key] of INTERACTION_FIELDS) {
    if (value[key] !== undefined && typeof value[key] !== 'string') throw new Error(`Invalid interaction ${key}`);
    result[key] = text(value[key]);
  }
  if (!result.name.trim()) throw new Error('Interaction name is required');
  return result;
}

/** Legacy names are only suggestions; equal labels do not imply semantic identity. */
export function interactionDraft(kind, element) {
  if (!['state-machine', 'sequence', 'activity'].includes(kind)) throw new Error('Unknown diagram kind');
  return {
    name: kind === 'state-machine' ? text(element.label || element.sourceText || element.triggers?.join(', '))
      : text(element.label || element.interaction),
    caller: kind === 'sequence' ? text(element.sender) : '',
    callee: kind === 'sequence' ? text(element.receiver) : '',
    operation: '', arguments: '', returnValues: '',
    guard: kind === 'activity' ? '' : text(element.guard), behaviorRef: '',
  };
}

/** Single catalog of definitions; diagram elements persist only explicit sharedInteractionId references. */
export function createInteractionCatalog(storage) {
  let items = new Map();
  let storageError = '';
  function validateCatalog(raw) {
    if (!raw || raw.format !== 'stage2-interactions' || raw.version !== 1 || !Array.isArray(raw.definitions)) {
      throw new Error('Unsupported interaction catalog');
    }
    const result = new Map();
    for (const item of raw.definitions) {
      if (!item || typeof item.id !== 'string' || !item.id.trim() || result.has(item.id)) throw new Error('Invalid or duplicate interaction ID');
      result.set(item.id, { id: item.id, ...normalizeDefinition(item) });
    }
    return result;
  }
  function payload(map = items) { return { format: 'stage2-interactions', version: 1, definitions: [...map.values()] }; }
  function commit(next) {
    // On failure keep in-memory state unchanged; never silently discard stored definitions.
    if (storageError) throw new Error(storageError);
    if (storage) storage.setItem(INTERACTION_STORAGE_KEY, JSON.stringify(payload(next)));
    items = next;
  }
  if (storage) {
    try {
      const raw = storage.getItem(INTERACTION_STORAGE_KEY);
      if (raw !== null) items = validateCatalog(JSON.parse(raw));
    } catch (error) { storageError = `Catalog could not be read: ${error.message}. Export/recover the existing browser data before editing.`; }
  }
  return {
    list: () => [...items.values()].map(item => ({ ...item })),
    get: id => items.has(id) ? { ...items.get(id) } : undefined,
    getError: () => storageError,
    create(value) {
      const fields = normalizeDefinition(value);
      let id;
      do { id = `interaction-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`; } while (items.has(id));
      commit(new Map(items).set(id, { id, ...fields }));
      return id;
    },
    update(id, value, expected) {
      const old = items.get(id);
      if (!old) throw new Error('Interaction definition not found');
      if (expected && JSON.stringify(old) !== JSON.stringify(expected)) throw new Error('Definition changed; reload before editing.');
      commit(new Map(items).set(id, { id, ...normalizeDefinition(value) }));
    },
    exportJson: () => JSON.stringify(payload(), null, 2),
    importJson(json) {
      const incoming = validateCatalog(JSON.parse(json));
      const next = new Map(items);
      for (const [id, value] of incoming) {
        if (next.has(id) && JSON.stringify(next.get(id)) !== JSON.stringify(value)) throw new Error(`Conflicting definition: ${id}`);
        next.set(id, value);
      }
      commit(next);
    },
  };
}

let singleton;
export function getInteractionCatalog() {
  if (!singleton) {
    let storage;
    try { storage = globalThis.localStorage; } catch { /* browser storage unavailable: session only */ }
    singleton = createInteractionCatalog(storage);
  }
  return singleton;
}
