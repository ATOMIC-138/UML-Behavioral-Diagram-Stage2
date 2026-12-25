import { validateSelectionBehavior, type SelectionBehavior } from './semanticSelection';
import type { ActionValues } from './semanticActionParameters';
import { validFlow, type FlowProperties, type RateProperties } from './semanticFlowRates';
import { validTransformation, type TransformationBehavior } from './semanticTransformation';
import type { InteractionDefinition } from '../shared/interaction/types';

export const ACTIVITY_SEMANTIC_FORMAT = 'ghip-activity-semantic';

export type ActivityInteractionDefinition = Pick<InteractionDefinition, 'id' | 'name' | 'operation' | 'signature' | 'behavior'>;

export interface ActivityPin extends FlowProperties {
  id: string;
  name: string;
  direction: 'in' | 'out';
  type?: string;
  side?: 'left' | 'right' | 'top' | 'bottom';
  role?: string;
  offset?: number;
}

export interface ActivityOccurrence {
  usageId: string;
  interactionId: string;
  local?: ActionValues & { label?: string };
}

export interface ActivityProcessReference {
  processId: string;
  label: string;
}

export type ActivityAction = {
  id: string;
  kind: 'action';
  occurrence: ActivityOccurrence;
  pins?: readonly ActivityPin[];
};

export type ActivitySemanticNode =
  | ActivityAction
  | { id: string; kind: 'call'; processReference: ActivityProcessReference; pins?: readonly ActivityPin[] }
  | { id: string; kind: 'initial' | 'connector' | 'flowFinal' | 'activityFinal' };

export type NodeEndpoint = { nodeId: string };
export type PinEndpoint = NodeEndpoint & { pinId: string };

export function isProbability(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1;
}

export type ActivitySemanticEdge = { name?: string; constraint?: string; weight?: string; probability?: number } & (
  | { id: string; kind: 'control'; source: NodeEndpoint; target: NodeEndpoint; conditionId?: string }
  | ({ id: string; kind: 'object'; source: PinEndpoint; target: PinEndpoint;
    selectionBehavior?: SelectionBehavior; transformationBehavior?: TransformationBehavior } & RateProperties));

/** AD-local snapshot of an expression. The condition ID is independent of its text. */
export interface ActivityCondition {
  id: string;
  expression: string;
}

/** Last accepted source bindings. Independent of current editor edges and pins. */
export interface ActivityPaBaseline {
  controlEdges: readonly { id: string; sourceNodeId: string; targetNodeId: string }[];
  usagePins: readonly { usageId: string; pins: readonly ActivityPin[] }[];
}

export interface ActivityInterruptibleRegion {
  id: string;
  memberNodeIds: readonly string[];
}

/** GHIP-local binding. The existing control edge retains its ID and endpoints. */
export interface ActivityInterruptBinding {
  id: string;
  regionId: string;
  triggerUsageId: string;
  observedUsageId?: string;
  exitEdgeId: string;
  handlerNodeId: string;
}

/** Semantic v1. The existing Activity layout document owns the drawing and view state. */
export interface ActivitySemanticDocument {
  format: typeof ACTIVITY_SEMANTIC_FORMAT;
  version: 1;
  processId: string;
  interactions: readonly ActivityInteractionDefinition[];
  nodes: readonly ActivitySemanticNode[];
  edges: readonly ActivitySemanticEdge[];
  conditions: readonly ActivityCondition[];
  interruptibleRegions?: readonly ActivityInterruptibleRegion[];
  interruptBindings?: readonly ActivityInterruptBinding[];
  paBaseline?: ActivityPaBaseline;
  /** IDs deleted in this document's edit lineage, retained across save and reopen. */
  retiredIds?: { readonly elements: readonly string[]; readonly usages: readonly string[] };
}

export interface ActivityValidationOptions {
  mode?: 'draft' | 'complete';
  /** A complete catalog of valid external process targets when the caller has one. */
  processIds?: ReadonlySet<string>;
}

export class ActivitySemanticError extends Error {
  constructor(readonly code: string, readonly path: string, message: string) {
    super(message);
    this.name = 'ActivitySemanticError';
  }
}

// Recognized presentation-only fields can arrive on records supplied by an editor.
// Unknown semantic fields require an explicit schema change instead of silent loss.
const presentationFields = new Set([
  'x', 'y', 'width', 'height', 'w', 'h', 'waypoints', 'points', 'route', 'routing',
  'sourcePort', 'targetPort', 'manual', 'zoom', 'pan', 'selection', 'geometry',
  'layout', 'layoutSnapshot', 'camera', 'viewport',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function check(condition: unknown, code: string, path: string, message: string): asserts condition {
  if (!condition) throw new ActivitySemanticError(code, path, message);
}

function claim(ids: Set<string>, id: unknown, kind: string, path: string, retired?: ReadonlySet<string>): asserts id is string {
  check(hasText(id), 'INVALID_ID', path, `Missing ${kind} ID.`);
  check(!ids.has(id), 'DUPLICATE_ID', path, `Duplicate ${kind} ID "${id}".`);
  check(!retired?.has(id), 'RETIRED_ID', path, `Retired ${kind} ID "${id}" cannot be reused.`);
  ids.add(id);
}

function fields(record: Record<string, unknown>, allowed: readonly string[], path: string) {
  for (const key of Object.keys(record)) {
    check(allowed.includes(key) || presentationFields.has(key), 'UNKNOWN_FIELD', `${path}.${key}`,
      `Unknown Activity semantic field "${key}".`);
  }
}

function pinFields(pin: unknown, path: string): asserts pin is ActivityPin {
  check(isRecord(pin) && validFlow(pin) && hasText(pin.name) && (pin.direction === 'in' || pin.direction === 'out') &&
    (pin.type === undefined || typeof pin.type === 'string'), 'INVALID_PIN', path, 'Invalid Activity pin.');
  fields(pin, ['id', 'name', 'direction', 'type', 'side', 'role', 'offset', 'streaming', 'rateKind', 'rate', 'units'], path);
  check((pin.side === undefined || typeof pin.side === 'string' && ['left', 'right', 'top', 'bottom'].includes(pin.side)) &&
    (pin.role === undefined || hasText(pin.role)) && (pin.offset === undefined || Number.isFinite(pin.offset)),
    'INVALID_PIN', path, 'Invalid pin placement or role.');
  check(hasText(pin.id), 'INVALID_ID', `${path}.id`, 'Missing pin ID.');
}

// These are historical IDs, so the referenced edge or pin may have been deleted locally.
function validatePaBaseline(value: unknown) {
  check(isRecord(value) && Array.isArray(value.controlEdges) && Array.isArray(value.usagePins),
    'INVALID_COLLECTION', '$.paBaseline', 'Invalid PA source baseline.');
  fields(value, ['controlEdges', 'usagePins'], '$.paBaseline');
  const edgeIds = new Set<string>();
  for (const [index, edge] of value.controlEdges.entries()) {
    const path = `$.paBaseline.controlEdges[${index}]`;
    check(isRecord(edge) && hasText(edge.sourceNodeId) && hasText(edge.targetNodeId),
      'INVALID_EDGE', path, 'Invalid source control-flow baseline.');
    fields(edge, ['id', 'sourceNodeId', 'targetNodeId'], path);
    claim(edgeIds, edge.id, 'source edge', `${path}.id`);
  }
  const usageIds = new Set<string>();
  const pinIds = new Set<string>();
  for (const [index, usage] of value.usagePins.entries()) {
    const path = `$.paBaseline.usagePins[${index}]`;
    check(isRecord(usage) && Array.isArray(usage.pins), 'INVALID_COLLECTION', path, 'Invalid source usage pin baseline.');
    fields(usage, ['usageId', 'pins'], path);
    claim(usageIds, usage.usageId, 'source usage', `${path}.usageId`);
    for (const [pinIndex, pin] of usage.pins.entries()) {
      const pinPath = `${path}.pins[${pinIndex}]`;
      pinFields(pin, pinPath);
      claim(pinIds, pin.id, 'source pin', `${pinPath}.id`);
    }
  }
}

function retiredSet(value: unknown, path: string): Set<string> {
  check(Array.isArray(value), 'INVALID_COLLECTION', path, 'Expected retired IDs to be an array.');
  const ids = new Set<string>();
  value.forEach((id, index) => claim(ids, id, 'retired', `${path}[${index}]`));
  return ids;
}

export function getActivityOccurrence(document: ActivitySemanticDocument, usageId: string): ActivityAction | undefined {
  return document.nodes.find((node): node is ActivityAction =>
    node.kind === 'action' && node.occurrence.usageId === usageId);
}

export function updateActivityCondition(
  document: ActivitySemanticDocument,
  conditionId: string,
  expression: string,
): ActivitySemanticDocument {
  check(hasText(expression), 'INVALID_CONDITION', `conditions.${conditionId}.expression`, 'A condition expression is required.');
  check(document.conditions.some(({ id }) => id === conditionId), 'UNKNOWN_CONDITION',
    `conditions.${conditionId}`, `Unknown condition "${conditionId}".`);
  return {
    ...document,
    conditions: document.conditions.map(condition => condition.id === conditionId
      ? { ...condition, expression } : condition),
  };
}

export function validateActivitySemantics(
  value: unknown,
  options: ActivityValidationOptions = {},
): asserts value is ActivitySemanticDocument {
  check(isRecord(value) && value.format === ACTIVITY_SEMANTIC_FORMAT && value.version === 1,
    'UNSUPPORTED_FORMAT', '$', 'Unsupported Activity semantic document format or version.');
  fields(value, ['format', 'version', 'processId', 'interactions', 'conditions', 'nodes', 'edges',
    'retiredIds', 'paBaseline', 'interruptibleRegions', 'interruptBindings'], '$');
  check(hasText(value.processId), 'INVALID_ID', '$.processId', 'Missing process ID.');
  check(Array.isArray(value.interactions) && Array.isArray(value.conditions) &&
    Array.isArray(value.nodes) && Array.isArray(value.edges),
  'INVALID_COLLECTION', '$', 'Missing Activity semantic collections.');
  if (value.paBaseline !== undefined) validatePaBaseline(value.paBaseline);

  let retiredElements: Set<string> | undefined;
  let retiredUsages: Set<string> | undefined;
  if (value.retiredIds !== undefined) {
    check(isRecord(value.retiredIds), 'INVALID_COLLECTION', '$.retiredIds', 'Invalid retired IDs.');
    fields(value.retiredIds, ['elements', 'usages'], '$.retiredIds');
    retiredElements = retiredSet(value.retiredIds.elements, '$.retiredIds.elements');
    retiredUsages = retiredSet(value.retiredIds.usages, '$.retiredIds.usages');
  }

  const interactionIds = new Set<string>();
  for (const [index, interaction] of value.interactions.entries()) {
    const path = `$.interactions[${index}]`;
    check(isRecord(interaction) && (interaction.name === undefined || typeof interaction.name === 'string'),
      'INVALID_INTERACTION', path, 'Invalid interaction definition.');
    fields(interaction, ['id', 'name', 'operation', 'signature', 'behavior'], path);
    check([interaction.operation, interaction.signature].every(v => v === undefined || hasText(v)),
      'INVALID_INTERACTION', path, 'Invalid operation or signature.');
    if (interaction.behavior !== undefined) {
      const behavior = interaction.behavior;
      check(isRecord(behavior) && Object.keys(behavior).length > 0 && Object.values(behavior).every(hasText),
        'INVALID_INTERACTION', path, 'Invalid behavior information.');
      fields(behavior, ['reference', 'expression', 'specification'], path + '.behavior');
    }
    claim(interactionIds, interaction.id, 'interaction', `${path}.id`);
  }
  const conditionIds = new Set<string>();
  const usableConditions = new Set<string>();
  for (const [index, condition] of value.conditions.entries()) {
    const path = `$.conditions[${index}]`;
    check(isRecord(condition) && typeof condition.expression === 'string', 'INVALID_CONDITION',
      `${path}.expression`, 'Invalid condition expression.');
    fields(condition, ['id', 'expression'], path);
    claim(conditionIds, condition.id, 'condition', `${path}.id`);
    if (hasText(condition.expression)) usableConditions.add(condition.id);
    else check(options.mode === 'draft', 'INVALID_CONDITION', `${path}.expression`,
      `Condition "${condition.id}" needs an expression.`);
  }

  const elementIds = new Set<string>();
  const usageIds = new Set<string>();
  const nodeKinds = new Map<string, string>();
  const pins = new Map<string, { owner: string; direction: ActivityPin['direction'] }>();
  for (const [index, node] of value.nodes.entries()) {
    const path = `$.nodes[${index}]`;
    check(isRecord(node), 'INVALID_NODE', path, 'Invalid Activity semantic node.');
    claim(elementIds, node.id, 'element', `${path}.id`, retiredElements);
    switch (node.kind) {
      case 'action': {
        fields(node, ['id', 'kind', 'occurrence', 'pins'], path);
        const usage = node.occurrence;
        check(isRecord(usage) && hasText(usage.interactionId) && interactionIds.has(usage.interactionId),
          'UNKNOWN_INTERACTION', `${path}.occurrence.interactionId`, `Node "${node.id}" has an unknown interaction definition.`);
        fields(usage, ['usageId', 'interactionId', 'local'], `${path}.occurrence`);
        claim(usageIds, usage.usageId, 'usage', `${path}.occurrence.usageId`, retiredUsages);
        check(usage.local === undefined || (isRecord(usage.local) &&
          (usage.local.label === undefined || typeof usage.local.label === 'string')),
        'INVALID_USAGE', `${path}.occurrence.local`, 'Invalid usage-local properties.');
        if (usage.local) {
          fields(usage.local, ['label', 'arguments', 'returnValue'], path + '.occurrence.local');
          const { arguments: args, returnValue } = usage.local;
          check((args === undefined || (Array.isArray(args) && args.every(hasText))) &&
            (returnValue === undefined || hasText(returnValue)), 'INVALID_USAGE', path, 'Invalid action arguments or result.');
        }
        break;
      }
      case 'call': {
        fields(node, ['id', 'kind', 'processReference', 'pins'], path);
        check(isRecord(node.processReference) && hasText(node.processReference.processId) &&
          typeof node.processReference.label === 'string', 'INVALID_PROCESS_REFERENCE', `${path}.processReference`,
        `Node "${node.id}" needs a process reference.`);
        fields(node.processReference, ['processId', 'label'], `${path}.processReference`);
        const target = node.processReference.processId;
        check(!options.processIds || options.processIds.has(target), 'UNKNOWN_PROCESS',
          `${path}.processReference.processId`, `Call "${node.id}" refers to unknown process "${target}".`);
        break;
      }
      case 'initial': case 'connector': case 'flowFinal': case 'activityFinal':
        check(node.pins === undefined, 'INVALID_PIN_OWNER', `${path}.pins`, `Node "${node.id}" does not own action pins.`);
        fields(node, ['id', 'kind'], path);
        break;
      default: throw new ActivitySemanticError('INVALID_NODE', `${path}.kind`, `Unsupported Activity semantic node kind "${node.kind}".`);
    }
    nodeKinds.set(node.id, node.kind);
    if (node.pins === undefined) continue;
    check(Array.isArray(node.pins), 'INVALID_COLLECTION', `${path}.pins`, `Invalid pins on node "${node.id}".`);
    for (const [pinIndex, pin] of node.pins.entries()) {
      const pinPath = `${path}.pins[${pinIndex}]`;
      pinFields(pin, pinPath);
      claim(elementIds, pin.id, 'element', `${pinPath}.id`, retiredElements);
      pins.set(pin.id, { owner: node.id, direction: pin.direction });
    }
  }

  for (const [index, edge] of value.edges.entries()) {
    const path = `$.edges[${index}]`;
    check(isRecord(edge), 'INVALID_EDGE', path, 'Invalid Activity semantic edge.');
    claim(elementIds, edge.id, 'element', `${path}.id`, retiredElements);
    check(edge.kind === 'control' || edge.kind === 'object', 'INVALID_EDGE', `${path}.kind`, `Unsupported edge kind on "${edge.id}".`);
    fields(edge, ['id', 'kind', 'source', 'target', 'conditionId', 'name', 'constraint', 'weight', 'probability',
      ...(edge.kind === 'object' ? ['rateKind', 'rate', 'units', 'selectionBehavior', 'transformationBehavior'] : [])], path);
    if (edge.kind === 'object') validateSelectionBehavior(edge.selectionBehavior,true);
    check(validFlow(edge), 'INVALID_EDGE', path, 'Invalid flow rate.');
    check(edge.probability === undefined || isProbability(edge.probability), 'INVALID_EDGE', path, 'Invalid edge probability.');
    check(edge.weight === undefined || hasText(edge.weight), 'INVALID_EDGE', path, 'Invalid edge weight expression.');
    check(validTransformation(edge.transformationBehavior), 'INVALID_EDGE', path, 'Enter a transformation reference and both types.');
    check((edge.name === undefined || hasText(edge.name)) && (edge.constraint === undefined || hasText(edge.constraint)),
      'INVALID_EDGE', path, 'Invalid edge name or constraint.');
    check(edge.kind === 'control'
      ? edge.conditionId === undefined || (hasText(edge.conditionId) && usableConditions.has(edge.conditionId))
      : edge.conditionId === undefined, 'INVALID_CONDITION_REFERENCE', `${path}.conditionId`,
    `Invalid condition reference on edge "${edge.id}".`);
    for (const [side, direction] of [['source', 'out'], ['target', 'in']] as const) {
      const endpoint = edge[side];
      const endpointPath = `${path}.${side}`;
      check(isRecord(endpoint) && hasText(endpoint.nodeId) && nodeKinds.has(endpoint.nodeId),
        'UNKNOWN_ENDPOINT', `${endpointPath}.nodeId`, `Unknown ${side} endpoint node on edge "${edge.id}".`);
      fields(endpoint, ['nodeId', 'pinId'], endpointPath);
      const kind = nodeKinds.get(endpoint.nodeId);
      check(side !== 'source' || (kind !== 'flowFinal' && kind !== 'activityFinal'), 'FINAL_OUTGOING',
        endpointPath, `Final node "${endpoint.nodeId}" cannot have outgoing flow "${edge.id}".`);
      check(side !== 'target' || kind !== 'initial', 'INITIAL_INCOMING',
        endpointPath, `Initial node "${endpoint.nodeId}" cannot have incoming flow "${edge.id}".`);
      if (edge.kind === 'control') {
        check(endpoint.pinId === undefined, 'CONTROL_PIN_ENDPOINT', `${endpointPath}.pinId`,
          `Control edge "${edge.id}" needs node endpoints.`);
      } else {
        const pin = hasText(endpoint.pinId) ? pins.get(endpoint.pinId) : undefined;
        check(pin && pin.owner === endpoint.nodeId && pin.direction === direction,
          'INVALID_PIN_ENDPOINT', `${endpointPath}.pinId`, `Invalid ${direction} pin endpoint on object edge "${edge.id}".`);
      }
    }
  }
  if (value.interruptibleRegions !== undefined || value.interruptBindings !== undefined) {
    validateInterrupts(value.interruptibleRegions, value.interruptBindings, value.nodes, value.edges,
      elementIds, retiredElements);
  }
}

function validateInterrupts(
  regions: unknown = [], bindings: unknown = [],
  nodes: ActivitySemanticNode[], edges: ActivitySemanticEdge[],
  elementIds: Set<string>, retired?: ReadonlySet<string>,
) {
  check(Array.isArray(regions), 'INVALID_COLLECTION', '$.interruptibleRegions', 'Expected interruptible regions.');
  check(Array.isArray(bindings), 'INVALID_COLLECTION', '$.interruptBindings', 'Expected interrupt bindings.');
  const nodeIds = new Set(nodes.map(node => node.id));
  const usages = new Map(nodes.filter((node): node is ActivityAction => node.kind === 'action')
    .map(node => [node.occurrence.usageId, node.id]));
  const membersByRegion = new Map<string, Set<string>>();
  for (const [index, region] of regions.entries()) {
    const path = `$.interruptibleRegions[${index}]`;
    check(isRecord(region), 'INVALID_REGION', path, 'Invalid interruptible region.');
    fields(region, ['id', 'memberNodeIds'], path);
    claim(elementIds, region.id, 'region', `${path}.id`, retired);
    check(Array.isArray(region.memberNodeIds) && region.memberNodeIds.length > 0,
      'INVALID_REGION', `${path}.memberNodeIds`, 'A protected region needs members.');
    const members = new Set<string>();
    for (const [i, id] of region.memberNodeIds.entries()) {
      const memberPath = `${path}.memberNodeIds[${i}]`;
      claim(members, id, 'region member', memberPath);
      check(nodeIds.has(id), 'UNKNOWN_MEMBER', memberPath, 'Unknown protected node.');
    }
    membersByRegion.set(region.id, members);
  }

  const byEdge = new Map(edges.map(edge => [edge.id, edge]));
  const assigned = new Set<string>();
  for (const [index, binding] of bindings.entries()) {
    const path = `$.interruptBindings[${index}]`;
    check(isRecord(binding), 'INVALID_INTERRUPT', path, 'Invalid interrupt binding.');
    fields(binding, ['id', 'regionId', 'triggerUsageId', 'observedUsageId', 'exitEdgeId', 'handlerNodeId'], path);
    claim(elementIds, binding.id, 'interrupt binding', `${path}.id`, retired);
    const members = hasText(binding.regionId) && membersByRegion.get(binding.regionId);
    check(members, 'UNKNOWN_REGION', `${path}.regionId`, 'Unknown protected region.');
    const trigger = hasText(binding.triggerUsageId) && usages.get(binding.triggerUsageId);
    check(trigger && members.has(trigger), 'INVALID_TRIGGER', `${path}.triggerUsageId`,
      'Expected a trigger usage in the protected region.');
    check(binding.observedUsageId === undefined || (hasText(binding.observedUsageId) && usages.has(binding.observedUsageId)),
      'UNKNOWN_OBSERVATION', `${path}.observedUsageId`, 'Unknown observed usage.');
    const edge = hasText(binding.exitEdgeId) && byEdge.get(binding.exitEdgeId);
    check(edge && edge.kind === 'control' && members.has(edge.source.nodeId) && !members.has(edge.target.nodeId),
      'INVALID_EXIT', `${path}.exitEdgeId`, 'Expected an existing control flow leaving the protected region.');
    check(binding.handlerNodeId === edge.target.nodeId, 'INVALID_HANDLER', `${path}.handlerNodeId`,
      'The handler must be the target of the interrupting exit.');
    claim(assigned, edge.id, 'interrupting exit', `${path}.exitEdgeId`);
  }
}

function withoutPresentation(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutPresentation);
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !presentationFields.has(key))
    .map(([key, item]) => [key, withoutPresentation(item)]));
}

export function readActivitySemantics(json: string, options?: ActivityValidationOptions): ActivitySemanticDocument {
  const value: unknown = JSON.parse(json);
  const semantic = withoutPresentation(value);
  validateActivitySemantics(semantic, options);
  return semantic;
}

export function writeActivitySemantics(document: ActivitySemanticDocument, options?: ActivityValidationOptions): string {
  validateActivitySemantics(document, options);
  return JSON.stringify(withoutPresentation(document), null, 2);
}

/** Compare JSON objects by key while retaining the order of every array. */
export function contextIdentity(context: unknown) {
  return JSON.stringify(context, (_key, value: unknown) => isRecord(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
    : value);
}
