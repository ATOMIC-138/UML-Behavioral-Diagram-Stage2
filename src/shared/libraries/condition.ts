import { splitArguments } from '../interaction/signature';
import { formatTypedEventLabels } from '../../model/transitionEvents';
import type { TransitionTrigger } from '../../types/graph';

// The editor displays strings. The exchange retains original typed objects,
// including references and parameters that are not part of the label.
export function triggerLabels(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return values.map(value => {
    if (typeof value === 'string') return value;
    if (value && typeof value.kind === 'string') {
      if (typeof value.sourceLabel === 'string') return value.sourceLabel;
      if (typeof value.value === 'string') return value.kind + '[' + value.value + ']';
      if (['completion','call','signal','when','after','at'].includes(value.kind)
        && (!value.arguments || Array.isArray(value.arguments))) {
        return formatTypedEventLabels([value as TransitionTrigger])![0];
      }
    }
    return JSON.stringify(value);
  });
}

// Only convert unambiguous author input. Unknown legacy text remains editable.
function parseTrigger(label: string) {
  if (label === 'completion') return { kind: 'completion' };
  const match = /^(call|signal|after|at|when)(?:\[(.*)\]|\((.*)\)|\s+(.+))$/s.exec(label);
  if (!match) return label;
  const kind = match[1];
  const payload = (match[2] ?? match[3] ?? match[4]).trim();
  if (!payload) return label;
  if (kind === 'call' || kind === 'signal') {
    const call = /^([^()]+?)(?:\((.*)\))?$/s.exec(payload);
    if (!call) return label;
    return { kind, name: call[1].trim(), arguments: splitArguments(call[2] ?? '', true), sourceLabel: label };
  }
  return { kind, expression: payload, sourceLabel: label };
}

export function preserveTriggers(labels: string[], original: unknown): unknown[] {
  const previous = triggerLabels(original);
  const used = new Set<number>();
  return labels.map(label => {
    const index = previous.findIndex((text,i) => text === label && !used.has(i));
    if (index < 0 || !Array.isArray(original)) return parseTrigger(label);
    used.add(index);
    return original[index];
  });
}
