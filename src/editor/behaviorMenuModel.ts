import type { StateMachineDocument, TransitionEdge } from '../types/graph';
import type { AugmentedInteraction } from '../types/transitionLabel';
import { resolveInteraction } from '../model/interactionLabel';

export function inspectInteraction({ behavior, wrapper }: AugmentedInteraction) {
  const ref = behavior.paRef?.trim();
  return {
    name: behavior.name || behavior.smdName || '-',
    precode: wrapper.precode || '-',
    postcode: wrapper.postcode || '-',
    behavior: behavior.signature || (ref ? 'ref ' + ref : behavior.paExpression || '-'),
    referencedProcess: ref || null,
  };
}

export function interactionName(edge: TransitionEdge) {
  const { behavior } = resolveInteraction(edge);
  return behavior.name || behavior.smdName || '';
}

export function behaviorInspection(edge: TransitionEdge) {
  return inspectInteraction(resolveInteraction(edge));
}

export function renameInteraction(doc: StateMachineDocument, edgeId: string, enteredName: string): StateMachineDocument {
  const name = enteredName.trim();
  const edge = doc.edges.find(item => item.id === edgeId);
  if (!edge || interactionName(edge) === name) return doc;
  const current = resolveInteraction(edge);
  const behavior = { ...current.behavior, name: name || undefined };
  if (!name || behavior.smdName === interactionName(edge)) delete behavior.smdName;
  return { ...doc, edges: doc.edges.map(item => item !== edge ? item : {
    ...item, effect: name || undefined,
    interaction: { ...current, behavior },
  }) };
}
