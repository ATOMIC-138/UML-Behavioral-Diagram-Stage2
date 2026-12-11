import { textWidth } from '../editor/umlGeometry';
import { DIAGRAM_FORMATS } from '../shared/diagramContract';
import type { Point } from '../types/graph';

export const RELATIONSHIPS = {
  association: '關聯',
  composition: '組合（整體 → 部件）',
  generalization: '泛化（子類 → 父類）',
  dependency: '依賴（使用方 → 被依賴方）',
} as const;
export type RelationshipKind = keyof typeof RELATIONSHIPS;
export type Block = Point & { id: string; name: string; values: string };
export interface Relationship {
  id: string;
  kind: RelationshipKind;
  source: string;
  target: string;
  label: string;
}
export interface BlockDefinitionDocument {
  format: (typeof DIAGRAM_FORMATS)['block-definition'];
  version: 1;
  blocks: Block[];
  relationships: Relationship[];
}
export type Selection = { type: 'block' | 'relationship'; id: string };
export type Box = Point & { width: number; height: number };

export const newBlockDefinition = (): BlockDefinitionDocument => ({
  format: DIAGRAM_FORMATS['block-definition'],
  version: 1,
  blocks: [],
  relationships: [],
});

export function valueLines(block: Block): string[] {
  return block.values
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function blockBox(block: Block): Box {
  const lines = valueLines(block);
  const width = Math.max(
    152,
    textWidth(block.name.trim() || 'Block', 15) + 28,
    ...lines.map((line) => textWidth(line, 13) + 28),
  );
  return { x: block.x, y: block.y, width, height: 58 + (lines.length ? 28 + lines.length * 18 : 0) };
}

function nextNumber(items: { id: string }[], prefix: string): number {
  const ids = new Set(items.map((item) => item.id));
  let number = 1;
  while (ids.has(`${prefix}-${number}`)) number++;
  return number;
}

export function addBlock(doc: BlockDefinitionDocument, center: Point) {
  const number = nextNumber(doc.blocks, 'block');
  const block = { id: `block-${number}`, name: `Block ${number}`, values: '', x: 0, y: 0 };
  const { width, height } = blockBox(block);
  block.x = center.x - width / 2;
  block.y = center.y - height / 2;
  return { block, doc: { ...doc, blocks: [...doc.blocks, block] } };
}

export function addRelationship(
  doc: BlockDefinitionDocument,
  kind: RelationshipKind,
  source: string,
  target: string,
) {
  if (
    source === target ||
    !doc.blocks.some((block) => block.id === source) ||
    !doc.blocks.some((block) => block.id === target)
  ) {
    throw new Error('請選擇兩個不同的 Block。');
  }
  if (
    doc.relationships.some(
      (link) =>
        link.kind === kind &&
        ((link.source === source && link.target === target) ||
          (kind === 'association' && link.source === target && link.target === source)),
    )
  ) {
    throw new Error('這兩個 Block 已有相同的關係。');
  }
  const link = {
    id: `relationship-${nextNumber(doc.relationships, 'relationship')}`,
    kind,
    source,
    target,
    label: '',
  };
  return { link, doc: { ...doc, relationships: [...doc.relationships, link] } };
}

export function removeSelection(doc: BlockDefinitionDocument, selection: Selection): BlockDefinitionDocument {
  if (selection.type === 'relationship') {
    return { ...doc, relationships: doc.relationships.filter((link) => link.id !== selection.id) };
  }
  return {
    ...doc,
    blocks: doc.blocks.filter((block) => block.id !== selection.id),
    relationships: doc.relationships.filter(
      (link) => link.source !== selection.id && link.target !== selection.id,
    ),
  };
}

export function relationshipEnds(source: Box, target: Box) {
  const from = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
  const to = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (!dx && !dy) return null;
  const factor = (box: Box) => 1 / Math.max(Math.abs(dx) / (box.width / 2), Math.abs(dy) / (box.height / 2));
  const start = factor(source);
  const end = factor(target);
  if (start + end >= 1) return null;
  return {
    start: { x: from.x + dx * start, y: from.y + dy * start },
    end: { x: to.x - dx * end, y: to.y - dy * end },
  };
}

export function readBlockDefinition(text: string): BlockDefinitionDocument {
  const payload: unknown = JSON.parse(text);
  const format = DIAGRAM_FORMATS['block-definition'];
  if (
    !isRecord(payload) ||
    payload.format !== format ||
    payload.version !== 1 ||
    !Array.isArray(payload.blocks) ||
    !Array.isArray(payload.relationships)
  ) {
    throw new Error('不是支援的 BDD JSON 存檔。');
  }
  const blockIds = new Set<string>();
  const blocks = payload.blocks.map((value: unknown): Block => {
    if (
      !isRecord(value) ||
      typeof value.id !== 'string' ||
      !value.id.trim() ||
      blockIds.has(value.id) ||
      typeof value.name !== 'string' ||
      typeof value.values !== 'string' ||
      typeof value.x !== 'number' ||
      !Number.isFinite(value.x) ||
      typeof value.y !== 'number' ||
      !Number.isFinite(value.y)
    ) {
      throw new Error('BDD 存檔包含無效的 Block。');
    }
    blockIds.add(value.id);
    return { id: value.id, name: value.name, values: value.values, x: value.x, y: value.y };
  });
  const linkIds = new Set<string>();
  const relationships = payload.relationships.map((value: unknown): Relationship => {
    if (
      !isRecord(value) ||
      typeof value.id !== 'string' ||
      !value.id.trim() ||
      linkIds.has(value.id) ||
      !isRelationshipKind(value.kind) ||
      typeof value.label !== 'string' ||
      typeof value.source !== 'string' ||
      typeof value.target !== 'string' ||
      value.source === value.target ||
      !blockIds.has(value.source) ||
      !blockIds.has(value.target)
    ) {
      throw new Error('BDD 存檔包含無效的關係。');
    }
    linkIds.add(value.id);
    return { id: value.id, kind: value.kind, label: value.label, source: value.source, target: value.target };
  });
  return { format, version: 1, blocks, relationships };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRelationshipKind(value: unknown): value is RelationshipKind {
  return typeof value === 'string' && Object.hasOwn(RELATIONSHIPS, value);
}
