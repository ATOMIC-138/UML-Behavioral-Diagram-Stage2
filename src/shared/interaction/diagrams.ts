/**
 * Diagram-specific rules for the shared interaction model: which fields each element kind owns,
 * how it reads / writes them, where each document keeps its interaction library, and the edit hooks
 * the three editors call. The algorithm itself is common (./share.ts).
 *
 * Library location — the process-algebra context every document already saves:
 *   SD  `model.meta.context.interactions`   (Pretty SD files already store definitions there)
 *   AD  `doc.meta.source.context.interactions` (PrettyAD import), else `doc.meta.context.interactions`
 *   SMD `doc.meta.context.interactions`     (PA conversion stores its context there)
 */
import { syncInteractionWithUml } from '../../model/interactionLabel';
import type { StateMachineDocument, StateNode, TransitionEdge } from '../../types/graph';
import { compactDefinition, fromSmdTransition, MESSAGE_SORT_ALIASES, toSmdTransition, writeDefinition, type DefinitionDialect } from './adapters';
import { isReservedContextKey, readInteractionLibrary } from './library';
import {
  applyDefinition,
  applyUpdates,
  getField,
  mergeFields,
  ownedValues,
  setField,
  shareElementEdit,
  type ElementAdapter,
  type FieldPath,
  type FieldValues,
} from './share';
import type { InteractionDefinition, InteractionLibrary, MessageSort } from './types';

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : undefined);

/** Writes the given library entries into a context object (returns a new context). */
function withEntries(
  context: unknown, library: InteractionLibrary, ids: Iterable<string>, dialect: DefinitionDialect, explicitBindings = false,
): Raw {
  const ctx: Raw = isRecord(context) ? { ...context } : {};
  const interactions: Raw = isRecord(ctx.interactions) ? { ...ctx.interactions } : {};
  for (const id of ids) {
    if (!Object.hasOwn(library, id)) continue;
    const existing = interactions[id];
    const definition = library[id];
    const entry = writeDefinition(definition, dialect);
    // Saving SD fields preserves a source spelling such as sync/async when the async kind is unchanged.
    const isSignalDef = definition.sd?.messageSort === 'asynchronous' && definition.sd.asyncKind === 'signal';
    if (dialect === 'sd' && isRecord(existing) && isRecord(entry) && typeof existing.type === 'string' &&
        Object.hasOwn(MESSAGE_SORT_ALIASES, existing.type) &&
        MESSAGE_SORT_ALIASES[existing.type] === definition.sd?.messageSort &&
        (definition.sd?.messageSort !== 'asynchronous' || (existing.type === 'signal') === isSignalDef)) {
      entry.type = existing.type;
    }
    if (explicitBindings && isRecord(entry)) {
      if (isSignalDef) {
        delete entry.arguments;
        if (definition.arguments !== undefined) entry.payload = [...definition.arguments];
      } else {
        delete entry.payload;
        if (definition.arguments !== undefined) entry.arguments = [...definition.arguments];
      }
      if (definition.returnValue !== undefined) entry.returnValue = definition.returnValue;
    }
    Object.defineProperty(interactions, id, { value: entry, enumerable: true, writable: true, configurable: true });
  }
  ctx.interactions = interactions;
  return ctx;
}

const changedIds = (before: InteractionLibrary, after: InteractionLibrary) =>
  Object.keys(after).filter((id) => JSON.stringify(before[id]) !== JSON.stringify(after[id]));

// =============================================================================================
// Sequence Diagram — messages
// =============================================================================================

export interface SequenceMessageLike {
  siteId?: string;
  asyncKind?: 'call' | 'signal';
  signalRefId?: string;
  operationRefId?: string;
  payload?: string[];
  arguments?: string[];

  id: string;
  interaction?: string;
  label?: string;
  sender?: string;
  receiver?: string;
  type?: string;
  guard?: string;
}
export interface SequenceModelLike {
  messages: SequenceMessageLike[];
  meta?: { context?: unknown };
}

export const sequenceMessageAdapter: ElementAdapter<SequenceMessageLike> = {
  diagram: 'sd',
  fields: ['name', 'caller', 'callee', 'guard', 'sd.messageSort'],
  idOf: (m) => text(m.interaction),
  read(m) {
    const sort = m.type ? (MESSAGE_SORT_ALIASES[m.type] ?? (m.type as MessageSort)) : undefined;
    return compactDefinition({
      id: m.interaction ?? m.id,
      name: text(m.label),
      caller: sort === 'found' ? null : text(m.sender),
      callee: sort === 'lost' ? null : text(m.receiver),
      guard: text(m.guard),
      sd: sort ? { messageSort: sort } : undefined,
    });
  },
  write(m, v) {
    const out: SequenceMessageLike = { ...m };
    const put = (key: 'label' | 'guard', value: unknown) => {
      if (text(value)) out[key] = value as string;
      else delete out[key];
    };
    if ('name' in v) put('label', v.name);
    if ('guard' in v) put('guard', v.guard);
    if ('caller' in v) out.sender = text(v.caller) ?? '';
    if ('callee' in v) out.receiver = text(v.callee) ?? '';
    if ('sd.messageSort' in v && text(v['sd.messageSort'])) out.type = v['sd.messageSort'] as string;
    return out;
  },
};

export const sequenceLibrary = (model: Pick<SequenceModelLike, 'meta'>): InteractionLibrary =>
  readInteractionLibrary(model.meta?.context ?? {});

function withSequenceLibrary<M extends SequenceModelLike>(
  model: M, before: InteractionLibrary, library: InteractionLibrary, explicitId?: string,
): M {
  const ids = explicitId ? [explicitId] : changedIds(before, library);
  if (!ids.length) return model;
  return { ...model, meta: { ...(model.meta ?? {}), context: withEntries(model.meta?.context, library, ids, 'sd', Boolean(explicitId)) } } as M;
}

/** Edit hook for the SD editor (`updateMessage`): shares the edited message's fields. */
export function shareSequenceMessageEdit<M extends SequenceModelLike>(before: M, after: M, messageId: string): M {
  const was = before.messages.find((m) => m.id === messageId);
  const now = after.messages.find((m) => m.id === messageId);
  if (!was || !now) return after;
  const library = sequenceLibrary(after);
  const shared = shareElementEdit(sequenceMessageAdapter, after.messages, library, was, now, (a, b) => a.id === b.id);
  if (!shared.updates.length && shared.library === library) return after;
  const messages = applyUpdates(sequenceMessageAdapter, after.messages, shared.updates);
  return withSequenceLibrary({ ...after, messages } as M, library, shared.library);
}

/** Saves a definition from the shared editor into an SD model (library + every message using it). */
export function applySequenceDefinition<M extends SequenceModelLike>(
  model: M, definition: InteractionDefinition, explicitBindings = false,
): M {
  const library = sequenceLibrary(model);
  const shared = applyDefinition(sequenceMessageAdapter, model.messages, library, definition);
  const messages = applyUpdates(sequenceMessageAdapter, model.messages, shared.updates).map(m => {
    if (m.interaction !== definition.id || (!m.asyncKind && m.type !== 'asynchronous')) return m;
    const {asyncKind, operationRefId, signalRefId, payload, arguments: args, ...rest} = m;
    if (m.type !== 'asynchronous') return rest;
    return definition.sd?.asyncKind === 'signal'
      ? {...rest, asyncKind: 'signal' as const, signalRefId: definition.signalRefId, payload: definition.arguments}
      : {...rest, asyncKind: 'call' as const, operationRefId: definition.operationRefId, arguments: definition.arguments};
  });
  if (explicitBindings) {
    // Signature expansion also serves legacy diagrams. F1 actuals come from the submitted fields.
    const saved = shared.library[definition.id];
    shared.library[definition.id] = { ...saved, arguments: definition.arguments, returnValue: definition.returnValue };
  }
  return withSequenceLibrary({ ...model, messages } as M, library, shared.library, explicitBindings ? definition.id : undefined);
}

/** Saves a definition edited for one SD message (relinking the message when its id changed). */
export function saveSequenceMessageDefinition<M extends SequenceModelLike>(model: M, messageId: string, definition: InteractionDefinition): M {
  const relinked = {
    ...model,
    messages: model.messages.map((m) => (m.id === messageId ? { ...m, interaction: definition.id } : m)),
  } as M;
  return applySequenceDefinition(relinked, definition);
}

/** The definition an SD message refers to (library entry overlaid with the message's own fields). */
export function sequenceMessageDefinition(model: Pick<SequenceModelLike, 'meta'>, message: SequenceMessageLike): InteractionDefinition {
  const id = sequenceMessageAdapter.idOf(message) ?? message.id;
  const own = sequenceMessageAdapter.read(message);
  const def = mergeFields(sequenceLibrary(model)[id] ?? { id }, own, sequenceMessageAdapter.fields);
  if (message.siteId) def.extra = { ...def.extra, librarySiteId: message.siteId };
  if (message.asyncKind === 'signal') return {...def, sd: {...def.sd, asyncKind: 'signal'}, signalRefId: message.signalRefId ?? def.signalRefId, arguments: message.payload ?? def.arguments};
  if (message.asyncKind === 'call') return {...def, sd: {...def.sd, asyncKind: undefined}, operationRefId: message.operationRefId ?? def.operationRefId, arguments: message.arguments ?? def.arguments};
  return def;
}

// =============================================================================================
// Activity Diagram — action / object nodes (the AD model is mutable)
// =============================================================================================

export interface ActivityNodeLike {
  id: string;
  interaction?: string;
  label?: string;
  objectType?: string;
  state?: string;
  keyword?: string;
  [key: string]: unknown;
}
export interface ActivityDocLike {
  nodes: ActivityNodeLike[];
  meta?: { source?: { context?: unknown; [key: string]: unknown }; context?: unknown; [key: string]: unknown };
}

const AD_PROPS: Partial<Record<FieldPath, keyof ActivityNodeLike>> = {
  name: 'label',
  'ad.type': 'objectType',
  'ad.state': 'state',
  'ad.keyword': 'keyword',
};

/** The AD node properties (for `ActivityModel.updateNode`) that represent the given values. */
export function activityNodeProps(values: FieldValues): Partial<ActivityNodeLike> {
  const props: Partial<ActivityNodeLike> = {};
  for (const [field, prop] of Object.entries(AD_PROPS) as Array<[FieldPath, keyof ActivityNodeLike]>) {
    if (field in values) (props as Raw)[prop] = text(values[field]) ?? (prop === 'label' ? '' : undefined);
  }
  return props;
}

export const activityNodeAdapter: ElementAdapter<ActivityNodeLike> = {
  diagram: 'ad',
  fields: ['name', 'ad.type', 'ad.state', 'ad.keyword'],
  idOf: (n) => text(n.interaction),
  read: (n) =>
    compactDefinition({
      id: n.interaction ?? n.id,
      name: text(n.label),
      ad: { type: text(n.objectType), state: text(n.state), keyword: text(n.keyword) },
      ...(typeof n.librarySiteId === 'string' ? { extra: { librarySiteId: n.librarySiteId } } : {}),
    }),
  write: (n, v) => ({ ...n, ...activityNodeProps(v) }),
};

/** The context holding an AD document's interaction definitions (created on first write). */
function activityContext(doc: ActivityDocLike, create: boolean): Raw | undefined {
  const meta = doc.meta;
  if (meta && isRecord(meta.source) && isRecord(meta.source.context)) return meta.source.context;
  if (meta && isRecord(meta.context)) return meta.context;
  if (!create) return undefined;
  doc.meta = doc.meta ?? {};
  const context: Raw = {};
  if (isRecord(doc.meta.source)) doc.meta.source.context = context;
  else doc.meta.context = context;
  return context;
}

export const activityLibrary = (doc: ActivityDocLike): InteractionLibrary => readInteractionLibrary(activityContext(doc, false) ?? {});

function storeActivityLibrary(doc: ActivityDocLike, before: InteractionLibrary, library: InteractionLibrary) {
  const ids = changedIds(before, library);
  if (!ids.length) return;
  const context = activityContext(doc, true)!;
  // PrettyAD also accepts definitions at the top level of the context; keep that style only when the
  // context already holds such a definition (a context of settings like `options` / `notes` is not one).
  const shorthand = !isRecord(context.interactions) && Object.keys(context).some((key) => !isReservedContextKey(key));
  for (const id of ids) {
    const entry = writeDefinition(library[id], 'ad');
    if (shorthand) context[id] = entry;
    else context.interactions = { ...(isRecord(context.interactions) ? context.interactions : {}), [id]: entry };
  }
}

/**
 * Edit hook for the AD editor (`ActivityModel.updateNode`, mutates in place): shares the edited node's
 * fields. `updateNode` is the editor's own update so resized nodes stay laid out correctly.
 */
export function shareActivityNodeEdit(
  doc: ActivityDocLike,
  nodeId: string,
  before: ActivityNodeLike,
  updateNode: (id: string, props: Partial<ActivityNodeLike>) => void,
): void {
  const now = doc.nodes.find((n) => n.id === nodeId);
  if (!now) return;
  const library = activityLibrary(doc);
  const shared = shareElementEdit(activityNodeAdapter, doc.nodes, library, before, now, (a, b) => a.id === b.id);
  for (const { element, values } of shared.updates) updateNode(element.id, activityNodeProps(values));
  storeActivityLibrary(doc, library, shared.library);
}

/** Saves a definition from the shared editor into an AD document (in place). */
export function applyActivityDefinition(
  doc: ActivityDocLike,
  definition: InteractionDefinition,
  updateNode: (id: string, props: Partial<ActivityNodeLike>) => void,
): void {
  const library = activityLibrary(doc);
  const shared = applyDefinition(activityNodeAdapter, doc.nodes, library, definition);
  for (const { element, values } of shared.updates) updateNode(element.id, activityNodeProps(values));
  storeActivityLibrary(doc, library, shared.library);
}

/**
 * Saves a definition edited for one AD node (in place). An empty id unlinks the node and edits it
 * alone; otherwise the node is (re)linked and every node of that interaction is updated.
 */
export function saveActivityNodeDefinition(
  doc: ActivityDocLike,
  nodeId: string,
  definition: InteractionDefinition,
  updateNode: (id: string, props: Partial<ActivityNodeLike>) => void,
): void {
  const node = doc.nodes.find((n) => n.id === nodeId);
  if (!node) return;
  // Site identity belongs to this node, even when its behavior is linked.
  if (typeof definition.extra?.librarySiteId === 'string') {
    node.librarySiteId = definition.extra.librarySiteId;
    if (definition.id) node.interaction = definition.id;
    else delete node.interaction;
    updateNode(nodeId, activityNodeProps(ownedValues(activityNodeAdapter, definition)));
    return;
  }
  if (!definition.id) {
    delete node.interaction;
    if (Object.hasOwn(node, 'librarySiteId')) delete node.librarySiteId;
    updateNode(nodeId, activityNodeProps(ownedValues(activityNodeAdapter, definition)));
    return;
  }
  node.interaction = definition.id;
  applyActivityDefinition(doc, definition, updateNode);
}

export function activityNodeDefinition(doc: ActivityDocLike, node: ActivityNodeLike): InteractionDefinition {
  const id = activityNodeAdapter.idOf(node) ?? node.id;
  const own = activityNodeAdapter.read(node);
  const merged = mergeFields(activityLibrary(doc)[id] ?? { id }, own, activityNodeAdapter.fields);
  return own.extra ? { ...merged, extra: { ...merged.extra, ...own.extra } } : merged;
}

// =============================================================================================
// State Machine Diagram — states (PA conversion) and transitions (transition labels)
// =============================================================================================

export const stateMachineStateAdapter: ElementAdapter<StateNode> = {
  diagram: 'smd',
  fields: ['name'],
  idOf: (n) => text(n.interaction),
  read: (n) => compactDefinition({ id: n.interaction ?? n.id, name: text(n.label) }),
  write: (n, v) => {
    if (!('name' in v)) return n;
    const out = { ...n };
    if (text(v.name)) out.label = v.name as string;
    else delete out.label;
    return out;
  },
};

/**
 * Inherited / enclosing PA guards and their sources are NOT shared: they come from where each transition
 * sits in the process algebra, so two transitions of the same interaction can have different ones.
 */
const TRANSITION_FIELDS: readonly FieldPath[] = [
  'name', 'guard', 'pre', 'post', 'signature', 'behavior.reference', 'behavior.expression',
  'smd.triggers', 'smd.smdName', 'extra.attributes',
];
const TRANSITION_LOCAL_FIELDS: readonly FieldPath[] = ['smd.inheritedGuards', 'smd.inheritedSources'];

/** A definition without the per-transition parts (what the library keeps). */
export function withoutTransitionLocals(def: InteractionDefinition): InteractionDefinition {
  let out = def;
  const attrs = def.extra?.attributes;
  if (isRecord(attrs) && attrs.librarySiteId) {
    const { librarySiteId: _site, ...shared } = attrs;
    out = setField(out, 'extra.attributes', Object.keys(shared).length ? shared : undefined);
  }
  for (const field of TRANSITION_LOCAL_FIELDS) out = setField(out, field, undefined);
  return out;
}
/** Definition parts a plain Stage 2 transition (`triggers [guard] / effect`) can show without Group L fields. */
const PLAIN_TRANSITION_FIELDS = new Set<FieldPath>(['name', 'guard', 'smd.triggers']);
/** Group L fields that make a transition keep an augmented interaction. */
const GROUP_L_FIELDS: readonly FieldPath[] = [...TRANSITION_FIELDS.filter((f) => !PLAIN_TRANSITION_FIELDS.has(f)), ...TRANSITION_LOCAL_FIELDS];

export const stateMachineTransitionAdapter: ElementAdapter<TransitionEdge> = {
  diagram: 'smd',
  fields: TRANSITION_FIELDS,
  idOf: (e) => text(e.sourceInteractionId),
  // Inspector edits change triggers / guard / effect before the interaction is synced: read them first.
  read: (e) => fromSmdTransition(syncInteractionWithUml(e), e.sourceInteractionId ?? e.id),
  write(e, values) {
    let def = fromSmdTransition(syncInteractionWithUml(e), e.sourceInteractionId ?? e.id);
    for (const [field, value] of Object.entries(values) as Array<[FieldPath, unknown]>) def = setField(def, field, value);
    const smd = toSmdTransition(def);
    // A plain Stage 2 transition stays plain (`triggers [guard] / effect`) unless it needs Group L fields.
    const needsGroupL = e.interaction !== undefined || GROUP_L_FIELDS.some((f) => hasValue(getField(def, f)));
    const { triggers: _t, guard: _g, effect: _e, sourceText: _s, interaction: _i, label: oldLabel, ...rest } = e;
    // The edge label follows the shared name, as the transition dialog always did for the edited edge.
    const named = 'name' in values || 'smd.smdName' in values;
    const label = named ? (def.smd?.smdName || def.name || oldLabel) : oldLabel;
    return {
      ...rest,
      ...(label !== undefined ? { label } : {}),
      ...(smd.triggers ? { triggers: smd.triggers } : {}),
      ...(smd.guard ? { guard: smd.guard } : {}),
      ...(smd.effect ? { effect: smd.effect } : {}),
      ...(needsGroupL ? { interaction: smd.interaction } : {}),
    };
  },
};

const hasValue = (v: unknown) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);

export const stateMachineLibrary = (doc: Pick<StateMachineDocument, 'meta'>): InteractionLibrary =>
  readInteractionLibrary(doc.meta?.context ?? {});

function withStateMachineLibrary(doc: StateMachineDocument, before: InteractionLibrary, library: InteractionLibrary): StateMachineDocument {
  const stored = Object.fromEntries(Object.entries(library).map(([id, def]) => [id, withoutTransitionLocals(def)]));
  const ids = changedIds(before, stored);
  if (!ids.length) return doc;
  return { ...doc, meta: { ...(doc.meta ?? {}), context: withEntries(doc.meta?.context, stored, ids, 'smd') } };
}

/** Edit hook for the SMD editor: shares an edited transition (`kind: 'edge'`) or state (`kind: 'node'`). */
export function shareStateMachineEdit(
  before: StateMachineDocument,
  after: StateMachineDocument,
  element: { kind: 'edge' | 'node'; id: string },
): StateMachineDocument {
  const library = stateMachineLibrary(after);
  if (element.kind === 'edge') {
    const was = before.edges.find((e) => e.id === element.id);
    const now = after.edges.find((e) => e.id === element.id);
    if (!was || !now) return after;
    if (now.interaction?.behavior.attributes?.librarySiteId) return after;
    const shared = shareElementEdit(stateMachineTransitionAdapter, after.edges.filter(e => !e.interaction?.behavior.attributes?.librarySiteId), library, was, now, (a, b) => a.id === b.id);
    if (!shared.updates.length && shared.library === library) return after;
    const edges = applyUpdates(stateMachineTransitionAdapter, after.edges, shared.updates);
    return withStateMachineLibrary({ ...after, edges }, library, shared.library);
  }
  return shareStateNameEdit(before, after, element.id);
}

/** Renames one state; the editor passes its own update so the state is resized to fit. */
export type RenameState = (doc: StateMachineDocument, nodeId: string, label: string | undefined) => StateMachineDocument;
const renameStateInPlace: RenameState = (doc, nodeId, label) => ({
  ...doc,
  nodes: doc.nodes.map((n) => (n.id === nodeId ? stateMachineStateAdapter.write(n, { name: label }) : n)),
});

/** Edit hook for SMD state names: states converted from the same interaction keep the same name. */
export function shareStateNameEdit(
  before: StateMachineDocument,
  after: StateMachineDocument,
  nodeId: string,
  rename: RenameState = renameStateInPlace,
): StateMachineDocument {
  const was = before.nodes.find((n) => n.id === nodeId);
  const now = after.nodes.find((n) => n.id === nodeId);
  if (!was || !now) return after;
  const library = stateMachineLibrary(after);
  const shared = shareElementEdit(stateMachineStateAdapter, after.nodes, library, was, now, (a, b) => a.id === b.id);
  if (!shared.updates.length && shared.library === library) return after;
  let doc = after;
  for (const { element, values } of shared.updates) doc = rename(doc, element.id, text(values.name));
  return withStateMachineLibrary(doc, library, shared.library);
}

/** Saves a definition from the shared editor into an SMD document (library + transitions + states). */
export function applyStateMachineDefinition(
  doc: StateMachineDocument,
  definition: InteractionDefinition,
  rename: RenameState = renameStateInPlace,
): StateMachineDocument {
  const library = stateMachineLibrary(doc);
  const target = (definition.extra?.attributes as Raw | undefined)?.librarySiteId;
  if (typeof target === 'string') {
    // An exchange-linked edit is local. Publishing a shared behavior is handled
    // by the exchange service, never by copying this call to sibling edges.
    return { ...doc, edges: doc.edges.map(edge =>
      edge.interaction?.behavior.attributes?.librarySiteId === target
        ? stateMachineTransitionAdapter.write(edge, ownedValues(stateMachineTransitionAdapter, definition)) : edge) };
  }
  const onEdges = applyDefinition(stateMachineTransitionAdapter, doc.edges.filter(e => !e.interaction?.behavior.attributes?.librarySiteId), library, definition);
  const onNodes = applyDefinition(stateMachineStateAdapter, doc.nodes, onEdges.library, definition);
  let next: StateMachineDocument = { ...doc, edges: applyUpdates(stateMachineTransitionAdapter, doc.edges, onEdges.updates) };
  for (const { element, values } of onNodes.updates) {
    if (element.label !== text(values.name)) next = rename(next, element.id, text(values.name));
  }
  return withStateMachineLibrary(next, library, onNodes.library);
}

/** The definition a transition refers to (library entry overlaid with the transition's own fields). */
export function transitionDefinition(doc: Pick<StateMachineDocument, 'meta'>, edge: TransitionEdge): InteractionDefinition {
  const id = stateMachineTransitionAdapter.idOf(edge) ?? edge.id;
  const own = stateMachineTransitionAdapter.read(edge);
  return mergeFields(stateMachineLibrary(doc)[id] ?? { id }, own, [...TRANSITION_FIELDS, ...TRANSITION_LOCAL_FIELDS]);
}

/** How many elements of a document use each interaction id (for "used by N elements"). */
export function countUsages(ids: Array<string | undefined>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of ids) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}
