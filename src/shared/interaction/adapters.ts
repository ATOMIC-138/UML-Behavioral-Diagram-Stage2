/**
 * Adapters between the common `InteractionDefinition` and the formats the editors use today.
 * Each `from*` / `to*` pair round-trips its format; fields the common model does not know are
 * kept in `extra` and written back. Nothing here changes existing behavior: the editors keep
 * their current data until they are migrated to the shared model.
 *
 * Formats covered:
 *  1. `context.interactions` entries — SD (`{from, to, type, label}`) and AD PrettyAD definitions
 *     (`"Receive Order"` or `{label, kind, type, lane, inputs, …}`); one reader for both.
 *  2. SMD transitions — Stage 2 `triggers / guard / effect` + Group L `interaction` (AugmentedInteraction).
 *     (Older Group C / Group M edge formats are normalized into this one on load by
 *     src/model/transitionLabelFields.ts, so they arrive here already converted.)
 *  3. Process-algebra augmented-interaction metadata (`AugmentedInteractionMetadata`, src/conversion).
 */
import type { AugmentedInteractionMetadata } from '../../conversion/core/shared/types';
import { resolveInteraction, umlFieldsFromInteraction } from '../../model/interactionLabel';
import type { TransitionEdge } from '../../types/graph';
import type { AugmentedInteraction, BehaviorRepresentationKind } from '../../types/transitionLabel';
import { parseSignature } from './signature';
import type { AdInteractionPart, BehaviorSpec, InteractionDefinition, MessageSort, SmdInteractionPart } from './types';

type Raw = Record<string, unknown>;

const isRecord = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : undefined);
const strList = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...(v as string[])] : undefined);

/** Drops undefined values and empty nested parts so definitions compare cleanly. */
export function compactDefinition(def: InteractionDefinition): InteractionDefinition {
  const out: Raw = {};
  for (const [key, value] of Object.entries(def)) {
    if (value === undefined) continue;
    if (isRecord(value)) {
      const inner = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
      if (Object.keys(inner).length === 0) continue;
      out[key] = inner;
    } else out[key] = value;
  }
  return out as unknown as InteractionDefinition;
}

/** A behavior part with only the fields that are set, or undefined when none is. */
function behaviorPart(behavior: BehaviorSpec): BehaviorSpec | undefined {
  const out = Object.fromEntries(Object.entries(behavior).filter(([, v]) => v !== undefined)) as BehaviorSpec;
  return Object.keys(out).length ? out : undefined;
}

/**
 * The call a definition denotes: its signature, or else its name when the name is call text
 * (SD labels such as `onExportClick()`).
 */
function impliedCall(def: Pick<InteractionDefinition, 'signature' | 'name'>) {
  return parseSignature(def.signature) ?? parseSignature(def.name);
}

/** Fills operation / arguments / returnValue from the implied call when they are not given explicitly. */
function withParsedSignature(def: InteractionDefinition): InteractionDefinition {
  const sig = impliedCall(def);
  if (!sig) return def;
  return {
    ...def,
    operation: def.operation ?? sig.operation,
    arguments: def.arguments ?? sig.arguments,
    returnValue: def.returnValue ?? sig.returnValue,
  };
}

// ---------------------------------------------------------------------------------------------
// 1. context.interactions entries (SD and AD)
// ---------------------------------------------------------------------------------------------

/** SD message-type spellings accepted today (src/conversion/sequenceDocument.ts) → canonical sort. */
export const MESSAGE_SORT_ALIASES: Record<string, MessageSort> = {
  sync: 'synchronous', synchronous: 'synchronous', async: 'asynchronous', signal: 'asynchronous',
  asynchronous: 'asynchronous', reply: 'reply', self: 'self', create: 'create',
  delete: 'destroy', destroy: 'destroy', found: 'found', lost: 'lost',
};
/** Spelling written back for each sort (the short forms the SD samples use). */
const MESSAGE_SORT_SPELLING: Record<MessageSort, string> = {
  synchronous: 'sync', asynchronous: 'async', reply: 'reply', self: 'self',
  create: 'create', destroy: 'destroy', found: 'found', lost: 'lost',
};

const AD_KEYS = ['kind', 'state', 'keyword', 'lane', 'note'] as const;
/** SMD fields stored in a context entry (so an SMD document can keep its library in `meta.context`). */
const SMD_LIST_KEYS = ['triggers', 'inheritedGuards', 'inheritedSources'] as const;
const SMD_KEYS = [...SMD_LIST_KEYS, 'smdName', 'displayMode'] as const;
const DISPLAY_MODES = new Set(['name', 'signature', 'paRef', 'paExpression']);
const KNOWN_KEYS = new Set<string>([
  'label', 'from', 'to', 'sender', 'receiver', 'type', 'guard', 'pre', 'post', 'signature', 'operation',
  'operationRefId', 'signalRefId', 'receiverTypeId', 'receiverRoleId',
  'arguments', 'returnValue', 'reference', 'expression', 'behavior', 'inputs', 'outputs', ...AD_KEYS, ...SMD_KEYS,
]);

/** Which editor a context entry is written for; `smd` / `generic` write every field in object form. */
export type DefinitionDialect = 'sd' | 'ad' | 'smd' | 'generic';

/**
 * Reads one `context.interactions[id]` entry, in either the SD or the AD style. A plain string is the
 * AD short form (`"i1": "Receive Order"`).
 */
export function readDefinition(id: string, raw: unknown): InteractionDefinition {
  if (typeof raw === 'string') return compactDefinition(withParsedSignature({ id, name: raw }));
  if (!isRecord(raw)) return { id };
  const def: InteractionDefinition = { id, name: str(raw.label) };
  // `null` is meaningful for SD: a found message has no sender, a lost one no receiver.
  const caller = raw.from !== undefined ? raw.from : raw.sender;
  const callee = raw.to !== undefined ? raw.to : raw.receiver;
  if (caller === null || typeof caller === 'string') def.caller = caller;
  if (callee === null || typeof callee === 'string') def.callee = callee;
  const type = str(raw.type);
  const sort = type ? MESSAGE_SORT_ALIASES[type] : undefined;
  if (sort) def.sd = { messageSort: sort };
  if (type === 'signal') def.sd = { messageSort: 'asynchronous', asyncKind: 'signal' };
  const ad: AdInteractionPart = {};
  if (type && !sort) ad.type = type; // an AD object type, or a P01-style node kind
  for (const key of AD_KEYS) if (str(raw[key])) ad[key] = raw[key] as string;
  if (Array.isArray(raw.inputs)) ad.inputs = [...raw.inputs];
  if (Array.isArray(raw.outputs)) ad.outputs = [...raw.outputs];
  if (Object.keys(ad).length) def.ad = ad;
  const smd: SmdInteractionPart = {};
  for (const key of SMD_LIST_KEYS) if (strList(raw[key])?.length) smd[key] = strList(raw[key]);
  if (str(raw.smdName)) smd.smdName = raw.smdName as string;
  if (typeof raw.displayMode === 'string' && DISPLAY_MODES.has(raw.displayMode)) smd.displayMode = raw.displayMode as SmdInteractionPart['displayMode'];
  if (Object.keys(smd).length) def.smd = smd;
  def.guard = str(raw.guard);
  def.pre = str(raw.pre);
  def.post = str(raw.post);
  def.signature = str(raw.signature);
  def.operation = str(raw.operation);
  def.operationRefId = str(raw.operationRefId);
  def.signalRefId = str(raw.signalRefId);
  def.receiverTypeId = str(raw.receiverTypeId);
  def.receiverRoleId = str(raw.receiverRoleId);
  def.arguments = strList(type === 'signal' ? raw.payload ?? raw.arguments : raw.arguments);
  def.returnValue = str(raw.returnValue);
  def.behavior = behaviorPart({ specification: str(raw.behavior), reference: str(raw.reference), expression: str(raw.expression) });
  const extra = Object.fromEntries(Object.entries(raw).filter(([k]) => !KNOWN_KEYS.has(k)));
  if (type === 'signal') delete extra.payload;
  if (Object.keys(extra).length) def.extra = extra;
  return compactDefinition(withParsedSignature(def));
}

/** Writes a definition back as a `context.interactions` entry for the given editor. */
export function writeDefinition(def: InteractionDefinition, target: DefinitionDialect): unknown {
  const out: Raw = {};
  if (def.name !== undefined) out.label = def.name;
  if (target === 'sd' || def.caller !== undefined || def.callee !== undefined) {
    if (def.caller !== undefined) out.from = def.caller;
    if (def.callee !== undefined) out.to = def.callee;
  }
  if (def.sd?.messageSort && (target === 'sd' || !def.ad?.type)) out.type = MESSAGE_SORT_SPELLING[def.sd.messageSort];
  else if (def.ad?.type) out.type = def.ad.type;
  for (const key of AD_KEYS) if (def.ad?.[key] !== undefined) out[key] = def.ad[key];
  if (def.ad?.inputs) out.inputs = def.ad.inputs;
  if (def.ad?.outputs) out.outputs = def.ad.outputs;
  for (const key of SMD_LIST_KEYS) if (def.smd?.[key]) out[key] = [...def.smd[key]!];
  if (def.smd?.smdName !== undefined) out.smdName = def.smd.smdName;
  if (def.smd?.displayMode !== undefined) out.displayMode = def.smd.displayMode;
  if (def.guard !== undefined) out.guard = def.guard;
  if (def.pre !== undefined) out.pre = def.pre;
  if (def.post !== undefined) out.post = def.post;
  if (def.signature !== undefined) out.signature = def.signature;
  if (def.operationRefId !== undefined) out.operationRefId = def.operationRefId;
  if (def.signalRefId !== undefined) out.signalRefId = def.signalRefId;
  if (def.receiverTypeId !== undefined) out.receiverTypeId = def.receiverTypeId;
  if (def.receiverRoleId !== undefined) out.receiverRoleId = def.receiverRoleId;
  // Only write operation parts that are not already implied by the signature / call-text name.
  const sig = impliedCall(def);
  if (def.operation !== undefined && def.operation !== sig?.operation) out.operation = def.operation;
  if (def.arguments !== undefined && JSON.stringify(def.arguments) !== JSON.stringify(sig?.arguments)) out.arguments = def.arguments;
  if (def.returnValue !== undefined && def.returnValue !== sig?.returnValue) out.returnValue = def.returnValue;
  if (def.behavior?.specification !== undefined) out.behavior = def.behavior.specification;
  if (def.behavior?.reference !== undefined) out.reference = def.behavior.reference;
  if (def.behavior?.expression !== undefined) out.expression = def.behavior.expression;
  Object.assign(out, def.extra);
  if (target === 'sd' && def.sd?.messageSort === 'asynchronous' && def.sd.asyncKind === 'signal') {
    out.type = 'signal';
    delete out.arguments;
    if (def.arguments) out.payload = [...def.arguments];
  }
  // AD short form: a definition that is only a name.
  if (target === 'ad' && Object.keys(out).length === 1 && typeof out.label === 'string') return out.label;
  return out;
}

// ---------------------------------------------------------------------------------------------
// 2. SMD transitions
// ---------------------------------------------------------------------------------------------

type SmdEdgeLike = Pick<TransitionEdge, 'label' | 'triggers' | 'guard' | 'effect' | 'sourceText' | 'sourceInteractionId'> &
  Partial<Pick<TransitionEdge, 'interaction' | 'labelDisplayMode'>>;

/**
 * Reads a transition's interaction. Uses the same rules as the SMD label (Stage 2 `triggers` /
 * `guard` / `effect` are authoritative; Group L `interaction` adds pre/post, signature, PA fields).
 */
export function fromSmdTransition(edge: SmdEdgeLike, id = edge.sourceInteractionId ?? edge.label ?? 'interaction'): InteractionDefinition {
  const inter = resolveInteraction(edge);
  const { condition: c, wrapper: w, behavior: b } = inter;
  const rawAttrs = isRecord(b.attributes) ? { ...b.attributes } : undefined;
  const operationRefId = rawAttrs ? str(rawAttrs.operationRefId) : undefined;
  const signalRefId = rawAttrs ? str(rawAttrs.signalRefId) : undefined;
  const receiverTypeId = rawAttrs ? str(rawAttrs.receiverTypeId) : undefined;
  const receiverRoleId = rawAttrs ? str(rawAttrs.receiverRoleId) : undefined;
  if (rawAttrs) {
    delete rawAttrs.operationRefId;
    delete rawAttrs.signalRefId;
    delete rawAttrs.receiverTypeId;
    delete rawAttrs.receiverRoleId;
  }
  const extra: Raw = {};
  if (rawAttrs && Object.keys(rawAttrs).length) extra.attributes = rawAttrs;
  return compactDefinition(
    withParsedSignature({
      id,
      name: str(b.name),
      guard: str(c.localGuard),
      pre: str(w.precode),
      post: str(w.postcode),
      signature: str(b.signature),
      operationRefId,
      signalRefId,
      receiverTypeId,
      receiverRoleId,
      behavior: behaviorPart({ reference: str(b.paRef), expression: str(b.paExpression) }),
      smd: {
        triggers: c.triggers.length ? [...c.triggers] : undefined,
        inheritedGuards: c.inheritedGuards?.length ? [...c.inheritedGuards] : undefined,
        inheritedSources: c.inheritedSources?.length ? [...c.inheritedSources] : undefined,
        smdName: str(b.smdName),
        displayMode: edge.labelDisplayMode,
      },
      extra: Object.keys(extra).length ? extra : undefined,
    }),
  );
}

/** The transition fields that represent a definition (merge into an edge to apply it). */
export function toSmdTransition(def: InteractionDefinition): Pick<TransitionEdge, 'triggers' | 'guard' | 'effect' | 'sourceInteractionId'> & {
  interaction: AugmentedInteraction;
  labelDisplayMode?: BehaviorRepresentationKind;
} {
  const attrs: Raw = isRecord(def.extra?.attributes) ? { ...def.extra.attributes } : {};
  if (def.operationRefId) attrs.operationRefId = def.operationRefId;
  if (def.signalRefId) attrs.signalRefId = def.signalRefId;
  if (def.receiverTypeId) attrs.receiverTypeId = def.receiverTypeId;
  if (def.receiverRoleId) attrs.receiverRoleId = def.receiverRoleId;
  const interaction: AugmentedInteraction = {
    condition: {
      triggers: def.smd?.triggers ? [...def.smd.triggers] : [],
      ...(def.guard ? { localGuard: def.guard } : {}),
      ...(def.smd?.inheritedGuards ? { inheritedGuards: [...def.smd.inheritedGuards] } : {}),
      ...(def.smd?.inheritedSources ? { inheritedSources: [...def.smd.inheritedSources] } : {}),
    },
    wrapper: { ...(def.pre ? { precode: def.pre } : {}), ...(def.post ? { postcode: def.post } : {}) },
    behavior: {
      ...(def.name ? { name: def.name } : {}),
      ...(def.smd?.smdName ? { smdName: def.smd.smdName } : {}),
      ...(def.signature ? { signature: def.signature } : {}),
      ...(def.behavior?.reference ? { paRef: def.behavior.reference } : {}),
      ...(def.behavior?.expression ? { paExpression: def.behavior.expression } : {}),
      ...(Object.keys(attrs).length ? { attributes: attrs } : {}),
    },
  };
  return {
    interaction,
    ...umlFieldsFromInteraction(interaction),
    sourceInteractionId: def.id,
    ...(def.smd?.displayMode ? { labelDisplayMode: def.smd.displayMode } : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// 3. Process-algebra augmented-interaction metadata (src/conversion)
// ---------------------------------------------------------------------------------------------

/** Reads parser metadata (`(condition[...], wrapper[...], name[x, smd: y], behavior[...])`). */
export function fromConversionMetadata(id: string, metadata: AugmentedInteractionMetadata): InteractionDefinition {
  const spec = str(metadata.behavior.specification);
  const reference = str(metadata.behavior.reference);
  return compactDefinition(
    withParsedSignature({
      id,
      name: str(metadata.behavior.name),
      guard: str(metadata.condition?.guard),
      pre: str(metadata.wrapper?.pre),
      post: str(metadata.wrapper?.post),
      // A behavior that is a call signature is also the operation signature.
      signature: spec && !reference && parseSignature(spec) ? spec : undefined,
      behavior: behaviorPart({ specification: spec, reference }),
      smd: metadata.behavior.smdName || metadata.condition?.triggers?.length ? { smdName: metadata.behavior.smdName, triggers: metadata.condition?.triggers } : undefined,
    }),
  );
}

/** Writes metadata in the parser's shape (null condition / wrapper when absent, as the parser does). */
export function toConversionMetadata(def: InteractionDefinition): AugmentedInteractionMetadata {
  const specification =
    def.behavior?.specification ?? def.signature ?? (def.behavior?.reference ? `ref ${def.behavior.reference}` : undefined);
  return {
    condition: def.guard || def.smd?.triggers?.length ? { ...(def.guard ? { guard: def.guard } : {}), ...(def.smd?.triggers?.length ? { triggers: def.smd.triggers } : {}) } : null,
    wrapper: def.pre || def.post ? { ...(def.pre ? { pre: def.pre } : {}), ...(def.post ? { post: def.post } : {}) } : null,
    behavior: {
      ...(def.name ? { name: def.name } : {}),
      ...(def.smd?.smdName ? { smdName: def.smd.smdName } : {}),
      ...(specification ? { specification } : {}),
      ...(def.behavior?.reference ? { reference: def.behavior.reference } : {}),
    },
  };
}

/**
 * After a definition's name or signature changed: drops operation / arguments / return value that
 * were only implied by the old text and derives them from the new one. Explicit values are kept.
 */
export function refreshImpliedCall(before: InteractionDefinition, after: InteractionDefinition): InteractionDefinition {
  const old = impliedCall(before);
  const next = { ...after };
  if (old) {
    if (next.operation === old.operation) delete next.operation;
    if (JSON.stringify(next.arguments) === JSON.stringify(old.arguments)) delete next.arguments;
    if (next.returnValue === old.returnValue) delete next.returnValue;
  }
  return withParsedSignature(next);
}
