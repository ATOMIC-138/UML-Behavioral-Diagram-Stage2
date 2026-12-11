/** Member 2: interaction name editing and behavior-inspector fields. */
import type { StateMachineDocument, TransitionEdge } from '../types/graph';

export function interactionName(edge: TransitionEdge): string {
  return edge.interaction?.action?.name
    ?? edge.augmentedInteraction?.behavior?.name
    ?? '';
}

export function behaviorInspection(edge: TransitionEdge) {
  const action = edge.interaction?.action;
  const legacy = edge.augmentedInteraction;
  const definition = legacy?.behavior?.definition;

  const behavior = action?.behavior ?? (
    definition
      ? definition.kind === 'reference'
        ? `ref ${definition.value}`
        : definition.value
      : ''
  );

  const reference = behavior.match(/^ref\s+(.+)$/);

  return {
    precode: (action?.precode ?? legacy?.wrapper?.precode) || '-',
    name: interactionName(edge) || '-',
    behavior: behavior || '-',
    postcode: (action?.postcode ?? legacy?.wrapper?.postcode) || '-',
    referencedProcess: reference
      ? reference[1].trim()
      : definition?.kind === 'reference' &&
        (action?.behavior === undefined || behavior === definition.value)
        ? definition.value
        : null,
  };
}

export function renameInteraction(
  doc: StateMachineDocument,
  edgeId: string,
  enteredName: string,
): StateMachineDocument {
  const name = enteredName.trim();
  const edge = doc.edges.find((item) => item.id === edgeId);

  if (!edge || interactionName(edge) === name) return doc;

  return {
    ...doc,
    edges: doc.edges.map((item) => {
      if (item.id !== edgeId) return item;

      const previousName = interactionName(item);
      const legacy = item.augmentedInteraction;
      const oldSmdName = legacy?.behavior?.smdName;

      const shouldUpdateLegacyLabel =
        !oldSmdName &&
        (item.label === undefined || item.label === previousName);

      return {
        ...item,
        label: shouldUpdateLegacyLabel
          ? name || undefined
          : item.label,
        interaction: {
          ...item.interaction,
          action: {
            ...item.interaction?.action,
            name,
          },
        },
        ...(legacy ? {
          augmentedInteraction: {
            ...legacy,
            behavior: {
              ...legacy.behavior,
              name: name || undefined,
            },
          },
        } : {}),
      };
    }),
  };
}