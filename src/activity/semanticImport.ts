import type { ProcessCheck } from '../conversion/processCompatibility';
import type { ProcessNode } from '../conversion/processLanguage';
import {
  ACTIVITY_SEMANTIC_FORMAT, ActivitySemanticError, validateActivitySemantics,
  type ActivityAction, type ActivityInteractionDefinition, type ActivityOccurrence,
  type ActivityPaBaseline, type ActivityPin, type ActivityProcessReference,
  type ActivitySemanticDocument, type ActivitySemanticEdge, type ActivitySemanticNode,
} from './semanticDocument';

/** Binds one interaction token in the exact source revision checked by ProcessCheck. */
export interface ProvisionalActivityUsage extends ActivityOccurrence {
  sourceOffset: number;
  symbol: string;
  nodeId?: string;
  pins?: ActivityAction['pins'];
}

export interface ActivityImportOptions {
  processId?: string;
  interactions?: readonly ActivityInteractionDefinition[];
  /** Phase 1A fixture adapter. When supplied, every interaction needs an explicit binding. */
  provisionalUsages?: readonly ProvisionalActivityUsage[];
  /** Phase 1A mapping from a resolved parser symbol to a Process Library ID. */
  provisionalProcessReferences?: Readonly<Record<string, ActivityProcessReference>>;
}

type BuilderExpression =
  | { type: 'continue' | 'terminate' }
  | { type: 'prefix'; id: string; next: { type: 'continue' } }
  | { type: 'ref'; name: string }
  | { type: 'sequence'; branches: BuilderExpression[]; guards: [] }
  | { type: 'group'; attrs: [{ kind: 'activityFinal' }]; body: BuilderExpression };

interface BuilderOutput {
  nodes: readonly { id: string; kind: string; interaction?: string; ref?: string }[];
  edges: readonly { kind: string; source: string; target: string }[];
}

type BuildActivity = (
  expression: BuilderExpression,
  context: { interactions: Record<string, { label: string }> },
) => BuilderOutput;

function capturePaBaseline(
  edges: readonly ControlFlow[],
  usagePins: ReadonlyMap<string, readonly ActivityPin[]>,
): ActivityPaBaseline {
  return {
    controlEdges: edges.map(({ id, source, target }) => ({ id, sourceNodeId: source.nodeId, targetNodeId: target.nodeId })),
    usagePins: [...usagePins].map(([usageId, pins]) => ({ usageId, pins: pins.map(pin => ({ ...pin })) })),
  };
}

/**
 * Import a supported accepted AST once. PrettyAD builds the control edges and
 * boundary nodes. Its temporary IDs are replaced before the semantic document
 * is saved, so projecting the saved model never allocates another identity.
 */
export function materializeActivitySemantics(
  accepted: ProcessCheck,
  options: ActivityImportOptions,
  buildActivity: BuildActivity,
): ActivitySemanticDocument {
  if (accepted.target !== 'AD' || !accepted.validSyntax || !accepted.compatible || !accepted.ast) {
    throw new ActivitySemanticError('INCOMPATIBLE_PA', '$.accepted', 'A compatible Activity ProcessCheck is required.');
  }

  const interactions = new Map<string, ActivityInteractionDefinition>();
  for (const def of options.interactions ?? []) {
    const { id } = def;
    if (interactions.has(id)) throw new ActivitySemanticError('DUPLICATE_ID', '$.interactions', `Duplicate interaction ID "${id}".`);
    interactions.set(id, structuredClone(def));
  }
  const bindings = new Map<number, ProvisionalActivityUsage>();
  for (const [index, binding] of (options.provisionalUsages ?? []).entries()) {
    if (!Number.isInteger(binding.sourceOffset) || binding.sourceOffset < 0 || bindings.has(binding.sourceOffset)) {
      throw new ActivitySemanticError('INVALID_USAGE_BINDING', `$.provisionalUsages[${index}].sourceOffset`,
        `Invalid or duplicate usage binding at offset ${binding.sourceOffset}.`);
    }
    bindings.set(binding.sourceOffset, binding);
  }

  const legacyDefinitions = new Map<string, ActivityInteractionDefinition>();
  const plannedNodes = new Map<string, ActivitySemanticNode>();
  const labels = new Map<string, { label: string }>();
  function lower(node: ProcessNode): BuilderExpression {
    switch (node.kind) {
      case 'group':
        return lower(node.children[0]);
      case 'region':
        if (node.attributes?.length === 1 && node.attributes[0].text === 'activityFinal') {
          return { type: 'group', attrs: [{ kind: 'activityFinal' }], body: lower(node.children[0]) };
        }
        break;
      case 'strict':
        return { type: 'sequence', branches: node.children.map(lower), guards: [] };
      case 'marker':
        return { type: ['C', '©'].includes(node.operator.text) ? 'continue' : 'terminate' };
      case 'interaction': {
        if (node.details?.length || node.children.length) break;
        const symbol = node.operator.text;
        const offset = node.operator.span.start.offset;
        const binding = bindings.get(offset);
        if (options.provisionalUsages && binding?.symbol !== symbol) {
          throw new ActivitySemanticError('INVALID_USAGE_BINDING', `$.accepted.ast@${offset}`,
            `Missing or mismatched usage binding for "${symbol}" at offset ${offset}.`);
        }
        bindings.delete(offset);
        const settings = binding ?? { usageId: crypto.randomUUID(), interactionId: symbol };
        let definition = interactions.get(settings.interactionId);
        if (!definition) {
          if (binding) throw new ActivitySemanticError('UNKNOWN_INTERACTION', `$.accepted.ast@${offset}`,
            `Unknown interaction "${settings.interactionId}" for usage "${settings.usageId}".`);
          definition = legacyDefinitions.get(symbol) ?? { id: crypto.randomUUID(), name: symbol };
          legacyDefinitions.set(symbol, definition);
        }
        const key = `usage:${settings.usageId}`;
        if (plannedNodes.has(key)) throw new ActivitySemanticError('DUPLICATE_ID', `$.accepted.ast@${offset}`,
          `Duplicate usage ID "${settings.usageId}".`);
        const occurrence = {
          usageId: settings.usageId, interactionId: definition.id,
          ...(binding?.local && { local: structuredClone(binding.local) }),
        };
        plannedNodes.set(key, {
          id: binding?.nodeId ?? crypto.randomUUID(), kind: 'action', occurrence,
          ...(binding?.pins && { pins: binding.pins.map(pin => ({ ...pin })) }),
        });
        labels.set(key, { label: occurrence.local?.label ?? definition.name ?? definition.id });
        return { type: 'prefix', id: key, next: { type: 'continue' } };
      }
      case 'ref': {
        const symbol = node.reference?.text ?? '';
        const references = options.provisionalProcessReferences;
        const target = references && Object.hasOwn(references, symbol) ? references[symbol] : undefined;
        if (!target) throw new ActivitySemanticError('UNRESOLVED_IDENTITY', `$.accepted.ast@${node.span.start.offset}`,
          `Process reference "${symbol}" needs an explicit process ID.`);
        const id = crypto.randomUUID();
        const key = `call:${id}`;
        plannedNodes.set(key, { id, kind: 'call', processReference: { ...target } });
        labels.set(key, { label: target.label });
        return { type: 'ref', name: key };
      }
    }
    const offset = node.span.start.offset;
    throw new ActivitySemanticError('UNSUPPORTED_CONSTRUCT', `$.accepted.ast@${offset}`,
      `GHIP cannot project accepted Activity construct "${node.kind}" at offset ${offset}.`);
  }

  const expression = lower(accepted.ast);
  if (bindings.size) throw new ActivitySemanticError('INVALID_USAGE_BINDING', '$.provisionalUsages',
    `Unused Activity usage binding at offset ${bindings.keys().next().value}.`);
  const built = buildActivity(expression, { interactions: Object.fromEntries(labels) });
  const nodes = new Map<string, ActivitySemanticNode>();
  for (const { id, kind, interaction, ref } of built.nodes) {
    if (kind === 'initial' || kind === 'connector' || kind === 'flowFinal' || kind === 'activityFinal') {
      nodes.set(id, { id: crypto.randomUUID(), kind });
      continue;
    }
    const planned = plannedNodes.get(interaction ?? ref ?? '');
    if (!planned || planned.kind !== kind) throw new Error(`Unmapped PrettyAD node "${id}" of kind "${kind}".`);
    nodes.set(id, planned);
  }
  const edges = built.edges.map(edge => {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target || edge.kind !== 'control') throw new Error('Unexpected PrettyAD flow during Activity import.');
    return {
      id: crypto.randomUUID(), kind: 'control' as const,
      source: { nodeId: source.id }, target: { nodeId: target.id },
    };
  });
  const document: ActivitySemanticDocument = {
    format: ACTIVITY_SEMANTIC_FORMAT, version: 1, processId: options.processId ?? crypto.randomUUID(),
    interactions: [...interactions.values(), ...legacyDefinitions.values()],
    nodes: [...nodes.values()], edges, conditions: [],
    paBaseline: capturePaBaseline(edges, new Map(options.provisionalUsages?.flatMap(binding =>
      binding.pins === undefined ? [] : [[binding.usageId, binding.pins] as const]))),
  };
  validateActivitySemantics(document);
  return document;
}

function reconcileError(path: string, message: string): never {
  throw new ActivitySemanticError('UNRESOLVED_IDENTITY', path, message);
}

type ControlFlow = Extract<ActivitySemanticEdge, { kind: 'control' }>;

function controlPair(edge: ControlFlow) {
  return JSON.stringify([edge.source.nodeId, edge.target.nodeId]);
}

function requireUneditedControlPath(previous: ActivitySemanticDocument, current: readonly ControlFlow[]) {
  if (!previous.paBaseline) reconcileError('$.edges', 'Control-flow changes need a PA source baseline before reimport.');
  const sourceEdges = new Map(previous.paBaseline.controlEdges.map(edge => [edge.id, edge]));
  for (const edge of current) {
    const source = sourceEdges.get(edge.id);
    if (!source || source.sourceNodeId !== edge.source.nodeId || source.targetNodeId !== edge.target.nodeId) {
      reconcileError('$.edges', `Locally added or reconnected control edge "${edge.id}" conflicts with the reimport.`);
    }
    sourceEdges.delete(edge.id);
  }
  const deleted = sourceEdges.values().next().value;
  if (deleted) reconcileError('$.edges', `Locally deleted control edge "${deleted.id}" conflicts with the reimport.`);
}

function reconcilePinBinding(
  path: string,
  binding: ProvisionalActivityUsage,
  incomingPins: readonly ActivityPin[],
  old: ActivityAction | undefined,
  sourcePins: readonly ActivityPin[] | undefined,
  owners: ReadonlyMap<string, string>,
  incomingIds: Set<string>,
) {
  const localPins = new Map(old?.pins?.map(pin => [pin.id, pin]));
  const lastDeclared = new Map((sourcePins ?? old?.pins)?.map(pin => [pin.id, pin]));
  for (const [index, pin] of incomingPins.entries()) {
    const pinPath = `${path}[${index}]`;
    if (incomingIds.has(pin.id)) reconcileError(`${pinPath}.id`, `Duplicate incoming pin ID "${pin.id}".`);
    incomingIds.add(pin.id);
    const owner = owners.get(pin.id);
    if (owner !== undefined && owner !== binding.usageId) {
      reconcileError(`${pinPath}.id`, `Conflicting owner for pin "${pin.id}": usage "${owner}" cannot move to "${binding.usageId}".`);
    }
    if (!old) continue;
    const local = localPins.get(pin.id);
    if (!local) reconcileError(`${pinPath}.id`, `Pin "${pin.id}" has no local correspondence on usage "${binding.usageId}".`);
    if (pin.direction !== local.direction) reconcileError(`${pinPath}.direction`, `Conflicting direction for pin "${pin.id}".`);
    const source = lastDeclared.get(pin.id);
    for (const field of ['name', 'type'] as const) {
      if (pin[field] !== local[field] && (!source || pin[field] !== source[field])) {
        reconcileError(`${pinPath}.${field}`, `Conflicting ${field} for pin "${pin.id}".`);
      }
    }
    lastDeclared.delete(pin.id);
  }
  for (const id of lastDeclared.keys()) {
    if (localPins.has(id)) reconcileError(path, `Explicit binding for usage "${binding.usageId}" omits existing source pin "${id}".`);
  }
}

/**
 * Reimport the supported linear action path using explicit usage IDs.
 * Existing occurrence edits and object flows stay on those IDs. A control
 * edge survives only when its exact endpoint pair survives unambiguously.
 */
export function reconcileActivitySemantics(
  previous: ActivitySemanticDocument,
  accepted: ProcessCheck,
  options: ActivityImportOptions,
  buildActivity: BuildActivity,
): ActivitySemanticDocument {
  validateActivitySemantics(previous);
  if (options.processId !== undefined && options.processId !== previous.processId) {
    reconcileError('$.processId', 'The accepted revision must belong to the same Activity process.');
  }
  if (!options.provisionalUsages) reconcileError('$.provisionalUsages', 'PA reconciliation requires explicit usage bindings.');
  if (previous.nodes.some(node => node.kind === 'call')) {
    reconcileError('$.nodes', 'PA reconciliation needs explicit call-site IDs to reconcile process call nodes.');
  }

  const occurrences = new Map(previous.nodes.flatMap(node =>
    node.kind === 'action' ? [[node.occurrence.usageId, node] as const] : []));
  const incomingUsages = new Set(options.provisionalUsages.map(binding => binding.usageId));
  for (const usageId of occurrences.keys()) {
    if (!incomingUsages.has(usageId)) {
      reconcileError('$.provisionalUsages', `Existing usage "${usageId}" has no explicit correspondence.`);
    }
  }
  const pinOwners = new Map([...occurrences.values()].flatMap(node =>
    (node.pins ?? []).map(pin => [pin.id, node.occurrence.usageId] as const)));
  const sourcePins = new Map(previous.paBaseline?.usagePins.map(usage => [usage.usageId, usage.pins]));
  const incomingPinIds = new Set<string>();
  const bindings = options.provisionalUsages.map((binding, index) => {
    const old = occurrences.get(binding.usageId);
    if (old && (old.occurrence.interactionId !== binding.interactionId ||
      (binding.nodeId !== undefined && binding.nodeId !== old.id))) {
      reconcileError('$.provisionalUsages', `Conflicting stable IDs for usage "${binding.usageId}".`);
    }
    if (binding.pins !== undefined) {
      reconcilePinBinding(`$.provisionalUsages[${index}].pins`, binding, binding.pins, old,
        sourcePins.get(binding.usageId), pinOwners, incomingPinIds);
      sourcePins.set(binding.usageId, binding.pins);
    }
    if (!old) return binding;
    return { ...binding, nodeId: old.id, local: old.occurrence.local, pins: old.pins };
  });

  const definitions = new Map(previous.interactions.map(definition => [definition.id, definition]));
  for (const definition of options.interactions ?? []) {
    if (!definitions.has(definition.id)) definitions.set(definition.id, definition);
  }
  const next = materializeActivitySemantics(accepted, {
    ...options, processId: previous.processId, interactions: [...definitions.values()], provisionalUsages: bindings,
  }, buildActivity);

  // This adapter emits one entry and one exit for its linear expressions.
  // Keep those boundary IDs only when the previous path has the same unique roles.
  const boundaries = new Map<ActivitySemanticNode['kind'], string>();
  for (const node of previous.nodes) {
    if (node.kind === 'action') continue;
    if (boundaries.has(node.kind)) reconcileError('$.nodes', `Ambiguous Activity boundary role "${node.kind}".`);
    boundaries.set(node.kind, node.id);
  }
  const remap = new Map<string, string>();
  for (const node of next.nodes) {
    if (node.kind === 'action') continue;
    const boundaryId = boundaries.get(node.kind);
    if (!boundaryId) reconcileError('$.nodes', `No stable correspondence for Activity role "${node.kind}".`);
    remap.set(node.id, boundaryId);
    boundaries.delete(node.kind);
  }
  if (boundaries.size) reconcileError('$.nodes', 'Existing Activity boundary has no correspondence in the accepted revision.');

  const previousControl = previous.edges.filter((edge): edge is ControlFlow => edge.kind === 'control');
  const earlierEdges = new Map<string, ControlFlow>();
  for (const edge of previousControl) {
    const key = controlPair(edge);
    if (earlierEdges.has(key)) reconcileError('$.edges', `Ambiguous control-flow IDs at edge "${edge.id}".`);
    earlierEdges.set(key, edge);
  }
  let addedControl = false;
  const edges = next.edges.map(edge => {
    if (edge.kind !== 'control') reconcileError('$.edges', 'PA reconciliation expected a linear control flow.');
    const source = { nodeId: remap.get(edge.source.nodeId) ?? edge.source.nodeId };
    const target = { nodeId: remap.get(edge.target.nodeId) ?? edge.target.nodeId };
    const current = { ...edge, source, target };
    const key = controlPair(current);
    const old = earlierEdges.get(key);
    earlierEdges.delete(key);
    if (!old) addedControl = true;
    return old ?? current;
  });
  const replacedEdges = [...earlierEdges.values()];
  const guarded = replacedEdges.find(edge => edge.conditionId !== undefined);
  if (guarded) reconcileError('$.edges', `Guarded control edge "${guarded.id}" needs an explicit rebind before reimport.`);
  if (addedControl || replacedEdges.length) requireUneditedControlPath(previous, previousControl);

  const result: ActivitySemanticDocument = {
    ...next,
    nodes: next.nodes.map(node => ({ ...node, id: remap.get(node.id) ?? node.id })),
    edges: [...edges, ...previous.edges.filter(edge => edge.kind === 'object')],
    conditions: previous.conditions,
    paBaseline: capturePaBaseline(edges, sourcePins),
    ...(previous.retiredIds || replacedEdges.length ? {
      retiredIds: {
        elements: [...(previous.retiredIds?.elements ?? []), ...replacedEdges.map(edge => edge.id)],
        usages: previous.retiredIds?.usages ?? [],
      },
    } : {}),
  };
  validateActivitySemantics(result);
  return result;
}
