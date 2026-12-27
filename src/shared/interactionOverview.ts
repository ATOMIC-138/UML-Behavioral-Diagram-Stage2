import { parseImportedJson } from '../sequence/persistence/storage.js';
import { computeInitialLayout } from '../sequence/layout/layoutEngine.js';
export function parseInlineSequence(text: string): SequenceLayoutModel {
  return parseImportedJson(text, computeInitialLayout)
    .model as SequenceLayoutModel;
}
import type { SequenceLayoutModel } from '../sequence/types';
import { isValidLayoutModel } from '../sequence/persistence/storage.js';
import { DIAGRAM_FORMATS } from './diagramContract';
export const sizes = {
  Initial: [12, 12],
  Note: [80, 24],
  'Flow Final': [14, 14],
  'Inline SD': [192, 116],
  'Inline Interaction': [192, 116],
  Final: [14, 14],
  'Interaction Use': [76, 32],
  'Decision / Merge': [26, 22],
  'Fork / Join': [48, 5],
} as const;
export type Kind = keyof typeof sizes;
export type Node = {
  id: string;
  kind: Kind;
  x: number;
  y: number;
  label: string;
  target?: string;
  targetProcessId?: string;
  referenceId?: string;
  bindings?: string;
  expanded?: boolean;
  width?: number;
  height?: number;
  inlineSd?: SequenceLayoutModel;
  inline?: SequenceLayoutModel;
};
export type Point = { x: number; y: number };
export type Flow = {
  id: string;
  from: string;
  to: string;
  label: string;
  via?: Point[];
  sequence?: string;
};
export type Drawing = {
  nodes: Node[];
  flows: Flow[];
  name?: string;
  definitions?: Record<string, SequenceLayoutModel>;
  source?: string;
  context?: string;
  stale?: boolean;
};

export const format = DIAGRAM_FORMATS['interaction-overview'];
export function parseDrawing(text: string): Drawing {
  const data = JSON.parse(text);
  if (
    data?.format !== format ||
    !Array.isArray(data.nodes) ||
    !Array.isArray(data.flows)
  )
    throw Error('Invalid IOD document');
  const ids = new Set<string>();
  function unique(id: unknown) {
    if (typeof id !== 'string' || !id || ids.has(id)) return false;
    ids.add(id);
    return true;
  }
  for (const n of data.nodes)
    if (
      !n ||
      !unique(n.id) ||
      typeof n.kind !== 'string' ||
      !Object.hasOwn(sizes, n.kind) ||
      !Number.isFinite(n.x) ||
      !Number.isFinite(n.y) ||
      typeof n.label !== 'string'
    )
      throw Error('Invalid IOD node');
  for (const key of ['name', 'source', 'context'])
    if (data[key] !== undefined && typeof data[key] !== 'string')
      throw Error('Invalid IOD ' + key);
  if (data.version !== undefined && data.version !== 1)
    throw Error('Unsupported IOD version');
  if (
    data.definitions !== undefined &&
    (!data.definitions ||
      typeof data.definitions !== 'object' ||
      Array.isArray(data.definitions) ||
      !Object.values(data.definitions).every(isValidLayoutModel))
  )
    throw Error('Invalid interaction definitions');
  if (data.stale !== undefined && typeof data.stale !== 'boolean')
    throw Error('Invalid source status');
  const occurrences = new Set<string>();
  for (const n of data.nodes) {
    if (n.targetProcessId !== undefined || n.referenceId !== undefined) {
      if (n.kind !== 'Interaction Use' || typeof n.targetProcessId !== 'string' ||
          !n.targetProcessId.trim() || typeof n.referenceId !== 'string' ||
          !n.referenceId.trim() || occurrences.has(n.referenceId))
        throw Error('Invalid or duplicate IOD process reference');
      occurrences.add(n.referenceId);
    }
    if (n.expanded !== undefined && typeof n.expanded !== 'boolean')
      throw Error('Invalid expansion state');
    if (n.inlineSd !== undefined) {
      if (n.kind !== 'Inline SD' || !isValidLayoutModel(n.inlineSd))
        throw Error('Invalid inline SD layout');
      n.inlineSd = parseInlineSequence(JSON.stringify(n.inlineSd));
    }
    if (n.inline !== undefined && n.kind !== 'Inline Interaction')
      throw Error('Unexpected inline SD');
    if (
      [n.width, n.height].some(
        (value) =>
          value !== undefined && (!Number.isFinite(value) || value <= 0),
      )
    )
      throw Error('Invalid frame size');
    if (n.kind === 'Inline Interaction' && !isValidLayoutModel(n.inline))
      throw Error('Invalid inline SD');
    if (
      n.target !== undefined &&
      (typeof n.target !== 'string' ||
        !Object.hasOwn(data.definitions ?? {}, n.target))
    )
      throw Error('Unresolved interaction reference: ' + n.target);
    if (n.bindings !== undefined && typeof n.bindings !== 'string')
      throw Error('Invalid bindings');
  }
  const endpoints = new Set(ids);
  for (const f of data.flows)
    if (
      !f ||
      (f.via !== undefined &&
        (!Array.isArray(f.via) ||
          !f.via.every(
            (p: Point) => p && Number.isFinite(p.x) && Number.isFinite(p.y),
          ))) ||
      (f.sequence !== undefined && typeof f.sequence !== 'string') ||
      !unique(f.id) ||
      f.from === f.to ||
      !endpoints.has(f.from) ||
      !endpoints.has(f.to) ||
      typeof f.label !== 'string'
    )
      throw Error('Invalid control flow');

  const { nodes, flows, name, definitions, source, context, stale } = data;
  return { nodes, flows, name, definitions, source, context, stale };
}

// Structural rules for hand-edited drawings. Notes are annotations only.
export function checkStructure({ nodes, flows }: Drawing): string[] {
  if (!nodes.some((n) => n.kind !== 'Note')) return [];
  const problems: string[] = [];
  const initials = nodes.filter((n) => n.kind === 'Initial').length;
  if (initials !== 1)
    problems.push(`Need exactly 1 initial node (found ${initials}).`);
  for (const n of nodes) {
    if (n.kind === 'Note') continue;
    const name = n.label || n.kind;
    const into = flows.filter((f) => f.to === n.id).length;
    const out = flows.filter((f) => f.from === n.id).length;
    const final = n.kind === 'Final' || n.kind === 'Flow Final';
    if (n.kind === 'Initial' ? into > 0 : into === 0)
      problems.push(
        `${name}: ${into ? 'must not have' : 'is missing'} an incoming flow.`,
      );
    if (final ? out > 0 : out === 0)
      problems.push(
        `${name}: ${out ? 'must not have' : 'is missing'} an outgoing flow.`,
      );
    const single =
      n.kind === 'Initial' ||
      n.kind === 'Interaction Use' ||
      n.kind === 'Inline Interaction' ||
      n.kind === 'Inline SD';
    if (single && (out > 1 || into > 1))
      problems.push(`${name}: use a decision, merge, fork or join to branch.`);
  }
  return problems;
}
