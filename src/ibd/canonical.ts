/**
 * IBD ⇄ canonical structure library (M/N/S V2: src/bdd/structureModel.mjs + src/bdd/integration.mjs).
 *
 * The canonical library is the only authority. This module
 *  - derives the IBD read model (./derived/types.ts) and an IBD view from it, and
 *  - performs every IBD edit through the canonical, validated APIs
 *    (B.editFeature for properties / ports, B.transact for definitions, B.editIBDContext for
 *    connectors, item flows and view state).
 *
 * Storage used in an `ibdContexts[]` entry (all optional, kept by the V2 reader):
 *   connectors[]   {id, source, target, name, kind, typeId, directed, itemFlows[]}
 *                  endpoint = {roleId, portPath?, rolePath? (nested parts), role?, multiplicity?}
 *   partGeometry   {pathKey: {x, y, width?, height?}}    (top-level keys are role IDs, as before)
 *   portSides      {occurrenceId: side}                   (unchanged format, top-level occurrences)
 *   portGeometry   {pathKey: {side, offset?}}            (any occurrence, incl. nested; wins)
 *   notes[]        {id, body, kind, annotated[]}         (occurrence paths or derived connector IDs)
 *   name, hidden[], expanded[], compartments{}, bends{}, labels{}
 */
import * as B from '../bdd/integration.mjs';
import { emptyModel, type ClassifierKind, type Connector, type Id, type IbdModel, type Multiplicity, type PortKind, type PropertyKind } from './derived/types';
import { featuresOf } from './derived/queries';
import { newView, pathKey, keyPath, type IbdView, type PortSide } from './derived/view';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lib = Record<string, any>;
type Endpoint = { roleId?: Id | null; rolePath?: Id[]; portPath?: Id[]; role?: string; multiplicity?: Multiplicity; associationEndId?: Id; [k: string]: unknown };
type Ctx = Record<string, any>;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const byId = (list: any[] | undefined, id: unknown) => (list ?? []).find((x) => x.id === id);

const PORT_KINDS: Record<string, PortKind> = { proxyPort: 'proxy', fullPort: 'full', ordinaryPort: 'ordinary' };
const isPortKind = (kind: string) => kind === 'port' || kind in PORT_KINDS;
const PROPERTY_KINDS = new Set(['part', 'reference', 'value', 'boundReference']);

function classifierKind(kind: string): ClassifierKind {
  if (kind === 'block' || kind === 'interfaceBlock' || kind === 'interface' || kind === 'valueType' || kind === 'signal' || kind === 'actor') return kind as ClassifierKind;
  if (kind === 'associationBlock' || kind === 'constraintBlock') return 'block';
  return 'dataType';
}

/** Redefined features in either stored spelling (`redefinesId` or `redefinedIds`). */
const redefinedBy = (f: any): Id[] => [...new Set<Id>([...(f.redefinesId ? [f.redefinesId] : []), ...(f.redefinedIds ?? [])])];

const multiplicity = (f: any): Multiplicity => ({
  lower: f.lower ?? f.bounds?.lower ?? 1,
  upper: f.upper ?? f.bounds?.upper ?? 1,
});

/** Occurrence path of an endpoint (roles, then ports), relative to the connector's owner. */
export function endpointPath(e: Endpoint): Id[] {
  const roles = e.rolePath?.length ? e.rolePath : e.roleId ? [e.roleId] : [];
  return [...roles, ...(e.portPath ?? [])];
}

/** The opposite: split a relative path into role steps and port steps. */
export function pathEndpoint(lib: Lib, path: Id[]): Endpoint {
  const feature = (id: Id) => byId(lib.features, id);
  let split = 0;
  while (split < path.length && PROPERTY_KINDS.has(feature(path[split])?.kind)) split++;
  const roles = path.slice(0, split);
  const ports = path.slice(split);
  const out: Endpoint = { roleId: roles[0] ?? null };
  if (roles.length > 1) out.rolePath = roles;
  if (ports.length) out.portPath = ports;
  return out;
}

/** Derived connector ID: the storing context and the connector's ID within it. */
export const derivedConnectorId = (contextId: Id, connectorId: Id) => `${contextId}::${connectorId}`;
export function splitConnectorId(id: Id): { contextId: Id; connectorId: Id } {
  const at = id.indexOf('::');
  return { contextId: id.slice(0, at), connectorId: id.slice(at + 2) };
}

/** Occurrence ID used by `portSides` (unchanged M/N/S format). */
const occurrenceId = (roleId: Id | null, portPath: Id[]) => 'port:' + JSON.stringify([roleId, portPath]);
function occurrencePath(occurrence: string): Id[] | null {
  if (!occurrence.startsWith('port:')) return null;
  try {
    const [roleId, portPath] = JSON.parse(occurrence.slice(5)) as [Id | null, Id[]];
    return [...(roleId ? [roleId] : []), ...portPath];
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------------------------------------
// Derived read model
// ------------------------------------------------------------------------------------------------

export function toIbdModel(lib: Lib): IbdModel {
  const model = emptyModel();
  const live = (f: any) => f.state !== 'proposed';
  model.packages = (lib.packages ?? []).map((p: any) => ({ id: p.id, name: p.name, ownerId: p.ownerId ?? null }));
  const generals = new Map<Id, Id[]>();
  for (const r of lib.relationships ?? []) {
    if (r.kind === 'generalization') generals.set(r.sourceId, [...(generals.get(r.sourceId) ?? []), r.targetId]);
  }
  model.classifiers = (lib.definitions ?? []).map((d: any) => {
    const unit = d.unitId ? byId(lib.definitions, d.unitId) : undefined;
    const owned = (kind: string) => (lib.features ?? []).filter((f: any) => f.ownerId === d.id && f.kind === kind && live(f));
    return {
      id: d.id,
      kind: classifierKind(d.kind),
      name: d.name,
      ownerId: byId(lib.packages, d.ownerId) ? d.ownerId : null,
      generals: generals.get(d.id) ?? [],
      ...(d.abstract ? { isAbstract: true } : {}),
      ...(typeof d.legacyName === 'string' ? { legacyName: d.legacyName } : {}),
      ...(unit ? { unit: unit.symbol ?? unit.name } : {}),
      behaviors: owned('behavior').map((b: any) => ({ id: b.id, name: b.name, classifierBehavior: b.behaviorRole === 'classifier' })),
      constraints: owned('constraint').map((c: any) => ({ id: c.id, name: c.name, expression: c.expression ?? '' })),
      sourceKind: d.kind,
    };
  });
  for (const f of lib.features ?? []) {
    if (!live(f)) continue;
    if (PROPERTY_KINDS.has(f.kind)) {
      model.properties.push({
        id: f.id,
        ownerId: f.ownerId,
        name: f.name,
        kind: (f.kind === 'boundReference' ? 'reference' : f.kind) as PropertyKind,
        typeId: f.localTypeId ?? f.typeId ?? null,
        multiplicity: multiplicity(f),
        // `defaultValue` is the shared field (BDD); `default` was written by earlier IBD versions.
        ...(f.defaultValue != null || f.default != null
          ? { defaultValue: String(f.defaultValue ?? f.default) }
          : f.defaultLiteralId ? { defaultValue: byId(lib.features, f.defaultLiteralId)?.name ?? '' } : {}),
        ...(redefinedBy(f).length ? { redefines: redefinedBy(f)[0], alsoRedefines: redefinedBy(f).slice(1) } : {}),
        ...(f.subsetIds?.length ? { subsets: [...f.subsetIds] } : {}),
        ...(f.localTypeId && f.typeId ? { specificType: { baseTypeId: f.typeId } } : {}),
        ...(f.kind === 'boundReference' && f.path?.length ? { boundTo: [...f.path], ...(f.pathBounds ? { boundMultiplicity: { ...f.pathBounds } } : {}) } : {}),
        source: { status: 'declared', source: 'structure library' },
      });
    } else if (isPortKind(f.kind)) {
      model.ports.push({
        id: f.id,
        ownerId: f.ownerId,
        name: f.name,
        typeId: f.typeId ?? null,
        kind: PORT_KINDS[f.kind] ?? (f.portKind as PortKind) ?? 'ordinary',
        ...(f.conjugated ? { isConjugated: true } : {}),
        multiplicity: multiplicity(f),
        ...(f.providedInterfaceIds?.length ? { provided: [...f.providedInterfaceIds] } : {}),
        ...(f.requiredInterfaceIds?.length ? { required: [...f.requiredInterfaceIds] } : {}),
        ...(redefinedBy(f).length ? { redefines: redefinedBy(f)[0], alsoRedefines: redefinedBy(f).slice(1) } : {}),
      });
    } else if (f.kind === 'flow') {
      model.flowProperties.push({ id: f.id, ownerId: f.ownerId, name: f.name, direction: f.direction ?? 'inout', typeId: f.typeId ?? null });
    } else if (f.kind === 'operation' || f.kind === 'reception') {
      const params = (lib.features ?? []).filter((p: any) => p.kind === 'parameter' && p.ownerId === f.id).sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0));
      model.operations.push({
        id: f.id, ownerId: f.ownerId, name: f.name, kind: f.kind,
        parameters: params.map((p: any) => ({ name: p.name, direction: p.direction, typeId: p.typeId ?? null })),
        ...(f.featureDirection ? { featureDirection: f.featureDirection } : {}),
      });
    }
  }
  for (const c of lib.ibdContexts ?? []) {
    for (const k of c.connectors ?? []) {
      const id = derivedConnectorId(c.id, k.id);
      const end = (e: Endpoint, suffix: string) => ({
        id: `${id}:${suffix}`,
        path: endpointPath(e),
        ...(e.multiplicity ? { multiplicity: e.multiplicity } : {}),
        ...(e.role ? { role: e.role } : {}),
        ...(e.associationEndId ? { associationEndId: e.associationEndId } : {}),
      });
      const represented = (lib.features ?? []).find((f: any) => f.kind === 'connectorProperty' && f.ibdContextId === c.id && f.connectorId === k.id);
      const connector: Connector = {
        id, ownerId: c.subjectId, name: k.name ?? '',
        ends: [end(k.source, 'a'), end(k.target, 'b')],
        ...(k.kind === 'binding' ? { kind: 'binding' as const } : {}),
        ...(k.typeId ? { typeId: k.typeId } : {}),
        ...(k.directed ? { directed: true } : {}),
        ...(represented ? { property: { id: represented.id, name: represented.name, typeId: represented.typeId ?? null } } : {}),
      };
      model.connectors.push(connector);
      for (const f of k.itemFlows ?? []) {
        model.itemFlows.push({
          id: `${id}~${f.id}`, connectorId: id, sourceEnd: f.sourceEnd === 1 ? 1 : 0,
          conveyed: [...(f.conveyedIds ?? [])],
          ...(f.itemProperty ? { itemProperty: { name: f.itemProperty.name, typeId: f.itemProperty.typeId ?? null } } : {}),
        });
      }
    }
  }
  for (const c of lib.ibdContexts ?? []) {
    for (const n of c.notes ?? []) {
      model.comments.push({ id: `${c.id}::${n.id}`, ownerId: c.subjectId, body: n.body, kind: n.kind === 'constraint' ? 'constraint' : 'comment', annotated: [...n.annotated] });
    }
  }
  model.associations = (lib.relationships ?? []).filter((r: any) => r.kind === 'association').map((r: any) => ({
    id: r.id, name: r.name ?? '',
    ends: (r.ends ?? []).map((e: any) => ({ id: e.id, role: byId(lib.features, e.propertyId)?.name ?? e.role ?? '', typeId: e.typeId, ...(e.lower != null || e.upper != null ? { multiplicity: multiplicity(e) } : {}) })),
  }));
  model.usages = (lib.uses ?? []).map((u: any) => ({
    id: u.id,
    interactionId: u.source?.interactionId ?? u.interactionId ?? u.id,
    ...(u.source?.workspace || u.callSite ? { callSite: u.callSite ?? u.source?.workspace } : {}),
    contextId: u.contextId,
    rolePath: u.roleId ? [u.roleId] : [],
    ...(u.portId ? { portId: u.portId } : {}),
    ...(u.operationId ? { operationId: u.operationId } : {}),
  }));
  return model;
}

/** The IBD view stored in an ibdContexts entry. */
export function contextView(context: Ctx): IbdView {
  const view = newView(context.id, context.subjectId, context.name ?? '');
  view.hidden = [...(context.hidden ?? [])];
  view.expanded = [...(context.expanded ?? [])];
  view.compartments = copy(context.compartments ?? {});
  view.layout = copy(context.partGeometry ?? {});
  for (const [occurrence, side] of Object.entries(context.portSides ?? {})) {
    const path = occurrencePath(occurrence);
    if (path) view.ports[pathKey(path)] = { side: side as PortSide };
  }
  for (const [key, g] of Object.entries(context.portGeometry ?? {})) view.ports[key] = copy(g as { side: PortSide; offset?: number });
  view.bends = copy(context.bends ?? {});
  view.labels = copy(context.labels ?? {});
  return view;
}

/** ibdContexts patch for a changed view (top-level port sides also kept in the original portSides). */
export function viewPatch(lib: Lib, view: IbdView): Record<string, unknown> {
  const portSides: Record<string, PortSide> = {};
  const portGeometry: Record<string, { side: PortSide; offset?: number }> = {};
  for (const [key, g] of Object.entries(view.ports)) {
    const path = keyPath(key);
    const e = pathEndpoint(lib, path);
    if (!e.rolePath && e.portPath?.length) portSides[occurrenceId(e.roleId ?? null, e.portPath)] = g.side;
    if (e.rolePath || g.offset !== undefined) portGeometry[key] = copy(g);
  }
  return {
    name: view.name,
    hidden: [...view.hidden],
    expanded: [...view.expanded],
    compartments: copy(view.compartments),
    partGeometry: copy(view.layout),
    portSides,
    portGeometry,
    bends: copy(view.bends),
    labels: copy(view.labels),
  };
}

export const saveView = (lib: Lib, view: IbdView): Lib => {
  if (!byId(lib.ibdContexts, view.id)) throw new Error(`Unknown IBD view ${view.id}.`);
  return B.editIBDContext(lib, view.id, viewPatch(lib, view));
};

// ------------------------------------------------------------------------------------------------
// Structural edits (canonical, validated)
// ------------------------------------------------------------------------------------------------

export function freshId(lib: Lib, prefix: string, alsoTaken: Iterable<Id> = []): Id {
  const records = [
    ...(lib.packages ?? []), ...(lib.definitions ?? []), ...(lib.features ?? []), ...(lib.relationships ?? []),
    ...(lib.uses ?? []), ...(lib.ibdContexts ?? []),
  ];
  const used = new Set<Id>([...alsoTaken, ...records.map((r: any) => r.id)]);
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

const isDefinition = (lib: Lib, id: Id) => !!byId(lib.definitions, id);

export function renameDeclaration(lib: Lib, id: Id, name: string): Lib {
  // A role may be unnamed (": Type"); its ID keeps it distinct.
  const role = ['part', 'reference', 'boundReference'].includes(byId(lib.features, id)?.kind);
  if (!name.trim() && !role) throw new Error('A name is required. / 名稱不可為空。');
  if (isDefinition(lib, id)) return B.transact(lib, [{ op: 'update', collection: 'definitions', id, patch: { name } }]);
  return B.editFeature(lib, { type: 'update', id, patch: { name } });
}

/** Property / port field changes (identity fields — id, kind, owner — are immutable). */
/**
 * True when a part of type `typeId` owned by `ownerId` would make `ownerId` contain itself (directly, through
 * nested parts, or through inheritance) — a composition cycle, which has no finite instance.
 */
export function wouldContainItself(lib: Lib, ownerId: Id, typeId: Id): boolean {
  const model = toIbdModel(lib);
  const seen = new Set<Id>();
  const queue = [typeId];
  while (queue.length) {
    const id = queue.shift()!;
    if (id === ownerId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const { record } of featuresOf(model, id, 'properties')) if (record.kind === 'part' && record.typeId) queue.push(record.typeId);
    for (const general of model.classifiers.find((c) => c.id === id)?.generals ?? []) queue.push(general);
  }
  return false;
}

export function updateFeature(lib: Lib, id: Id, patch: Record<string, unknown>): Lib {
  const feature = byId(lib.features, id);
  if (feature?.kind === 'part' && typeof patch.typeId === 'string' && wouldContainItself(lib, feature.ownerId, patch.typeId)) {
    throw new Error(`A ${byId(lib.definitions, feature.ownerId)?.name ?? feature.ownerId} cannot contain itself as a part; use a reference.（組合不可包含自己，請改用 reference）`);
  }
  // The feature API clones patches as JSON, which loses `undefined`: a cleared field is removed here instead.
  const set = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
  const cleared = Object.keys(patch).filter((key) => patch[key] === undefined);
  let next = Object.keys(set).length ? B.editFeature(lib, { type: 'update', id, patch: set }) : lib;
  if (cleared.length) {
    next = copy(next);
    const target = byId(next.features, id);
    if (!target) throw new Error(`Unknown feature ${id}.`);
    for (const key of cleared) delete target[key];
    next = B.validateIntegrated(next);
  }
  return next;
}

/** The default value, in the field the BDD reads (a value linked to an enumeration literal becomes a plain one). */
export function setDefaultValue(lib: Lib, id: Id, value: string): Lib {
  return updateFeature(lib, id, { default: undefined, defaultLiteralId: undefined, defaultValue: value || undefined });
}

export function setMultiplicity(lib: Lib, id: Id, m: Multiplicity): Lib {
  return updateFeature(lib, id, { bounds: { lower: m.lower, upper: m.upper } });
}

export function setPortKind(lib: Lib, id: Id, kind: PortKind): Lib {
  return updateFeature(lib, id, { portKind: kind });
}

export function addType(lib: Lib, kind: string, name: string): { lib: Lib; id: Id } {
  const id = freshId(lib, kind === 'block' ? 'B' : kind === 'interfaceBlock' || kind === 'interface' ? 'I' : kind === 'signal' ? 'T' : 'V');
  const ownerId = lib.packages?.[0]?.id;
  return { id, lib: B.transact(lib, [{ op: 'create', collection: 'definitions', id, record: { id, kind, name, ...(ownerId ? { ownerId } : {}) } }]) };
}

/** A part / reference / value on `ownerId` (a part also gets its composition, as the BDD does). */
export function addProperty(lib: Lib, ownerId: Id, kind: PropertyKind, name: string, typeId: Id): { lib: Lib; id: Id } {
  if (kind === 'part' && wouldContainItself(lib, ownerId, typeId)) {
    throw new Error(`A ${byId(lib.definitions, ownerId)?.name ?? ownerId} cannot contain itself as a part; use a reference.（組合不可包含自己，請改用 reference）`);
  }
  const id = freshId(lib, kind === 'value' ? 'F' : 'R');
  return { id, lib: B.editFeature(lib, { type: 'create', record: { id, ownerId, name, kind, typeId, bounds: { lower: 1, upper: 1 } } }) };
}

/** A port declared on a type: every use of the type shows it. */
export function addPort(lib: Lib, ownerId: Id, name: string, typeId: Id): { lib: Lib; id: Id } {
  const id = freshId(lib, 'P');
  return {
    id,
    lib: B.editFeature(lib, { type: 'create', record: { id, ownerId, name, kind: 'port', portKind: 'ordinary', typeId, bounds: { lower: 1, upper: 1 } } }),
  };
}

export function addFlowProperty(lib: Lib, ownerId: Id, name: string, direction: 'in' | 'out' | 'inout', typeId: Id): Lib {
  const id = freshId(lib, 'IF');
  return B.editFeature(lib, { type: 'create', record: { id, ownerId, name, kind: 'flow', direction, typeId, bounds: { lower: 1, upper: 1 } } });
}

function editConnectors(lib: Lib, contextId: Id, change: (connectors: any[]) => any[]): Lib {
  const context = byId(lib.ibdContexts, contextId);
  if (!context) throw new Error(`Unknown IBD context ${contextId}.`);
  return B.editIBDContext(lib, contextId, { connectors: change(copy(context.connectors ?? [])) });
}

/** The context that stores connectors owned by `blockId` (the view's own, else one for that block). */
export function storageContext(lib: Lib, blockId: Id, preferred?: Id): { lib: Lib; contextId: Id } {
  const pref = preferred ? byId(lib.ibdContexts, preferred) : undefined;
  if (pref?.subjectId === blockId) return { lib, contextId: pref.id };
  const found = (lib.ibdContexts ?? []).find((c: any) => c.subjectId === blockId);
  if (found) return { lib, contextId: found.id };
  const id = freshId(lib, 'IBD');
  return { lib: B.createIBDContext(lib, id, blockId), contextId: id };
}

/** Connects two relative occurrence paths inside `ownerId`'s structure. */
export function addConnector(lib: Lib, ownerId: Id, a: Id[], b: Id[], preferredContext?: Id, name = ''): { lib: Lib; id: Id } {
  if (pathKey(a) === pathKey(b)) throw new Error('Choose two different parts or ports. / 請選兩個不同的 part 或 port。');
  const storage = storageContext(lib, ownerId, preferredContext);
  // Connector IDs are unique within their context (and kept clear of every other ID).
  const taken = (byId(storage.lib.ibdContexts, storage.contextId)?.connectors ?? []).map((c: any) => c.id);
  const connectorId = freshId(storage.lib, 'wire', taken);
  const next = editConnectors(storage.lib, storage.contextId, (list) => [
    ...list,
    { id: connectorId, ...(name ? { name } : {}), source: pathEndpoint(storage.lib, a), target: pathEndpoint(storage.lib, b) },
  ]);
  return { lib: next, id: derivedConnectorId(storage.contextId, connectorId) };
}

export function updateConnector(lib: Lib, derivedId: Id, change: (connector: any) => any): Lib {
  const { contextId, connectorId } = splitConnectorId(derivedId);
  return editConnectors(lib, contextId, (list) => list.map((c) => (c.id === connectorId ? change(c) : c)));
}

/** Reconnects one end; the connector keeps its ID and its other end. */
export function reconnectEnd(lib: Lib, derivedId: Id, end: 0 | 1, path: Id[]): Lib {
  return updateConnector(lib, derivedId, (c) => {
    const key = end === 0 ? 'source' : 'target';
    const other = end === 0 ? c.target : c.source;
    if (pathKey(endpointPath(other)) === pathKey(path)) throw new Error('A connector must join two different ends.');
    const keep = { ...(c[key].role ? { role: c[key].role } : {}), ...(c[key].multiplicity ? { multiplicity: c[key].multiplicity } : {}), ...(c[key].associationEndId ? { associationEndId: c[key].associationEndId } : {}) };
    return { ...c, [key]: { ...pathEndpoint(lib, path), ...keep } };
  });
}

export function removeConnector(lib: Lib, derivedId: Id): Lib {
  const { contextId, connectorId } = splitConnectorId(derivedId);
  return editConnectors(withoutConnectorProperties(detachNotes(lib, (a) => a === derivedId), (c, k) => c === contextId && k === connectorId), contextId, (list) => list.filter((c) => c.id !== connectorId));
}

export function addItemFlow(lib: Lib, derivedId: Id, sourceEnd: 0 | 1, conveyedIds: Id[]): Lib {
  return updateConnector(lib, derivedId, (c) => {
    const flows = c.itemFlows ?? [];
    let n = flows.length + 1;
    while (flows.some((f: any) => f.id === `flow${n}`)) n++;
    return { ...c, itemFlows: [...flows, { id: `flow${n}`, sourceEnd, conveyedIds }] };
  });
}

export function updateItemFlow(lib: Lib, derivedFlowId: Id, patch: Record<string, unknown>): Lib {
  const [connectorDerived, flowId] = derivedFlowId.split('~');
  return updateConnector(lib, connectorDerived, (c) => ({
    ...c,
    itemFlows: (c.itemFlows ?? []).map((f: any) => {
      if (f.id !== flowId) return f;
      const next = { ...f, ...patch };
      for (const [k, v] of Object.entries(patch)) if (v === undefined) delete next[k];
      return next;
    }),
  }));
}

export function removeItemFlow(lib: Lib, derivedFlowId: Id): Lib {
  const [connectorDerived, flowId] = derivedFlowId.split('~');
  return updateConnector(lib, connectorDerived, (c) => ({ ...c, itemFlows: (c.itemFlows ?? []).filter((f: any) => f.id !== flowId) }));
}

/** Notes stay when what they annotate is removed; only the dangling anchor goes. */
function detachNotes(lib: Lib, gone: (anchor: string) => boolean): Lib {
  if (!(lib.ibdContexts ?? []).some((c: any) => c.notes?.length)) return lib;
  const out = copy(lib);
  for (const c of out.ibdContexts) for (const n of c.notes ?? []) n.annotated = n.annotated.filter((a: string) => !gone(a));
  return out;
}

/** Connector properties of removed connectors go with them (they represent nothing else). */
function withoutConnectorProperties(lib: Lib, gone: (contextId: Id, connectorId: Id) => boolean): Lib {
  const doomed = new Set<Id>((lib.features ?? []).filter((f: any) => f.kind === 'connectorProperty' && gone(f.ibdContextId, f.connectorId)).map((f: any) => f.id));
  if (!doomed.size) return lib;
  const out = copy(lib);
  out.features = out.features.filter((f: any) => !doomed.has(f.id));
  for (const r of [...out.definitions, ...out.relationships]) if (r.connectorPropertyIds) r.connectorPropertyIds = r.connectorPropertyIds.filter((id: Id) => !doomed.has(id));
  return out;
}

/** Drops connectors (every context) whose endpoint path passes through one of `ids`, and view data of those paths. */
function withoutReferences(lib: Lib, ids: Set<Id>): Lib {
  let out = detachNotes(copy(lib), (a) => keyPath(a).some((id) => ids.has(id)));
  const lost = new Set<string>();
  const touches = (key: string) => keyPath(key).some((id) => ids.has(id));
  for (const c of out.ibdContexts ?? []) {
    for (const k of c.connectors ?? []) if ([k.source, k.target].some((e: Endpoint) => endpointPath(e).some((id) => ids.has(id)))) lost.add(derivedConnectorId(c.id, k.id));
    c.connectors = (c.connectors ?? []).filter((k: any) => !lost.has(derivedConnectorId(c.id, k.id)));
    for (const field of ['partGeometry', 'portGeometry', 'bends', 'labels', 'compartments'] as const) {
      if (!c[field]) continue;
      for (const key of Object.keys(c[field])) if (touches(key.split('#')[0])) delete c[field][key];
    }
    if (c.portSides) for (const key of Object.keys(c.portSides)) if ((occurrencePath(key) ?? []).some((id) => ids.has(id))) delete c.portSides[key];
    for (const field of ['hidden', 'expanded'] as const) if (c[field]) c[field] = c[field].filter((k: string) => !touches(k));
  }
  out.uses = (out.uses ?? []).filter((u: any) => !ids.has(u.roleId) && !ids.has(u.portId));
  out = withoutConnectorProperties(out, (c, k) => lost.has(derivedConnectorId(c, k)));
  return detachNotes(out, (a) => lost.has(a));
}

/** "Remove this role": the property, its connections, its view data and its IUT bindings. */
export function removeRole(lib: Lib, roleId: Id): Lib {
  // References bound through the role go first: their path would dangle.
  let next = lib;
  for (const f of lib.features ?? []) {
    if (f.kind === 'boundReference' && f.id !== roleId && f.path?.includes(roleId) && byId(next.features, f.id)) next = removeRole(next, f.id);
  }
  return B.editFeature(withoutReferences(next, new Set([roleId])), { type: 'delete', id: roleId });
}

/** "Delete the shared declaration" of a port (and its nested ports) — affects every use of the type. */
export function deletePort(lib: Lib, portId: Id): Lib {
  const doomed: Id[] = [];
  const collect = (id: Id) => {
    for (const f of lib.features ?? []) if (f.ownerId === id) collect(f.id);
    doomed.push(id);
  };
  collect(portId);
  let next = withoutReferences(lib, new Set(doomed));
  for (const id of doomed) next = B.editFeature(next, { type: 'delete', id });
  return next;
}

export function createView(lib: Lib, subjectId: Id, name = ''): { lib: Lib; id: Id } {
  const id = freshId(lib, 'IBD');
  let next = B.createIBDContext(lib, id, subjectId);
  if (name) next = B.editIBDContext(next, id, { name });
  return { lib: next, id };
}
