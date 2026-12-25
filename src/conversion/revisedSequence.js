import { prettyToRaw } from '../sequence/pretty/adapter.js';
import { computeInitialLayout } from '../sequence/layout/layoutEngine.js';
import { installGroupF } from '../sequence/features/groupF.js';
import { installGroupO } from '../sequence/features/groupO.js';
import { project } from '../sequence/contracts/foundation.js';
import { readRevisedBehavior } from './revisedBehavior';
import { splitProcessEquations } from './processDocument';
import { sequenceDocument } from './sequenceDocument';

export function hasSequenceExtensions(context) {
  return Boolean(context.processId || context.afo?.records?.length ||
    context.coregions?.length || context.messageUsages?.length);
}

// Build only reachable definitions. A process-library reference uses its bound
// process ID, whereas common equations are addressed by their declared name.
function referenceModel(input, expanded, options) {
  const { context, source } = input;
  const catalog = Object.create(null);
  const references = { ...context.references };
  let algebra = source;
  if (context.processId) {
    const processes = new Map(context.library?.processes?.map(p => [p.id, p]));
    const active = new Set();
    function buildChildren(id, model) {
      if (active.has(id)) throw new Error('Recursive process reference: ' + id);
      const process = processes.get(id);
      if (!process) throw new Error('Missing process definition: ' + id);
      active.add(id);
      for (const binding of process.references ?? []) {
        const target = processes.get(binding.targetProcessId);
        if (!target || target.name !== binding.token) throw new Error('Invalid process reference: ' + binding.token);
        if (!Object.hasOwn(catalog, target.id)) {
          const child = { ...target.context, library: context.library, processId: target.id,
            participants: target.context?.participants ?? model.participants,
            references: { ...target.context?.references } };
          buildChildren(target.id, child);
          const raw = prettyToRaw({diagramId:target.id, algebra:target.expression, model:child}, { hierarchy:true });
          catalog[target.id] = computeInitialLayout(raw);
        }
        const supplied = model.references[binding.token];
        model.references[binding.token] = { participants:model.participants.map(p => p.id ?? p),
          ...supplied, targetDiagramId:target.id };
      }
      active.delete(id);
    }
    buildChildren(context.processId, { ...context, references });
  } else {
    const equations = splitProcessEquations(expanded);
    algebra = equations[0].body;
    if (equations.length > 1) {
      const parsed = readRevisedBehavior(expanded, 'SD', options);
      algebra = equations.find(eq => eq.name === parsed.name).body;
      const common = sequenceDocument(input, parsed.body, parsed.definitions);
      Object.assign(catalog, common.interactionDefinitions);
      for (const ref of common.references) {
        references[ref.label] = { ...references[ref.label], participants:ref.lifelineIds,
          targetDiagramId:ref.targetDiagramId };
      }
    }
  }
  return { algebra, references, interactionDefinitions: catalog };
}

// Only called after the shared SD compatibility and context checks.
export function revisedSequence(input, expanded, options) {
  const {name, source, context} = input;
  const interactions = Object.fromEntries(Object.entries(context.interactions ?? {}).map(([id, m]) =>
    [id, { type: 'sync', ...m, from: m.from ?? m.sender, to: m.to ?? m.receiver }]));
  const participants = context.participants?.map(p => typeof p === 'string' ? { id: p } : p);
  const stopF = installGroupF();
  const stopO = installGroupO();
  try {
    const {algebra, references, interactionDefinitions} = referenceModel(input, expanded, options);
    const model = { ...context, participants, interactions, references, interactionDefinitions };
    if (model.messageUsages?.length === 0) delete model.messageUsages;
    const raw = prettyToRaw({ diagramId: name, algebra, model }, { hierarchy: true });
    const records = context.afo?.records ?? [];
    const projected = records.length ? project(raw, {}, [...raw.meta.afo.records, ...records]) : raw;
    const layout = computeInitialLayout(projected);
    return { ...layout, format: 'sequence-diagram', version: 1,
      meta: { ...layout.meta, name, source, context: { ...projected.meta.context, ...context } } };
  } finally {
    stopO();
    stopF();
  }
}
