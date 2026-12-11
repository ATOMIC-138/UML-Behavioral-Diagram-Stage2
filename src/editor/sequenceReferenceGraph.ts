import type { ProcessDefinition } from '../references/referenceRegistry';

// Temporary adapter: only identifier sequences ending in C are supported.
// Replace with the project's real PA converter when available.
export function sequenceReferenceGraph(definition: ProcessDefinition, modelId: string): string {
  const tokens = definition.processAlgebra.split('>>').map(token => token.trim());
  if (tokens.length < 2 || tokens[tokens.length - 1] !== 'C') {
    throw new Error('Unsupported PA expression: expected a sequence ending in C.');
  }
  const steps = tokens.slice(0, -1).map(token => {
    const ref = /^ref\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(token);
    if (ref) return { label: token, reference: ref[1] };
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(token) || token === 'C' || token === 'ref') {
      throw new Error(`Unsupported PA step: ${token}`);
    }
    return { label: token, reference: undefined };
  });
  return JSON.stringify({
    metadata: { modelId, referenceName: definition.name },
    nodes: Array.from({ length: steps.length + 1 }, (_, i) => ({ id: `s${i}`, label: `S${i + 1}` })),
    edges: steps.map((step, i) => ({
      id: `e${i}`, source: `s${i}`, target: `s${i + 1}`, label: step.label,
      ...(step.reference ? { augmentedInteraction: { behavior: {
        definition: { kind: 'reference', value: step.reference },
      } } } : {}),
    })),
  });
}
