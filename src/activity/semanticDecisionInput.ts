export function readDecisionInputBehavior(kind: unknown, value: unknown): string | undefined {
  if (value === undefined) return;
  if (kind !== 'decision' || typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value)) {
    throw Error('Enter a decision input computation on a Decision node.');
  }
  return value;
}
