/** Member 2: interaction name editing and behavior-inspector fields. */
import type { StateMachineDocument, TransitionEdge } from '../types/graph';

export function behaviorInspection(edge: TransitionEdge) {
  const interaction = edge.augmentedInteraction;
  const definition = interaction?.behavior?.definition;
  return {
    precode: interaction?.wrapper?.precode || '-',
    name: interaction?.behavior?.name || '-',
    behavior: definition
      ? definition.kind === 'reference' ? `ref ${definition.value}` : definition.value
      : '-',
    postcode: interaction?.wrapper?.postcode || '-',
    /** The reference ID is NOT the visible interaction name. Member 4 can reuse this. */
    referencedProcess: definition?.kind === 'reference' ? definition.value : null,
  };
}

/**
 * Pure, immutable edit. An interaction name is metadata; we never change its
 * call signature, referenced process, trigger, guards, or wrapper code.
 */
export function renameInteraction(
  doc: StateMachineDocument,
  edgeId: string,
  enteredName: string,
): StateMachineDocument {
  const name = enteredName.trim();
  const edge = doc.edges.find((item) => item.id === edgeId);
  if (!edge) return doc;
  const oldBehavior = edge.augmentedInteraction?.behavior;
  if ((oldBehavior?.name ?? '') === name) return doc;
  return {
    ...doc,
    edges: doc.edges.map((item) => {
      if (item.id !== edgeId) return item;
      const previousName = item.augmentedInteraction?.behavior?.name;
      const oldSmdName = item.augmentedInteraction?.behavior?.smdName;
      const shouldUpdateLegacyLabel =
        !oldSmdName && (item.label === undefined || (previousName !== undefined && item.label === previousName));
      return {
        ...item,
        label: shouldUpdateLegacyLabel ? name || undefined : item.label,
        augmentedInteraction: {
          ...(item.augmentedInteraction ?? {}),
          behavior: { ...(item.augmentedInteraction?.behavior ?? {}), name: name || undefined },
        },
      };
    }),
  };
}
