import { prettyToRaw } from '../sequence/pretty/adapter.js';
import { computeInitialLayout } from '../sequence/layout/layoutEngine.js';
import { installGroupF } from '../sequence/features/groupF.js';
import { installGroupO } from '../sequence/features/groupO.js';
import { project } from '../sequence/contracts/foundation.js';

// Only called after the shared SD compatibility and context checks.
export function revisedSequence({ name, source, context }) {
  const algebra = context.processId ? source : source.replace(/^\s*[\p{L}_][\p{L}\p{N}_]*\s*=\s*/u, '');
  const interactions = Object.fromEntries(Object.entries(context.interactions ?? {}).map(([id, m]) =>
    [id, { type: 'sync', ...m, from: m.from ?? m.sender, to: m.to ?? m.receiver }]));
  const participants = context.participants?.map(p => typeof p === 'string' ? { id: p } : p);
  const stopF = installGroupF();
  const stopO = installGroupO();
  try {
    const raw = prettyToRaw({ diagramId: name, algebra, model: { ...context, participants, interactions } }, { hierarchy: true });
    const records = context.afo?.records ?? [];
    const model = records.length ? project(raw, {}, [...raw.meta.afo.records, ...records]) : raw;
    const layout = computeInitialLayout(model);
    return { ...layout, format: 'sequence-diagram', version: 1,
      meta: { ...layout.meta, name, source, context: { ...model.meta.context, ...context } } };
  } finally {
    stopO();
    stopF();
  }
}
