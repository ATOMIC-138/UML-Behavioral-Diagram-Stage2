import type { ActivityImportOptions } from '../../../src/activity/semanticProjection';

export const cancellationSource = 'iCancel . iCancel . iCheck . C';

/** Explicit IDs and source offsets are local fixture data for this checked expression. */
export const cancellationBindings = {
  processId: 'process:fixture',
  interactions: [
    { id: 'interaction:cancel', name: 'Cancel order' },
    { id: 'interaction:check', name: 'Check result' },
  ],
  provisionalUsages: [
    {
      sourceOffset: 0, symbol: 'iCancel', usageId: 'usage:first-cancel', interactionId: 'interaction:cancel',
      nodeId: 'node:first-cancel', pins: [{ id: 'pin:first-result', name: 'result', direction: 'out', type: 'Status' }],
    },
    {
      sourceOffset: 10, symbol: 'iCancel', usageId: 'usage:second-cancel', interactionId: 'interaction:cancel',
      nodeId: 'node:second-cancel', pins: [{ id: 'pin:second-result', name: 'result', direction: 'out', type: 'Status' }],
    },
    {
      sourceOffset: 20, symbol: 'iCheck', usageId: 'usage:check', interactionId: 'interaction:check',
      nodeId: 'node:check', pins: [{ id: 'pin:check-input', name: 'result', direction: 'in', type: 'Status' }],
    },
  ],
} as const satisfies ActivityImportOptions;

export const secondResultFlow = {
  id: 'flow:second-result',
  kind: 'object',
  source: { usageId: 'usage:second-cancel', pinId: 'pin:second-result' },
  target: { usageId: 'usage:check', pinId: 'pin:check-input' },
} as const;

export const cancellationGuard = { id: 'condition:check', expression: 'cancel confirmed' };
