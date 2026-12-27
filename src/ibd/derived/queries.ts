/**
 * Queries over the derived IBD model (see ./types.ts): lookups, inheritance with redefinition,
 * qualified names, effective flow directions, and impact previews for removals. Updates here are
 * used only to preview an edit's impact; the canonical library performs the real change.
 */
import {
  COLLECTIONS,
  emptyModel,
  type Classifier,
  type CollectionName,
  type Connector,
  type FlowDirection,
  type FlowProperty,
  type Id,
  type Multiplicity,
  type Operation,
  type Port,
  type Property,
  type IbdModel,
} from './types';

type AnyRecord = { id: Id; [key: string]: unknown };
type FeatureCollection = 'properties' | 'ports' | 'flowProperties' | 'operations';
type FeatureOf<C extends FeatureCollection> = IbdModel[C][number];

// ------------------------------------------------------------------------------------------------
// Lookups
// ------------------------------------------------------------------------------------------------

interface Index {
  byId: Map<Id, { collection: CollectionName; record: AnyRecord }>;
}
const indexes = new WeakMap<IbdModel, Index>();

function index(lib: IbdModel): Index {
  let found = indexes.get(lib);
  if (!found) {
    const byId = new Map<Id, { collection: CollectionName; record: AnyRecord }>();
    for (const collection of COLLECTIONS) {
      for (const record of lib[collection] as AnyRecord[]) byId.set(record.id, { collection, record });
    }
    found = { byId };
    indexes.set(lib, found);
  }
  return found;
}

export function findDeclaration(lib: IbdModel, id: Id) {
  return index(lib).byId.get(id);
}

export function classifier(lib: IbdModel, id: Id | null | undefined): Classifier | undefined {
  const found = id ? index(lib).byId.get(id) : undefined;
  return found?.collection === 'classifiers' ? (found.record as Classifier) : undefined;
}

export function property(lib: IbdModel, id: Id): Property | undefined {
  const found = index(lib).byId.get(id);
  return found?.collection === 'properties' ? (found.record as Property) : undefined;
}

export function port(lib: IbdModel, id: Id): Port | undefined {
  const found = index(lib).byId.get(id);
  return found?.collection === 'ports' ? (found.record as Port) : undefined;
}

export function connector(lib: IbdModel, id: Id): Connector | undefined {
  const found = index(lib).byId.get(id);
  return found?.collection === 'connectors' ? (found.record as Connector) : undefined;
}

export function nameOf(lib: IbdModel, id: Id | null | undefined): string {
  const found = id ? index(lib).byId.get(id) : undefined;
  const name = found?.record.name;
  return typeof name === 'string' ? name : '';
}

/** `Pkg::Sub::Name` from the package chain (cycle-safe). */
export function qualifiedName(lib: IbdModel, id: Id): string {
  const parts: string[] = [];
  const seen = new Set<Id>();
  let current = findDeclaration(lib, id)?.record as { name?: unknown; ownerId?: unknown } | undefined;
  while (current) {
    parts.unshift(String(current.name ?? ''));
    const owner = typeof current.ownerId === 'string' ? current.ownerId : null;
    if (!owner || seen.has(owner)) break;
    seen.add(owner);
    current = lib.packages.find((p) => p.id === owner) as { name?: unknown; ownerId?: unknown } | undefined;
  }
  return parts.join('::');
}

/** The short name, or the qualified name when another classifier has the same short name. */
export function typeLabel(lib: IbdModel, id: Id | null | undefined): string {
  const c = classifier(lib, id);
  if (!c) return '';
  // An unresolved v1 name: kept as written, marked, and never treated as the same-named declaration.
  if (c.legacyName !== undefined) return `${c.name}?`;
  const clash = lib.classifiers.some((other) => other.id !== c.id && other.legacyName === undefined && other.name === c.name);
  return clash ? qualifiedName(lib, c.id) : c.name;
}

/** All general classifiers, nearest first (cycle-safe). */
export function generalsOf(lib: IbdModel, id: Id): Classifier[] {
  const out: Classifier[] = [];
  const seen = new Set<Id>([id]);
  const queue = [...(classifier(lib, id)?.generals ?? [])];
  while (queue.length) {
    const next = queue.shift()!;
    if (seen.has(next)) continue;
    seen.add(next);
    const general = classifier(lib, next);
    if (!general) continue;
    out.push(general);
    queue.push(...(general.generals ?? []));
  }
  return out;
}

export function isSpecializationOf(lib: IbdModel, specific: Id, general: Id): boolean {
  return specific === general || generalsOf(lib, specific).some((c) => c.id === general);
}

export interface ResolvedFeature<T> {
  record: T;
  /** The classifier declaring it, when inherited. */
  inheritedFrom?: Id;
}

/**
 * Owned and inherited features of a classifier. An inherited feature is replaced by an owned (or
 * nearer inherited) one that redefines it; the same inherited feature is listed once even when it
 * arrives through two generalization paths.
 */
export function featuresOf<C extends FeatureCollection>(
  lib: IbdModel,
  classifierId: Id | null | undefined,
  collection: C,
): Array<ResolvedFeature<FeatureOf<C>>> {
  if (!classifierId) return [];
  const records = lib[collection] as Array<FeatureOf<C>>;
  const owned = records.filter((r) => r.ownerId === classifierId);
  const out: Array<ResolvedFeature<FeatureOf<C>>> = owned.map((record) => ({ record }));
  const redefined = new Set(owned.flatMap(redefinedIds));
  const listed = new Set(owned.map((r) => r.id));
  for (const general of generalsOf(lib, classifierId)) {
    for (const record of records.filter((r) => r.ownerId === general.id)) {
      for (const id of redefinedIds(record)) redefined.add(id);
      if (listed.has(record.id) || redefined.has(record.id)) continue;
      listed.add(record.id);
      out.push({ record, inheritedFrom: general.id });
    }
  }
  return out;
}

/** IDs a feature redefines (`redefines` plus any further `alsoRedefines`). */
export function redefinedIds(record: unknown): Id[] {
  const r = record as { redefines?: Id; alsoRedefines?: Id[] };
  return [...(r.redefines ? [r.redefines] : []), ...(r.alsoRedefines ?? [])];
}

/**
 * The effective feature of a classifier that stands for `id`: the feature itself, or the owned or
 * inherited feature that redefines it (directly or through a chain of redefinitions). A stored path
 * keeps the general feature's ID, so it stays valid in every specialization.
 */
export function resolveRedefined<C extends FeatureCollection>(
  lib: IbdModel,
  classifierId: Id | null | undefined,
  collection: C,
  id: Id,
): ResolvedFeature<FeatureOf<C>> | undefined {
  const effective = featuresOf(lib, classifierId, collection);
  const replaced = new Set<Id>([id]);
  for (let grew = true; grew;) {
    const hit = effective.find((f) => replaced.has(f.record.id));
    if (hit) return hit;
    grew = false;
    for (const record of lib[collection] as Array<FeatureOf<C>>) {
      if (!replaced.has(record.id) && redefinedIds(record).some((r) => replaced.has(r))) { replaced.add(record.id); grew = true; }
    }
  }
  return undefined;
}

export function multiplicityText(m: Multiplicity | undefined): string {
  if (!m) return '';
  if (m.lower === m.upper) return `[${m.lower}]`;
  return `[${m.lower}..${m.upper}]`;
}

export function parseMultiplicity(text: string): Multiplicity | undefined {
  const t = text.trim().replace(/^\[|\]$/g, '').trim();
  if (!t) return undefined;
  if (t === '*') return { lower: 0, upper: '*' };
  const m = /^(\d+)\s*(?:\.\.\s*(\d+|\*))?$/.exec(t);
  if (!m) return undefined;
  const lower = Number(m[1]);
  const upper = m[2] === undefined ? lower : m[2] === '*' ? '*' : Number(m[2]);
  if (upper !== '*' && upper < lower) return undefined;
  return { lower, upper };
}

const REVERSE: Record<FlowDirection, FlowDirection> = { in: 'out', out: 'in', inout: 'inout' };

/** Flow properties a port exchanges, with directions reversed for a conjugated port. */
export function effectiveFlows(lib: IbdModel, p: Port): Array<{ flow: FlowProperty; direction: FlowDirection }> {
  return featuresOf(lib, p.typeId, 'flowProperties').map(({ record }) => ({
    flow: record,
    direction: p.isConjugated ? REVERSE[record.direction] : record.direction,
  }));
}

/** One direction for the port symbol: every flow the same way, else `inout`; null without flows. */
export function portDirection(lib: IbdModel, p: Port): FlowDirection | null {
  const directions = new Set(effectiveFlows(lib, p).map((f) => f.direction));
  if (!directions.size) return null;
  return directions.size === 1 ? [...directions][0] : 'inout';
}

/** Directed features (operations / receptions) of the port's type, reversed for a conjugated port. */
export function effectiveFeatures(lib: IbdModel, p: Port): Array<{ operation: Operation; direction: string }> {
  const flip = { provided: 'required', required: 'provided', providedRequired: 'providedRequired' } as const;
  return featuresOf(lib, p.typeId, 'operations').map(({ record }) => {
    // The canonical library spells "provided and required" as `combined`.
    const stored = (record.featureDirection as string | undefined) ?? 'provided';
    const d = (stored === 'combined' ? 'providedRequired' : stored) as keyof typeof flip;
    return { operation: record, direction: p.isConjugated ? flip[d] : d };
  });
}

export function usagesOf(lib: IbdModel, id: Id) {
  return lib.usages.filter((u) => u.rolePath.includes(id) || u.portId === id || u.operationId === id);
}

// ------------------------------------------------------------------------------------------------
// Updates (pure)
// ------------------------------------------------------------------------------------------------

export function newId(lib: IbdModel, prefix: string, taken: Iterable<Id> = []): Id {
  const used = new Set<Id>([...index(lib).byId.keys(), ...taken]);
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export function addRecord<C extends CollectionName>(lib: IbdModel, collection: C, record: IbdModel[C][number]): IbdModel {
  if (findDeclaration(lib, record.id)) throw new Error(`ID ${record.id} is already used.`);
  return { ...lib, [collection]: [...(lib[collection] as unknown[]), record] };
}

export function updateRecord(lib: IbdModel, id: Id, patch: Record<string, unknown>): IbdModel {
  const found = findDeclaration(lib, id);
  if (!found) throw new Error(`No declaration ${id}.`);
  const collection = found.collection;
  return {
    ...lib,
    [collection]: (lib[collection] as AnyRecord[]).map((r) => {
      if (r.id !== id) return r;
      const next: AnyRecord = { ...r, ...patch, id };
      for (const [k, v] of Object.entries(patch)) if (v === undefined) delete next[k];
      return next;
    }),
  };
}

export const rename = (lib: IbdModel, id: Id, name: string) => updateRecord(lib, id, { name });

export function setConnectorEnd(lib: IbdModel, connectorId: Id, end: 0 | 1, path: Id[]): IbdModel {
  const c = connector(lib, connectorId);
  if (!c) throw new Error(`No connector ${connectorId}.`);
  const other = c.ends[end === 0 ? 1 : 0];
  if (JSON.stringify(other.path) === JSON.stringify(path)) throw new Error('A connector must join two different ends.');
  const ends = c.ends.map((e, i) => (i === end ? { ...e, path: [...path] } : e)) as Connector['ends'];
  return updateRecord(lib, connectorId, { ends });
}

export interface Impact {
  /** What is removed with the declarations. */
  removed: Array<{ id: Id; collection: CollectionName; name: string }>;
  /** What stays but changes (untyped, generalization dropped…). */
  changed: Array<{ id: Id; collection: CollectionName; name: string; change: string }>;
}

const label = (collection: CollectionName, r: AnyRecord) =>
  String(r.name ?? '') || (collection === 'connectors' ? `connector ${r.id}` : collection === 'itemFlows' ? `item flow ${r.id}` : r.id);

/**
 * Removes declarations and everything that cannot exist without them:
 * owned features, connectors whose end path passes through them, their item flows, IUT bindings to
 * them. Properties / ports typed by a removed classifier become untyped; generalizations are dropped.
 */
export function removeDeclarations(lib: IbdModel, ids: Id[]): { library: IbdModel; impact: Impact } {
  const removed = new Set<Id>();
  const queue = [...ids];
  while (queue.length) {
    const id = queue.pop()!;
    if (removed.has(id) || !findDeclaration(lib, id)) continue;
    removed.add(id);
    for (const c of ['properties', 'ports', 'flowProperties', 'operations'] as const) {
      for (const r of lib[c] as AnyRecord[]) if (r.ownerId === id) queue.push(r.id);
    }
    // A bound reference cannot outlive the path it is bound to.
    for (const p of lib.properties) if (p.boundTo?.includes(id)) queue.push(p.id);
    for (const c of lib.classifiers) if (c.ownerId === id) queue.push(c.id);
    for (const p of lib.packages) if (p.ownerId === id) queue.push(p.id);
    for (const c of lib.connectors) {
      if (c.ownerId === id || c.ends.some((e) => e.path.includes(id))) queue.push(c.id);
    }
    for (const f of lib.itemFlows) if (f.connectorId === id) queue.push(f.id);
    for (const u of lib.usages) if (u.rolePath.includes(id) || u.portId === id || u.operationId === id) queue.push(u.id);
    for (const n of lib.comments) if (n.ownerId === id) queue.push(n.id);
  }
  const impact: Impact = { removed: [], changed: [] };
  for (const id of removed) {
    const { collection, record } = findDeclaration(lib, id)!;
    impact.removed.push({ id, collection, name: label(collection, record) });
    const represented = collection === 'connectors' ? (record as unknown as Connector).property : undefined;
    if (represented) impact.removed.push({ id: represented.id, collection: 'properties', name: `connector property ${represented.name}` });
  }
  const next: IbdModel = { ...lib };
  for (const collection of COLLECTIONS) {
    (next as Record<string, unknown>)[collection] = (lib[collection] as AnyRecord[])
      .filter((r) => !removed.has(r.id))
      .map((r) => {
        let out = r;
        if (typeof r.typeId === 'string' && removed.has(r.typeId)) {
          out = { ...out, typeId: null };
          impact.changed.push({ id: r.id, collection, name: label(collection, r), change: 'type removed' });
        }
        if (Array.isArray(r.generals) && r.generals.some((g: Id) => removed.has(g))) {
          out = { ...out, generals: (r.generals as Id[]).filter((g) => !removed.has(g)) };
          impact.changed.push({ id: r.id, collection, name: label(collection, r), change: 'generalization removed' });
        }
        for (const key of ['provided', 'required', 'conveyed'] as const) {
          if (Array.isArray(r[key]) && (r[key] as Id[]).some((x) => removed.has(x))) {
            out = { ...out, [key]: (r[key] as Id[]).filter((x) => !removed.has(x)) };
            impact.changed.push({ id: r.id, collection, name: label(collection, r), change: `${key} reference removed` });
          }
        }
        if (collection === 'comments' && (r.annotated as Id[]).some((x) => removed.has(x))) {
          out = { ...out, annotated: (r.annotated as Id[]).filter((x) => !removed.has(x)) };
        }
        return out;
      });
  }
  return { library: next, impact };
}

/** What `removeDeclarations` would do, without doing it. */
export function impactOf(lib: IbdModel, ids: Id[]): Impact {
  return removeDeclarations(lib, ids).impact;
}

// ------------------------------------------------------------------------------------------------
// Reading / validation (lossless: unknown fields are kept)
// ------------------------------------------------------------------------------------------------

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function readIbdModel(value: unknown): IbdModel {
  if (!isRecord(value) || value.format !== 'ibd-derived-model' || value.version !== 1) {
    throw new Error('Unsupported Structure Library format or version.');
  }
  const lib = { ...emptyModel(), ...structuredClone(value) } as IbdModel;
  const ids = new Set<Id>();
  for (const collection of COLLECTIONS) {
    const records = lib[collection] as unknown;
    if (!Array.isArray(records)) throw new Error(`Structure Library: ${collection} must be a list.`);
    for (const r of records) {
      if (!isRecord(r) || typeof r.id !== 'string' || !r.id.trim()) throw new Error(`Structure Library: a ${collection} record has no ID.`);
      if (ids.has(r.id)) throw new Error(`Structure Library: ID ${r.id} is used twice.`);
      ids.add(r.id);
    }
  }
  for (const c of lib.connectors) {
    if (!Array.isArray(c.ends) || c.ends.length !== 2 || c.ends.some((e) => !isRecord(e) || !Array.isArray(e.path) || !e.path.length)) {
      throw new Error(`Connector ${c.id} needs two ends with a path.`);
    }
    if (c.ends.some((e) => e.path.some((step) => !ids.has(step)))) throw new Error(`Connector ${c.id} refers to a missing declaration.`);
  }
  for (const f of lib.itemFlows) {
    if (!lib.connectors.some((c) => c.id === f.connectorId)) throw new Error(`Item flow ${f.id} has no realizing connector.`);
  }
  return lib;
}

// ------------------------------------------------------------------------------------------------
// Store
// ------------------------------------------------------------------------------------------------

/** What the IBD needs from the shared library service. */
export interface IbdModelStore {
  read(): IbdModel;
  update(change: (library: IbdModel) => IbdModel): IbdModel;
  subscribe(listener: (library: IbdModel) => void): () => void;
}

export function createInMemoryModelStore(initial: IbdModel = emptyModel()): IbdModelStore {
  let current = initial;
  const listeners = new Set<(library: IbdModel) => void>();
  return {
    read: () => current,
    update(change) {
      const next = change(current);
      if (next !== current) {
        current = next;
        for (const listener of listeners) listener(current);
      }
      return current;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
