/**
 * Version 1 IBD drawings → Structure Library.
 *
 * A v1 file names types with free text. Each part and port therefore gets its own *unresolved* type
 * (`legacyName`, drawn as `Name?`): same-named types are never merged by the importer. The designer
 * then binds each unresolved name to a declaration. The original file is kept on the imported IBD.
 */
import * as B from '../bdd/integration.mjs';
import * as M from '../bdd/structureModel.mjs';
import { wouldContainItself } from './canonical';
import { readInternalBlock } from './model';
import type { Id } from './derived/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lib = Record<string, any>;
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const byId = (list: any[] | undefined, id: unknown) => (list ?? []).find((x) => x.id === id);
const isPort = (f: any) => ['port', 'proxyPort', 'fullPort', 'ordinaryPort'].includes(f.kind);
const occurrence = (roleId: Id | null, portId: Id) => `port:${JSON.stringify([roleId, [portId]])}`;

/** Library used when no BDD library is open yet. */
export function emptyStructureLibrary(): Lib {
  const lib: Lib = M.newLibrary();
  lib.views.push({ id: 'bdd-view', name: 'Structure BDD', scope: { kind: 'all' }, geometry: {} });
  return lib;
}

/**
 * Validates a v1 file with the original reader. Parallel connectors, which v1 refused, are allowed here:
 * the library identifies connectors by ID.
 */
function readV1(source: unknown): any {
  const raw: any = typeof source === 'string' ? JSON.parse(source.replace(/^\uFEFF/, '')) : copy(source);
  const pairs = new Set<string>();
  const distinct = Array.isArray(raw?.connectors) ? raw.connectors.filter((c: any) => {
    if (!c || typeof c !== 'object') return true;
    const pair = JSON.stringify([c.source, c.target].sort());
    return pairs.has(pair) ? false : pairs.add(pair);
  }) : raw?.connectors;
  readInternalBlock(JSON.stringify({ ...raw, connectors: distinct }));
  const endpoints = new Set([...raw.parts, ...raw.ports].map((x: any) => x.id));
  const seenConnectorIds = new Set<string>();
  for (const c of raw.connectors) {
    if (typeof c?.id !== 'string' || !c.id.trim() || seenConnectorIds.has(c.id)) {
      throw new Error('Duplicate or invalid connector ID.');
    }
    seenConnectorIds.add(c.id);
    if (c.source === c.target || !endpoints.has(c.source) || !endpoints.has(c.target)) {
      throw new Error('A connector must join two different parts or ports.');
    }
  }
  return raw;
}

export function importV1(library: Lib | null, source: unknown): { lib: Lib; contextId: Id; blockId: Id; unresolved: Id[] } {
  const doc = readV1(source);
  const lib = copy(library ?? emptyStructureLibrary());
  lib.ibdContexts ??= [];
  lib.uses ??= [];
  const used = new Set<Id>([...lib.packages, ...lib.definitions, ...lib.features, ...lib.relationships, ...lib.views, ...lib.uses, ...lib.ibdContexts,
    ...lib.relationships.flatMap((r: any) => r.ends ?? [])].map((x: any) => x.id));
  /** The v1 ID when it is free in the library, else a numbered variant. */
  const claim = (wanted: string): Id => {
    let id = wanted;
    for (let n = 2; used.has(id); n++) id = `${wanted}-${n}`;
    used.add(id);
    return id;
  };
  const unresolved: Id[] = [];
  const packageId = claim('v1-import');
  lib.packages.push({ id: packageId, name: `Imported ${String(doc.blockName).trim() || 'IBD'}` });
  const blockId = claim('v1-block');
  lib.definitions.push({ id: blockId, kind: 'block', name: String(doc.blockName).trim() || 'Block', ownerId: packageId });
  const placeholder = (elementId: Id, text: string, kind: string): Id => {
    const id = claim(`v1-type-${elementId}`);
    lib.definitions.push({ id, kind, name: text.trim() || 'Untyped', ownerId: packageId, legacyName: text });
    unresolved.push(id);
    return id;
  };
  const partIds = new Map<string, Id>();
  const partTypes = new Map<string, Id>();
  for (const p of doc.parts) {
    const id = claim(p.id);
    const typeId = placeholder(p.id, p.type, 'block');
    partIds.set(p.id, id);
    partTypes.set(p.id, typeId);
    lib.features.push({ id, ownerId: blockId, kind: 'part', name: p.name, typeId, lower: 1, upper: 1 });
  }
  const ends = new Map<string, any>([...partIds].map(([v1, id]) => [v1, { roleId: id }]));
  const portSides: Record<string, string> = {};
  for (const p of doc.ports) {
    const id = claim(p.id);
    const roleId = p.partId === null ? null : partIds.get(p.partId)!;
    lib.features.push({
      id, ownerId: p.partId === null ? blockId : partTypes.get(p.partId), kind: 'port', name: p.name.trim() || p.id,
      typeId: placeholder(p.id, p.type, 'interfaceBlock'), lower: 1, upper: 1,
      portKind: ['proxy', 'full'].includes(p.kind) ? p.kind : 'ordinary',
    });
    ends.set(p.id, { roleId, portPath: [id] });
    portSides[occurrence(roleId, id)] = p.side;
  }
  const contextId = claim('v1-ibd');
  lib.ibdContexts.push({
    id: contextId, subjectId: blockId, name: 'Imported v1',
    connectors: doc.connectors.map((c: any) => ({ id: c.id, ...(c.name ? { name: c.name } : {}), source: copy(ends.get(c.source)), target: copy(ends.get(c.target)) })),
    partGeometry: Object.fromEntries(doc.parts.map((p: any) => [partIds.get(p.id)!, { x: p.x, y: p.y }])),
    portSides,
    legacyDocument: doc,
  });
  // Declares the compositions of the new parts and validates the whole library.
  return { lib: B.applyNProjection(lib, B.projectN(lib)), contextId, blockId, unresolved };
}

export interface LegacyType {
  id: Id;
  /** The text in the v1 file. */
  text: string;
  /** Properties and ports typed by it. */
  usedBy: Array<{ id: Id; name: string; port: boolean }>;
  /** Declarations with that name: suggestions only. */
  sameName: Array<{ id: Id; qualifiedName: string }>;
}

export function unresolvedTypes(lib: Lib): LegacyType[] {
  return (lib.definitions ?? []).filter((d: any) => typeof d.legacyName === 'string').map((d: any) => ({
    id: d.id,
    text: d.legacyName,
    usedBy: lib.features.filter((f: any) => f.typeId === d.id).map((f: any) => ({ id: f.id, name: f.name, port: isPort(f) })),
    sameName: lib.definitions
      .filter((x: any) => typeof x.legacyName !== 'string' && x.name === d.legacyName.trim().replace(/^~/, ''))
      .map((x: any) => ({ id: x.id, qualifiedName: M.qualifiedName(lib, x.id) })),
  }));
}

/** Ports of the unresolved type that the chosen declaration does not have (by name). */
export function missingPorts(lib: Lib, legacyId: Id, targetId: Id): string[] {
  const names = new Set(M.inheritedFeatures(lib, targetId).filter(isPort).map((f: any) => f.name));
  return lib.features.filter((f: any) => f.ownerId === legacyId && isPort(f) && !names.has(f.name)).map((f: any) => f.name);
}

/** Replaces whole IDs inside endpoint paths, occurrence keys and note anchors. */
function remapIds(value: any, map: Map<Id, Id>, key = ''): any {
  if (['body', 'name', 'legacyDocument'].includes(key)) return value;
  const text = (s: string): string => {
    if (map.has(s)) return map.get(s)!;
    if (s.startsWith('port:')) return `port:${JSON.stringify(remapIds(JSON.parse(s.slice(5)), map))}`;
    return s.split(/([/#~]|::)/).map((token) => map.get(token) ?? token).join('');
  };
  if (typeof value === 'string') return text(value);
  if (Array.isArray(value)) return value.map((x) => remapIds(x, map));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [text(k), remapIds(v, map, k)]));
  return value;
}

/**
 * Binds an unresolved v1 name to a declaration (an explicit choice). Its ports are matched to the
 * declaration's ports by name, so connector ends and port sides keep pointing at the same place.
 * Ports the declaration lacks are an error unless `addMissing` declares them there.
 */
export function bindLegacyType(lib: Lib, legacyId: Id, targetId: Id, options: { addMissing?: boolean; conjugated?: boolean } = {}): Lib {
  const legacy = byId(lib.definitions, legacyId);
  const target = byId(lib.definitions, targetId);
  if (typeof legacy?.legacyName !== 'string') throw new Error('Choose an unresolved v1 type.');
  if (!target || typeof target.legacyName === 'string') throw new Error('Choose a declared type to bind to.（請選擇已宣告的型別）');
  const missing = missingPorts(lib, legacyId, targetId);
  if (missing.length && !options.addMissing) throw new Error(`${target.name} has no port named ${missing.join(', ')}.（目標型別沒有這些 port）`);
  for (const f of lib.features) {
    if (f.typeId === legacyId && f.kind === 'part' && wouldContainItself(lib, f.ownerId, targetId)) throw new Error(`${target.name} would contain itself.（組合不可包含自己）`);
  }
  const out = copy(lib);
  const targetPorts = M.inheritedFeatures(lib, targetId).filter(isPort);
  const map = new Map<Id, Id>();
  for (const f of out.features.filter((x: any) => x.ownerId === legacyId)) {
    const match = isPort(f) ? targetPorts.find((p: any) => p.name === f.name) : undefined;
    if (match) map.set(f.id, match.id);
    else f.ownerId = targetId;
  }
  const portTypes = new Set<Id>(out.features.filter((f: any) => map.has(f.id)).map((f: any) => f.typeId));
  out.features = out.features.filter((f: any) => !map.has(f.id));
  for (const f of out.features) {
    if (f.typeId !== legacyId) continue;
    f.typeId = targetId;
    if (options.conjugated !== undefined && isPort(f)) {
      if (options.conjugated) f.conjugated = true;
      else delete f.conjugated;
    }
  }
  out.ibdContexts = out.ibdContexts.map((c: any) => ({ ...remapIds(c, map), id: c.id }));
  // Resolved: this placeholder, and those of its matched ports, are no longer used.
  const next = B.applyNProjection(out, B.projectN(out));
  const unused = [legacyId, ...portTypes].filter((id) => typeof byId(next.definitions, id)?.legacyName === 'string' && !next.features.some((f: any) => f.typeId === id));
  if (unused.length) {
    const unusedSet = new Set(unused);
    next.views = (next.views ?? []).map((v: any) => {
      const view = copy(v);
      if (view.geometry) {
        for (const key of Object.keys(view.geometry)) {
          if (unusedSet.has(key)) delete view.geometry[key];
        }
      }
      if (view.compartments) {
        for (const key of Object.keys(view.compartments)) {
          if (unusedSet.has(key)) delete view.compartments[key];
        }
      }
      if (Array.isArray(view.hiddenIds)) {
        view.hiddenIds = view.hiddenIds.filter((id: Id) => !unusedSet.has(id));
      }
      if (view.scope?.kind === 'definitions' && Array.isArray(view.scope.ids)) {
        const hadLegacy = view.scope.ids.includes(legacyId);
        const filtered = view.scope.ids.filter((id: Id) => !unusedSet.has(id));
        if (hadLegacy && !filtered.includes(targetId)) filtered.push(targetId);
        view.scope = { ...view.scope, ids: filtered };
      } else if (view.scope?.kind === 'block' && unusedSet.has(view.scope.id)) {
        view.scope = target.kind === 'block' ? { ...view.scope, id: targetId } : { kind: 'all' };
      }
      return view;
    });
  }
  return B.transact(next, unused.map((id) => ({ op: 'delete', collection: 'definitions', id })));
}
