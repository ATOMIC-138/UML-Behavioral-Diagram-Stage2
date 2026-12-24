import { createContext, useContext } from 'react';

export interface DeclaredOperationItem {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  signature: string;
}

export interface DeclaredSignalItem {
  id: string;
  name: string;
  ownerId?: string | null;
}

export interface StructureHandle {
  exportStructureSnapshot: () => Record<string, unknown> | null;
  prepareStructureSnapshot: (snapshot: unknown) => () => void;
}

export interface StructureContextValue {
  lib: Record<string, any> | null;
  load: (lib: any) => any;
  commit: (next: any) => any;
  update: (fn: (prev: any) => any) => any;
  readEvidence?: () => any[];
  clear: () => void;
  current: () => any;
  undo: () => any;
  redo: () => any;
  canUndo: () => boolean;
  canRedo: () => boolean;
  navigateToDiagram?: (kind: string) => void;
  /** The IBD the BDD asked to show; a new object for every request. */
  ibdRequest?: { contextId: string } | null;
  openIbd?: (contextId: string) => void;
}

export const StructureContext = createContext<StructureContextValue | null>(null);

export function useOptionalStructure(): StructureContextValue | null {
  return useContext(StructureContext);
}

export function listDeclaredOperations(lib: Record<string, any> | null): DeclaredOperationItem[] {
  if (!lib || !Array.isArray(lib.definitions) || !Array.isArray(lib.features)) return [];
  const defs = new Map<string, any>(lib.definitions.map((d: any) => [d.id, d]));
  const paramsByOp = new Map<string, any[]>();
  for (const f of lib.features) {
    if (f.kind === 'parameter') {
      const list = paramsByOp.get(f.ownerId) ?? [];
      list.push(f);
      paramsByOp.set(f.ownerId, list);
    }
  }
  const items: DeclaredOperationItem[] = [];
  for (const f of lib.features) {
    if (f.kind !== 'operation' || f.state === 'proposed') continue;
    const owner = defs.get(f.ownerId);
    const ownerName = owner?.name ?? f.ownerId;
    const params = [...(paramsByOp.get(f.id) ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const inputs = params
      .filter((p) => p.direction !== 'return')
      .map((p) => `${p.direction ?? 'in'} ${p.name}: ${defs.get(p.typeId)?.name ?? p.typeId ?? 'Any'}`);
    const ret = params.find((p) => p.direction === 'return');
    const retText = ret ? `: ${defs.get(ret.typeId)?.name ?? ret.typeId ?? ''}` : '';
    const signature = `${ownerName}.${f.name}(${inputs.join(', ')})${retText}`;
    items.push({ id: f.id, ownerId: f.ownerId, ownerName, name: f.name, signature });
  }
  return items;
}

export function listDeclaredSignals(lib: Record<string, any> | null): DeclaredSignalItem[] {
  if (!lib || !Array.isArray(lib.definitions)) return [];
  return lib.definitions
    .filter((d: any) => d.kind === 'signal')
    .map((d: any) => ({ id: d.id, name: d.name, ownerId: d.ownerId ?? null }));
}
