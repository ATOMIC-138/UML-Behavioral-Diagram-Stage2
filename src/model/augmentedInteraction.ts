/** Validation of the optional structured interaction supplied by other groups. */
import type { AugmentedInteraction } from '../types/graph';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`${field} must be a string`);
  return value;
}

/** Undefined means a legacy transition with no structured interaction data. */
export function parseAugmentedInteraction(raw: unknown): AugmentedInteraction | undefined {
  if (raw === undefined) return undefined;
  if (!record(raw)) throw new Error('augmentedInteraction must be an object');
  const result: AugmentedInteraction = {};
  if (raw.condition !== undefined) {
    if (!record(raw.condition)) throw new Error('augmentedInteraction.condition must be an object');
    const inherited = raw.condition.inheritedGuards;
    if (inherited !== undefined && (!Array.isArray(inherited) || !inherited.every((x) => typeof x === 'string'))) {
      throw new Error('augmentedInteraction.condition.inheritedGuards must be strings');
    }
    result.condition = {
      trigger: optionalString(raw.condition.trigger, 'condition.trigger'),
      guard: optionalString(raw.condition.guard, 'condition.guard'),
      inheritedGuards: inherited as string[] | undefined,
    };
  }
  if (raw.wrapper !== undefined) {
    if (!record(raw.wrapper)) throw new Error('augmentedInteraction.wrapper must be an object');
    result.wrapper = {
      precode: optionalString(raw.wrapper.precode, 'wrapper.precode'),
      postcode: optionalString(raw.wrapper.postcode, 'wrapper.postcode'),
    };
  }
  if (raw.behavior !== undefined) {
    if (!record(raw.behavior)) throw new Error('augmentedInteraction.behavior must be an object');
    let definition: NonNullable<NonNullable<AugmentedInteraction['behavior']>['definition']> | undefined;
    if (raw.behavior.definition !== undefined) {
      const def = raw.behavior.definition;
      if (!record(def) || (def.kind !== 'reference' && def.kind !== 'callSignature') || typeof def.value !== 'string') {
        throw new Error('behavior.definition requires kind (reference/callSignature) and value');
      }
      definition = { kind: def.kind, value: def.value };
    }
    result.behavior = {
      name: optionalString(raw.behavior.name, 'behavior.name'),
      smdName: optionalString(raw.behavior.smdName, 'behavior.smdName'),
      definition,
    };
  }
  return result;
}
