import type { InteractionDefinition } from '../shared/interaction/types';
import type { ActivitySemanticDocument, ActivityInteractionDefinition, ActivityOccurrence } from './semanticDocument';

export type ActionValues = Pick<InteractionDefinition, 'arguments' | 'returnValue'>;
export type ActionInput = ActivityInteractionDefinition & ActionValues & { guard?: string; librarySiteId?: string };

export function sharedAction(def: InteractionDefinition): ActivityInteractionDefinition {
  const { id, name, operation, signature, behavior } = def;
  return { id, name, ...(operation && { operation }), ...(signature && { signature }),
    ...(behavior && { behavior: { ...behavior } }) };
}

export function actionValues(def: ActionValues): ActionValues {
  return { ...(def.arguments?.length && { arguments: [...def.arguments] }),
    ...(def.returnValue && { returnValue: def.returnValue }) };
}

export function actionInput(document: ActivitySemanticDocument, nodeId: string) {
  const node = document.nodes.find(n => n.id === nodeId);
  if (node?.kind !== 'action') throw Error('Unknown action occurrence');
  const { interactionId, local } = node.occurrence;
  const definition = document.interactions.find(d => d.id === interactionId)!;
  const incoming = document.edges.filter(e => e.kind === 'control' && e.target.nodeId === nodeId);
  const edge = incoming.length === 1 ? incoming[0] : undefined;
  const conditionId = edge?.kind === 'control' ? edge.conditionId : undefined;
  const guard = document.conditions.find(c => c.id === conditionId)?.expression;
  return { definition, occurrence: node.occurrence, edgeId: edge?.id, guard, ...actionValues(local ?? {}) };
}

export function updateLocal(usage: ActivityOccurrence, patch: NonNullable<ActivityOccurrence['local']>) {
  const next = { ...usage };
  const local = { ...usage.local, ...patch };
  for (const key of ['label', 'arguments', 'returnValue'] as const) {
    if (local[key] === undefined) delete local[key];
  }
  if (Object.keys(local).length) next.local = local;
  else delete next.local;
  return next;
}
