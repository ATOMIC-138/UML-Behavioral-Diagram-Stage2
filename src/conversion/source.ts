import type { DiagramProcessAlgebra } from '../shared/diagramContract';

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function string(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

export function readProcessAlgebra(name: string, value: unknown): DiagramProcessAlgebra | null {
  const meta = record(value);
  if (meta.sourceStale === true) {
    throw new Error('This diagram has changed since its process algebra was recorded. Reopen or rebuild it with matching equations.');
  }
  const nativeSource = record(meta.source);
  const source = string(meta.source) ?? string(nativeSource.processAlgebra);
  return source ? { name, source, context: record(meta.context ?? nativeSource.context) } : null;
}

export function validateConversionContext({ context, hasNativeObjectFlows }: DiagramProcessAlgebra): void {
  const constructs = {
    objectFlows: 'Object flows',
    notes: 'Diagram notes',
    activations: 'Sequence activations',
    constraints: 'Sequence constraints',
  };
  for (const [key, label] of Object.entries(constructs)) {
    const value = Object.hasOwn(context, key) ? context[key] : undefined;
    const hasNativeConstruct = key === 'objectFlows' && hasNativeObjectFlows;
    if (hasNativeConstruct || (Array.isArray(value) && value.length > 0)) {
      throw new Error(`${label} cannot be represented by the current cross-diagram conversion.`);
    }
  }
}

export function interaction(context: Record<string, unknown>, name: string): Record<string, unknown> & { label?: string } {
  const source = record(context.interactions ?? context);
  const item = Object.hasOwn(source, name) ? source[name] : undefined;
  return { ...record(item), label: string(item) ?? string(record(item).label) };
}
