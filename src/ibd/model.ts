import { DIAGRAM_FORMATS } from '../shared/diagramContract';
import type { Point } from '../types/graph';

export const PORT_SIDES = ['left', 'right', 'top', 'bottom'] as const;
export type PortSide = (typeof PORT_SIDES)[number];
export type Part = Point & { id: string; name: string; type: string };
export type Port = { id: string; name: string; type: string; partId: string | null; side: PortSide };
export type Connector = { id: string; name: string; source: string; target: string };

export interface InternalBlockDocument {
  format: (typeof DIAGRAM_FORMATS)['internal-block'];
  version: 1;
  blockName: string;
  parts: Part[];
  ports: Port[];
  connectors: Connector[];
}

export function newInternalBlock(): InternalBlockDocument {
  return {
    format: DIAGRAM_FORMATS['internal-block'], version: 1, blockName: 'System',
    parts: [], ports: [], connectors: [],
  };
}

export function nextElementId(doc: InternalBlockDocument, prefix: 'part' | 'port' | 'connector'): string {
  const ids = new Set([...doc.parts, ...doc.ports, ...doc.connectors].map(({ id }) => id));
  let index = 1;
  while (ids.has(`${prefix}-${index}`)) index++;
  return `${prefix}-${index}`;
}

export function removeElement(doc: InternalBlockDocument, id: string): InternalBlockDocument {
  const removed = new Set([id, ...doc.ports.filter((port) => port.partId === id).map((port) => port.id)]);
  return {
    ...doc,
    parts: doc.parts.filter((part) => !removed.has(part.id)),
    ports: doc.ports.filter((port) => !removed.has(port.id)),
    connectors: doc.connectors.filter((link) => ![link.id, link.source, link.target].some((key) => removed.has(key))),
  };
}

export function connects(link: Connector, first: string, second: string): boolean {
  return (link.source === first && link.target === second) || (link.target === first && link.source === second);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNamed(value: unknown): value is Record<string, unknown> & { id: string; name: string } {
  return isRecord(value) && typeof value.id === 'string' && !!value.id.trim() && typeof value.name === 'string';
}

function isCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPart(value: unknown): value is Part {
  return isNamed(value) && typeof value.type === 'string' && isCoordinate(value.x) && isCoordinate(value.y);
}

function isPort(value: unknown): value is Port {
  return isNamed(value) && typeof value.type === 'string' && PORT_SIDES.some((side) => side === value.side)
    && (value.partId === null || typeof value.partId === 'string');
}

function isConnector(value: unknown): value is Connector {
  return isNamed(value) && typeof value.source === 'string' && typeof value.target === 'string';
}

export function readInternalBlock(text: string): InternalBlockDocument {
  const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
  const format = DIAGRAM_FORMATS['internal-block'];
  if (!isRecord(value) || value.format !== format || value.version !== 1) {
    throw new Error('Unsupported Internal Block Diagram format or version.');
  }
  const { blockName, parts, ports, connectors } = value;
  if (typeof blockName !== 'string' || !Array.isArray(parts) || !parts.every(isPart)
    || !Array.isArray(ports) || !ports.every(isPort) || !Array.isArray(connectors) || !connectors.every(isConnector)) {
    throw new Error('Invalid Internal Block Diagram elements.');
  }
  const ids = [...parts, ...ports, ...connectors].map(({ id }) => id);
  if (new Set(ids).size !== ids.length) throw new Error('Diagram element IDs must be unique.');

  const partIds = new Set(parts.map(({ id }) => id));
  if (ports.some(({ partId }) => partId !== null && !partIds.has(partId))) {
    throw new Error('A port refers to a missing part.');
  }
  const endpoints = new Set([...partIds, ...ports.map(({ id }) => id)]);
  const pairs = new Set<string>();
  for (const { source, target } of connectors) {
    if (source === target || !endpoints.has(source) || !endpoints.has(target)) {
      throw new Error('A connector must join two different parts or ports.');
    }
    const pair = JSON.stringify([source, target].sort());
    if (pairs.has(pair)) throw new Error('A connector already joins those endpoints.');
    pairs.add(pair);
  }
  return {
    format,
    version: 1,
    blockName,
    parts: parts.map(({ id, name, type, x, y }) => ({ id, name, type, x, y })),
    ports: ports.map(({ id, name, type, partId, side }) => ({ id, name, type, partId, side })),
    connectors: connectors.map(({ id, name, source, target }) => ({ id, name, source, target })),
  };
}
