/**
 * Load-time validation of the optional Group L transition-label fields
 * (`interaction`, `labelDisplayMode`, `labelStyle`, `labelAnchor`, `labelLineBreaks`).
 * Called once from `edgeFields` in ./umlFields; everything else lives here so the
 * shared parser stays untouched.
 */
import type {
  AugmentedInteraction,
  BehaviorRepresentationKind,
  LabelLineBreak,
  LabelStyle,
  TransitionLabelFields,
} from '../types/transitionLabel';
import type { TransitionEdge } from '../types/graph';
import { umlFieldsFromInteraction } from './interactionLabel';

type Raw = Record<string, unknown>;

const BEHAVIOR_MODES: readonly BehaviorRepresentationKind[] = ['name', 'signature', 'paRef', 'paExpression'];
const LINE_BREAKS: readonly LabelLineBreak[] = ['afterCondition', 'afterPre', 'afterBehavior'];

function obj(value: unknown, field: string): Raw {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid ' + field);
  return value as Raw;
}
function optString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw Error('Invalid ' + field);
  return value;
}
function optNumber(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Invalid ' + field);
  return value;
}
function optStrings(value: unknown, field: string): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) throw Error('Invalid ' + field);
  return [...(value as string[])];
}
function oneOf<T extends string>(value: unknown, options: readonly T[], field: string): T {
  const match = options.find((option) => option === value);
  if (!match) throw Error('Invalid ' + field);
  return match;
}
function compact<T extends object>(value: T): T {
  for (const key of Object.keys(value) as (keyof T)[]) if (value[key] === undefined) delete value[key];
  return value;
}

function interaction(value: unknown): AugmentedInteraction {
  const raw = obj(value, 'interaction');
  const c = raw.condition === undefined ? {} : obj(raw.condition, 'interaction.condition');
  const w = raw.wrapper === undefined ? {} : obj(raw.wrapper, 'interaction.wrapper');
  const b = raw.behavior === undefined ? {} : obj(raw.behavior, 'interaction.behavior');
  return {
    condition: compact({
      triggers: optStrings(c.triggers, 'interaction.condition.triggers') ?? [],
      localGuard: optString(c.localGuard, 'interaction.condition.localGuard'),
      inheritedGuards: optStrings(c.inheritedGuards, 'interaction.condition.inheritedGuards'),
      inheritedSources: optStrings(c.inheritedSources, 'interaction.condition.inheritedSources'),
    }),
    wrapper: compact({
      precode: optString(w.precode, 'interaction.wrapper.precode'),
      postcode: optString(w.postcode, 'interaction.wrapper.postcode'),
    }),
    behavior: compact({
      name: optString(b.name, 'interaction.behavior.name'),
      smdName: optString(b.smdName, 'interaction.behavior.smdName'),
      signature: optString(b.signature, 'interaction.behavior.signature'),
      paRef: optString(b.paRef, 'interaction.behavior.paRef'),
      paExpression: optString(b.paExpression, 'interaction.behavior.paExpression'),
      attributes: b.attributes === undefined ? undefined : { ...obj(b.attributes, 'interaction.behavior.attributes') },
    }),
  };
}

function labelStyle(value: unknown): LabelStyle {
  const raw = obj(value, 'labelStyle');
  return compact({
    fontFamily: optString(raw.fontFamily, 'labelStyle.fontFamily'),
    fontSize: optNumber(raw.fontSize, 'labelStyle.fontSize'),
    fontWeight: raw.fontWeight === undefined ? undefined : oneOf(raw.fontWeight, ['normal', 'bold'] as const, 'labelStyle.fontWeight'),
    textAlign:
      raw.textAlign === undefined ? undefined : oneOf(raw.textAlign, ['left', 'center', 'right'] as const, 'labelStyle.textAlign'),
    boxWidth: optNumber(raw.boxWidth, 'labelStyle.boxWidth'),
    manualBreaks: raw.manualBreaks === undefined ? undefined : raw.manualBreaks === true,
  });
}

/**
 * The Group L fields present on a raw edge record (absent fields stay absent). A record that carries
 * only an interaction (a Group L file) also gets the mirrored `triggers` / `guard` / `effect`, so the
 * Inspector shows them and they stay the authority from then on.
 */
export function transitionLabelFields(raw: Raw): TransitionLabelFields & Pick<TransitionEdge, 'triggers' | 'guard' | 'effect'> {
  const out: TransitionLabelFields & Pick<TransitionEdge, 'triggers' | 'guard' | 'effect'> = {};
  // Read pre-Group-L files once. Persist only the upstream interaction schema.
  if (raw.interaction !== undefined || raw.augmentedInteraction !== undefined) {
    const current = raw.interaction === undefined ? {} : obj(raw.interaction, 'interaction');
    const legacy = raw.augmentedInteraction === undefined ? {} : obj(raw.augmentedInteraction, 'augmentedInteraction');
    const record = (v: unknown): Raw => v === undefined ? {} : obj(v, 'interaction field');
    const c = { ...record(legacy.condition), ...record(current.condition) };
    const a = record(current.action);
    const b = record(legacy.behavior);
    const def = record(b.definition);
    const text = optString(a.behavior, 'action.behavior');
    const ref = text?.match(/^ref\s+(.+)$/)?.[1];
    out.interaction = interaction({
      condition: {
        ...c, triggers: c.triggers ?? (c.trigger === undefined ? [] : [c.trigger]),
        localGuard: c.localGuard ?? c.guard,
        inheritedGuards: c.inheritedGuards ?? c.inheritedEnablingConditions,
      },
      wrapper: { ...record(legacy.wrapper), ...a, ...record(current.wrapper) },
      behavior: {
        ...b, name: a.name ?? b.name,
        signature: ref ? undefined : text ?? (def.kind === 'callSignature' ? def.value : undefined),
        paRef: ref ?? (def.kind === 'reference' ? def.value : undefined),
        ...record(current.behavior),
      },
    });
    if (raw.triggers === undefined && raw.guard === undefined && raw.effect === undefined) {
      Object.assign(out, umlFieldsFromInteraction(out.interaction));
    }
  }
  if (raw.labelDisplayMode !== undefined) out.labelDisplayMode = oneOf(raw.labelDisplayMode, BEHAVIOR_MODES, 'labelDisplayMode');
  if (raw.labelStyle !== undefined) out.labelStyle = labelStyle(raw.labelStyle);
  if (raw.labelLineBreaks !== undefined) {
    if (!Array.isArray(raw.labelLineBreaks)) throw Error('Invalid labelLineBreaks');
    out.labelLineBreaks = raw.labelLineBreaks.map((v) => oneOf(v, LINE_BREAKS, 'labelLineBreaks'));
  }
  if (raw.labelAnchor !== undefined) {
    const a = obj(raw.labelAnchor, 'labelAnchor');
    out.labelAnchor = {
      t: optNumber(a.t, 'labelAnchor.t') ?? 0.5,
      normalOffset: optNumber(a.normalOffset, 'labelAnchor.normalOffset') ?? -16,
    };
  }
  return out;
}
