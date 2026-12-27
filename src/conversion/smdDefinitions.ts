import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import type { StateMachineDocument } from '../types/graph';
import { generateProcessDiagram } from './convertDiagram';
import { record, string } from './source';

/** Definition-owned records; never copy the parent occurrence's records into a child. */
export function smdDefinitionContext(value: unknown): Record<string, unknown> {
  const definition = record(value);
  const local = record(definition.context);
  const ownRecords = record(definition.smdRecords);
  return ownRecords.version === 1 && !Object.hasOwn(local, 'smdRecords')
    ? { ...local, smdRecords: ownRecords } : local;
}

/** References are identified by definition ID, never by a usage's display name.
 * Collect shared definitions first, then previously unseen nested IDs. */
export function listSmdDefinitions(context: Record<string, unknown> | undefined) {
  const definitions = new Map<string, { name: string; processAlgebra: string; context: Record<string, unknown> }>();
  function visit(catalogContext: Record<string, unknown> | undefined) {
    const nested: Record<string, unknown>[] = [];
    for (const [id, raw] of Object.entries(record(catalogContext?.definitions))) {
      const item = record(raw);
      const source = string(item.source);
      if (item.kind !== 'SMD' || !source || definitions.has(id)) continue;
      const own = smdDefinitionContext(item);
      definitions.set(id, { name: id, processAlgebra: source, context: own });
      nested.push(own);
    }
    for (const own of nested) visit(own);
  }
  visit(context);
  return [...definitions.values()];
}

/** Use the definition's own process and model records, sharing only libraries.
 * Parent occurrence bindings must never leak into the referenced definition. */
export function resolveSmdDefinition(context: Record<string, unknown> | undefined, id: string): DiagramProcessAlgebra | undefined {
  const catalog = record(context?.definitions);
  if (!Object.hasOwn(catalog, id)) return;
  const definition = record(catalog[id]);
  const source = string(definition.source);
  if (definition.kind !== 'SMD' || !source) return;
  const local = smdDefinitionContext(definition);
  const childContext: Record<string, unknown> = {
    ...(context?.structureLibrary ? { structureLibrary: context.structureLibrary } : {}),
    ...local,
    definitions: { ...record(local.definitions), ...catalog },
    interactions: { ...record(context?.interactions), ...record(local.interactions) },
  };
  return { name: id, source, context: childContext };
}

export function openSmdDefinition(context: Record<string, unknown> | undefined, id: string): StateMachineDocument | undefined {
  const project = resolveSmdDefinition(context, id);
  return project ? JSON.parse(generateProcessDiagram(project, 'state-machine').file) as StateMachineDocument : undefined;
}
