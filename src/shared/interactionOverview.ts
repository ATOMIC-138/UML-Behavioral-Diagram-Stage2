import { parseImportedJson, isValidLayoutModel } from '../sequence/persistence/storage.js';
import { computeInitialLayout } from '../sequence/layout/layoutEngine.js';
import type { SequenceLayoutModel } from '../sequence/types';
import { DIAGRAM_FORMATS } from './diagramContract';
export const sizes = {
  Initial: [12, 12],
  Final: [14, 14],
  'Interaction Use': [76, 32],
  'Inline SD': [150, 100],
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
  inlineSd?: SequenceLayoutModel;
};
export type Flow = { id: string; from: string; to: string; label: string };
export type Drawing = { nodes: Node[]; flows: Flow[] };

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
  for (const n of data.nodes) {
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
    if (n.inlineSd !== undefined) {
      if (n.kind !== 'Inline SD' || !isValidLayoutModel(n.inlineSd)) throw Error('Invalid inline SD layout');
      n.inlineSd = parseInlineSequence(JSON.stringify(n.inlineSd));
    }
  }
  const endpoints = new Set(ids);
  for (const f of data.flows)
    if (
      !f ||
      !unique(f.id) ||
      f.from === f.to ||
      !endpoints.has(f.from) ||
      !endpoints.has(f.to) ||
      typeof f.label !== 'string'
    )
      throw Error('Invalid control flow');

  return { nodes: data.nodes, flows: data.flows };
}

/** The IOD node owns the layout; imports use exactly the standalone SD pipeline. */
export function parseInlineSequence(text: string): SequenceLayoutModel {
  return parseImportedJson(text, computeInitialLayout).model as SequenceLayoutModel;
}
