import { ReferenceRegistry, type ProcessDefinition, type RegistryStorage } from './referenceRegistry';
import { listSmdDefinitions, smdDefinitionContext } from '../conversion/smdDefinitions';
import { record } from '../conversion/source';
import type { StateMachineDocument } from '../types/graph';

/** Stable key for reopening the exact standalone source revision. Projects use a
 * fresh namespace so loading a historical project never adopts another session's edits.
 * FNV-1a 64-bit is a non-security content discriminator, not an identity or permission check. */
function revisionKey(value: unknown): string {
  let hash = 0xcbf29ce484222325n;
  for (const ch of JSON.stringify(value)) hash = BigInt.asUintN(64, (hash ^ BigInt(ch.codePointAt(0)!)) * 0x100000001b3n);
  return hash.toString(16).padStart(16, '0');
}

/** Only a popup handoff joins an active project session. */
export function prepareReferenceSession(doc: StateMachineDocument, options: {
  project?: boolean; namespace?: string; storage?: RegistryStorage;
} = {}) {
  const metadata = doc.metadata ?? {};
  const modelId = typeof metadata.modelId === 'string' && metadata.modelId.trim()
    ? metadata.modelId : crypto.randomUUID();
  const saved = ReferenceRegistry.validateDefinitions(metadata.referenceDefinitions ?? []);
  const catalog = listSmdDefinitions(doc.meta?.context);
  const incoming = new Map<string, ProcessDefinition>(catalog.map(item => [item.name, item]));
  for (const item of saved) {
    const old = incoming.get(item.name);
    incoming.set(item.name, !item.context && old?.processAlgebra === item.processAlgebra
      ? { ...item, context: old.context } : item);
  }
  const namespace = options.namespace ?? (options.project
    ? `revision:${modelId}:${crypto.randomUUID()}`
    : incoming.size
      ? `standalone:${modelId}:${revisionKey([doc.meta?.source, doc.meta?.context, saved])}`
      : modelId);
  let registry: ReferenceRegistry;
  // Never consult a different revision's localStorage when joining a child.
  let browser: ProcessDefinition[] = [];
  let readError: unknown;
  if (!options.project && !options.namespace) {
    try { browser = new ReferenceRegistry(modelId, options.storage).list(); }
    catch (error) { readError = error; }
  }
  try {
    registry = new ReferenceRegistry(namespace, options.storage);
    const existing = registry.list();
    for (const [name, item] of incoming) {
      if (!existing.some(entry => entry.name === name)) registry.create(name, item.processAlgebra, item.context);
    }
  } catch (error) {
    // A storage error must not silently split the parent and a child view.
    if (options.namespace) throw error;
    readError ??= error;
    registry = ReferenceRegistry.isolated(namespace);
    registry.replaceAll([...incoming.values()]);
  }
  const nextDoc = snapshotReferences({ ...doc, metadata: { ...metadata, modelId } }, registry);
  return { nextDoc, registry, readBrowser: () => { if (readError) throw readError; return browser; } };
}

/** Materialize the current registry in a saved document, without changing usage bindings. */
export function contextWithReferences(context: Record<string, unknown> | undefined, definitions: readonly ProcessDefinition[]) {
  const catalog = record(context?.definitions);
  let changed = false;
  const next = { ...catalog };
  for (const definition of definitions) {
    const original = Object.hasOwn(catalog, definition.name) ? record(catalog[definition.name]) : {};
    if (original.kind !== 'SMD' && !definition.context) continue;
    if (original.kind === 'SMD' && original.source === definition.processAlgebra &&
        (!definition.context || JSON.stringify(smdDefinitionContext(original)) === JSON.stringify(definition.context))) continue;
    const { smdRecords: _oldRecords, sourceMap: _oldMap, ...other } = record(original.context);
    const { smdRecords: _oldTopRecords, ...otherTop } = original;
    // A new raw source invalidates its old occurrence mapping; an unchanged
    // definition keeps its original rich records. Saved child records replace them.
    Object.defineProperty(next, definition.name, { enumerable: true, configurable: true, writable: true,
      value: { ...otherTop, kind: 'SMD', source: definition.processAlgebra, context: definition.context ?? other } });
    changed = true;
  }
  return changed ? { ...context, definitions: next } : context;
}

export function snapshotReferences(doc: StateMachineDocument, registry: ReferenceRegistry): StateMachineDocument & { metadata: NonNullable<StateMachineDocument["metadata"]> & { referenceDefinitions: ProcessDefinition[] } } {
  const definitions = registry.list();
  const context = contextWithReferences(doc.meta?.context, definitions);
  return { ...doc, metadata: { ...doc.metadata, referenceDefinitions: definitions },
    ...(context !== doc.meta?.context ? { meta: { ...doc.meta, context } } : {}) };
}

/** Save the named child's synchronized PA and its own records; never store its parent's bindings. */
export function persistReferenceDocument(doc: StateMachineDocument, registry: ReferenceRegistry, name: string,
  expected?: ProcessDefinition) {
  if (expected && JSON.stringify(registry.resolve(name)) !== JSON.stringify(expected))
    throw new Error(`Reference "${name}" changed in another window. Reopen it before saving your edits.`);
  if (!doc.meta?.source || doc.meta.sourceStale) throw new Error('The edited diagram has no current process algebra. Save its reference expression in Manage References instead.');
  const { definitions: _shared, ...own } = doc.meta.context ?? {};
  return registry.update(name, doc.meta.source, own);
}
