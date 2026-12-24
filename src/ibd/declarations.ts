/**
 * Structural IBD declarations beyond plain parts, ports and connectors: bound references,
 * property-specific types, connector properties, notes, and requirements proposed by interactions.
 * Every function returns a new canonical library, validated by the shared M/N/S APIs.
 */
import * as B from '../bdd/integration.mjs';
import { freshId, splitConnectorId, updateFeature } from './canonical';
import type { Id, Multiplicity } from './derived/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lib = Record<string, any>;
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const byId = (list: any[] | undefined, id: unknown) => (list ?? []).find((x) => x.id === id);
const need = (list: any[] | undefined, id: Id, what: string) => {
  const found = byId(list, id);
  if (!found) throw new Error(`Unknown ${what} ${id}.`);
  return found;
};

// ------------------------------------------------------------------------------------------------
// Bound references
// ------------------------------------------------------------------------------------------------

/** Property paths a reference on `ownerId` can be bound to (parts / references, stopping at repeated types). */
export function bindablePaths(lib: Lib, ownerId: Id, exclude?: Id, maxDepth = 4): Id[][] {
  const out: Id[][] = [];
  const visit = (owner: Id, prefix: Id[], seen: Set<Id>) => {
    if (prefix.length >= maxDepth) return;
    for (const f of lib.features ?? []) {
      if (f.ownerId !== owner || !['part', 'reference'].includes(f.kind) || f.state === 'proposed' || f.id === exclude) continue;
      const path = [...prefix, f.id];
      out.push(path);
      if (!seen.has(f.typeId)) visit(f.typeId, path, new Set([...seen, f.typeId]));
    }
  };
  visit(ownerId, [], new Set([ownerId]));
  return out;
}

/** A reference bound to the property at `path`; it takes the type and multiplicity of that property. */
export function addBoundReference(lib: Lib, ownerId: Id, name: string, path: Id[], pathMultiplicity?: Multiplicity): { lib: Lib; id: Id } {
  const target = need(lib.features, path[path.length - 1], 'property');
  const id = freshId(lib, 'R');
  const bounds = { lower: target.lower ?? 1, upper: target.upper ?? 1 };
  return {
    id,
    lib: B.editFeature(lib, { type: 'create', record: { id, ownerId, name, kind: 'boundReference', typeId: target.typeId, bounds, path: [...path], pathBounds: pathMultiplicity ?? bounds } }),
  };
}

export function rebindReference(lib: Lib, id: Id, path: Id[]): Lib {
  const target = need(lib.features, path[path.length - 1], 'property');
  return updateFeature(lib, id, { path: [...path], typeId: target.typeId });
}

// ------------------------------------------------------------------------------------------------
// Property-specific types
// ------------------------------------------------------------------------------------------------

/** Gives one property its own specialization of its type; other uses of the base type are unaffected. */
export function specializeProperty(lib: Lib, propertyId: Id, name: string): { lib: Lib; typeId: Id } {
  const p = need(lib.features, propertyId, 'property');
  if (!name.trim()) throw new Error('A name is required. / 名稱不可為空。');
  const base = need(lib.definitions, p.typeId, 'type');
  const typeId = freshId(lib, 'B');
  const relationshipId = freshId(lib, 'G', [typeId]);
  const next = B.transact(lib, [
    { op: 'create', collection: 'definitions', id: typeId, record: { id: typeId, kind: base.kind, name, ...(base.ownerId ? { ownerId: base.ownerId } : {}) } },
    { op: 'create', collection: 'relationships', id: relationshipId, record: { id: relationshipId, kind: 'generalization', sourceId: typeId, targetId: base.id } },
  ]);
  return { typeId, lib: updateFeature(next, propertyId, { localTypeId: typeId }) };
}

/** Uses an existing specialization for this property only; null returns to the base type. */
export function setPropertySpecificType(lib: Lib, propertyId: Id, typeId: Id | null): Lib {
  return updateFeature(lib, propertyId, { localTypeId: typeId ?? undefined });
}

/** Redefines an inherited value on the property's local type, leaving the base declaration as it is. */
export function redefineValue(lib: Lib, propertyId: Id, valueId: Id, value: string): Lib {
  const p = need(lib.features, propertyId, 'property');
  if (!p.localTypeId) throw new Error('Give this property its own type first.（請先建立 property-specific type）');
  const original = need(lib.features, valueId, 'value');
  if (original.ownerId === p.localTypeId) return updateFeature(lib, valueId, { defaultValue: value });
  return B.editFeature(lib, {
    type: 'create',
    record: {
      id: freshId(lib, 'F'), ownerId: p.localTypeId, kind: 'value', name: original.name, typeId: original.typeId,
      bounds: { lower: original.lower ?? 1, upper: original.upper ?? 1 }, defaultValue: value, redefinedIds: [valueId],
    },
  });
}

// ------------------------------------------------------------------------------------------------
// Connector properties and association ends
// ------------------------------------------------------------------------------------------------

/** Represents a typed connection as a property of the block owning it. */
export function addConnectorProperty(lib: Lib, derivedConnectorId: Id, name: string): Lib {
  const { contextId, connectorId } = splitConnectorId(derivedConnectorId);
  const context = need(lib.ibdContexts, contextId, 'IBD');
  const connector = need(context.connectors, connectorId, 'connector');
  const type = byId(lib.definitions, connector.typeId);
  if (type?.kind !== 'associationBlock') throw new Error('Type the connector by an association block first.（請先把 connector 的型別設為 association block）');
  if (lib.features.some((f: any) => f.kind === 'connectorProperty' && f.ibdContextId === contextId && f.connectorId === connectorId)) {
    throw new Error('This connector already has a property.（此 connector 已有 property）');
  }
  const id = freshId(lib, 'KP');
  return B.transact(lib, [{ op: 'create', collection: 'features', id, record: { id, ownerId: context.subjectId, kind: 'connectorProperty', name: name.trim() || 'link', typeId: type.id, connectorId, ibdContextId: contextId } }]);
}

export function removeConnectorProperty(lib: Lib, id: Id): Lib {
  return B.transact(lib, [{ op: 'delete', collection: 'features', id }]);
}

/** Association ends a connector typed by `typeId` can bind (association ends, or an association block's participants). */
export function associationEnds(lib: Lib, typeId: Id | null | undefined): Array<{ id: Id; name: string }> {
  if (!typeId) return [];
  const relationship = byId(lib.relationships, typeId) ?? (lib.relationships ?? []).find((r: any) => r.associationBlockId === typeId);
  const ends = (relationship?.ends ?? []).map((e: any) => ({ id: e.id, name: byId(lib.features, e.propertyId)?.name || e.role || byId(lib.definitions, e.typeId)?.name || e.id }));
  const participants = (lib.features ?? []).filter((f: any) => f.kind === 'participant' && f.ownerId === typeId).map((f: any) => ({ id: f.id, name: f.name }));
  return [...ends, ...participants];
}

// ------------------------------------------------------------------------------------------------
// Notes and constraints
// ------------------------------------------------------------------------------------------------

const splitNote = (derivedId: Id) => splitConnectorId(derivedId);

export function addNote(lib: Lib, contextId: Id, body: string, kind: 'comment' | 'constraint', annotated: string[] = []): { lib: Lib; id: Id } {
  const notes = need(lib.ibdContexts, contextId, 'IBD').notes ?? [];
  let n = 1;
  while (notes.some((x: any) => x.id === `note${n}`)) n++;
  return { id: `${contextId}::note${n}`, lib: B.editIBDContext(lib, contextId, { notes: [...copy(notes), { id: `note${n}`, body, kind, annotated }] }) };
}

export function updateNote(lib: Lib, derivedId: Id, patch: { body?: string; kind?: 'comment' | 'constraint'; annotated?: string[] }): Lib {
  const { contextId, connectorId: noteId } = splitNote(derivedId);
  const notes = copy(need(lib.ibdContexts, contextId, 'IBD').notes ?? []);
  return B.editIBDContext(lib, contextId, { notes: notes.map((n: any) => (n.id === noteId ? { ...n, ...patch } : n)) });
}

export function removeNote(lib: Lib, derivedId: Id): Lib {
  const { contextId, connectorId: noteId } = splitNote(derivedId);
  return B.editIBDContext(lib, contextId, { notes: copy(need(lib.ibdContexts, contextId, 'IBD').notes ?? []).filter((n: any) => n.id !== noteId) });
}

// ------------------------------------------------------------------------------------------------
// Behavior-first requirements
// ------------------------------------------------------------------------------------------------

/** Features an interaction proposed on a type: not declared, not drawn, listed for the designer to decide. */
export const proposalsOn = (lib: Lib, typeId: Id | null | undefined): any[] =>
  (lib.features ?? []).filter((f: any) => f.ownerId === typeId && f.state === 'proposed');

/** Turns a proposal into a declaration; where it came from stays recorded in `sourceIds`. */
export const acceptProposal = (lib: Lib, id: Id): Lib => updateFeature(lib, id, { state: 'declared' });
