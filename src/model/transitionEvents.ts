import type { ProtocolTransitionContract, TransitionTrigger } from '../types/graph';

/** Shared by plain UML labels, augmented labels and exported SVG. */
export function formatTypedEventLabels(events: readonly TransitionTrigger[] | undefined): string[] | undefined {
  return events?.map((event) => {
    if (event.kind === 'completion') return 'completion';
    if (event.kind === 'call' || event.kind === 'signal')
      return `${event.kind} ${event.name ?? ''}${event.arguments?.length ? `(${event.arguments.join(', ')})` : ''}`.trim();
    const payload = `${event.expression ?? ''}${event.unit ? ` ${event.unit}` : ''}`.trim();
    return `${event.kind}(${payload})`;
  });
}
export function formatProtocolContractLabel(contract?: ProtocolTransitionContract): string {
  return contract ? [contract.operation, contract.precondition ? `[${contract.precondition}]` : undefined,
    contract.postcondition ? `post {${contract.postcondition}}` : undefined].filter(Boolean).join(' ') : '';
}
