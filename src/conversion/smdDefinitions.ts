import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import type { StateMachineDocument } from '../types/graph';
import { generateProcessDiagram } from './convertDiagram';
import { record, string } from './source';

/** References are identified by definition ID, never by a usage's display name. */
export function listSmdDefinitions(context: Record<string, unknown> | undefined) {
  return Object.entries(record(context?.definitions)).flatMap(([id, raw]) => {
    const item = record(raw);
    const source = string(item.source);
    return item.kind === 'SMD' && source ? [{ name: id, processAlgebra: source }] : [];
  });
}

/** Use the definition's own process and model records, sharing only libraries.
 * Parent occurrence bindings must never leak into the referenced definition. */
export function resolveSmdDefinition(context: Record<string, unknown> | undefined, id: string): DiagramProcessAlgebra | undefined {
  const catalog = record(context?.definitions);
  if (!Object.hasOwn(catalog, id)) return;
  const definition = record(catalog[id]);
  const source = string(definition.source);
  if (definition.kind !== 'SMD' || !source) return;
  const local = record(definition.context);
  const ownRecords = record(definition.smdRecords);
  const childContext: Record<string, unknown> = {
    ...(context?.structureLibrary ? { structureLibrary: context.structureLibrary } : {}),
    ...local,
    definitions: { ...catalog, ...record(local.definitions) },
    interactions: { ...record(context?.interactions), ...record(local.interactions) },
  };
  if (ownRecords.version === 1 && !Object.hasOwn(local, 'smdRecords')) childContext.smdRecords = ownRecords;
  return { name: id, source, context: childContext };
}

export function openSmdDefinition(context: Record<string, unknown> | undefined, id: string): StateMachineDocument | undefined {
  const project = resolveSmdDefinition(context, id);
  return project ? JSON.parse(generateProcessDiagram(project, 'state-machine').file) as StateMachineDocument : undefined;
}
