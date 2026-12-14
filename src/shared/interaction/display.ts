/**
 * Display conventions: the same definition is shown the way each diagram type shows interactions.
 *  - SMD transition: `trigger [guard] / effect` (Group L rules, incl. behavior display mode)
 *  - SD message:     the message label, else the operation signature, else the id
 *  - AD action:      the action name, else the id (PrettyAD default)
 */
import { formatTransitionLabelText } from '../../model/interactionLabel';
import { toSmdTransition } from './adapters';
import type { DiagramKind, InteractionDefinition } from './types';

export function interactionDisplayText(def: InteractionDefinition, diagram: DiagramKind): string {
  switch (diagram) {
    case 'smd': {
      const smd = toSmdTransition(def);
      return formatTransitionLabelText({ label: def.name, ...smd });
    }
    case 'sd':
      return def.name ?? def.signature ?? def.id;
    case 'ad':
      return def.name ?? def.id;
  }
}
