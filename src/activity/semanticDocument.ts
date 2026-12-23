import type { InteractionDefinition } from '../shared/interaction/types';

export const ACTIVITY_SEMANTIC_FORMAT = 'ghip-activity-semantic';

export type ActivityInteractionDefinition = Pick<InteractionDefinition, 'id' | 'name'>;

export interface ActivityPin {
  id: string;
  name: string;
  direction: 'in' | 'out';
  type?: string;
}

export interface ActivityOccurrence {
  usageId: string;
  interactionId: string;
  local?: { label?: string };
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
  | { id: string; kind: 'initial' | 'connector' | 'flowFinal' };

type NodeEndpoint = { nodeId: string };
type PinEndpoint = NodeEndpoint & { pinId: string };

export type ActivitySemanticEdge =
  | { id: string; kind: 'control'; source: NodeEndpoint; target: NodeEndpoint; conditionId?: string }
  | { id: string; kind: 'object'; source: PinEndpoint; target: PinEndpoint };

/** AD-local snapshot of an expression. The condition ID is independent of its text. */
export interface ActivityCondition {
  id: string;
  expression: string;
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
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function claim(ids: Set<string>, id: unknown, kind: string): asserts id is string {
  check(hasText(id), `Missing ${kind} ID.`);
  check(!ids.has(id), `Duplicate ${kind} ID "${id}".`);
  ids.add(id);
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
  check(hasText(expression), 'A condition expression is required.');
  check(document.conditions.some(({ id }) => id === conditionId), `Unknown condition "${conditionId}".`);
  return {
    ...document,
    conditions: document.conditions.map(condition => condition.id === conditionId
      ? { ...condition, expression } : condition),
  };
}

export function validateActivitySemantics(value: unknown): asserts value is ActivitySemanticDocument {
  check(isRecord(value) && value.format === ACTIVITY_SEMANTIC_FORMAT && value.version === 1,
    'Unsupported Activity semantic document format or version.');
  check(hasText(value.processId), 'Missing process ID.');
  check(Array.isArray(value.interactions) && Array.isArray(value.conditions) &&
    Array.isArray(value.nodes) && Array.isArray(value.edges), 'Missing Activity semantic collections.');

  const interactionIds = new Set<string>();
  for (const interaction of value.interactions) {
    check(isRecord(interaction) && (interaction.name === undefined || typeof interaction.name === 'string'),
      'Invalid interaction definition.');
    claim(interactionIds, interaction.id, 'interaction');
  }
  const conditionIds = new Set<string>();
  for (const condition of value.conditions) {
    check(isRecord(condition) && hasText(condition.expression), 'Invalid condition expression.');
    claim(conditionIds, condition.id, 'condition');
  }

  const elementIds = new Set<string>();
  const usageIds = new Set<string>();
  const nodeIds = new Set<string>();
  const pins = new Map<string, { owner: string; direction: ActivityPin['direction'] }>();
  for (const node of value.nodes) {
    check(isRecord(node), 'Invalid Activity semantic node.');
    claim(elementIds, node.id, 'element');
    nodeIds.add(node.id);
    switch (node.kind) {
      case 'action': {
        const usage = node.occurrence;
        check(isRecord(usage) && hasText(usage.interactionId) && interactionIds.has(usage.interactionId),
          `Node "${node.id}" has an unknown interaction definition.`);
        claim(usageIds, usage.usageId, 'usage');
        check(usage.local === undefined || (isRecord(usage.local) &&
          (usage.local.label === undefined || typeof usage.local.label === 'string')), 'Invalid usage-local properties.');
        break;
      }
      case 'call':
        check(isRecord(node.processReference) && hasText(node.processReference.processId) &&
          typeof node.processReference.label === 'string', `Node "${node.id}" needs a process reference.`);
        break;
      case 'initial': case 'connector': case 'flowFinal':
        check(node.pins === undefined, `Node "${node.id}" does not own action pins.`);
        break;
      default: throw new Error(`Unsupported Activity semantic node kind "${node.kind}".`);
    }
    if (node.pins === undefined) continue;
    check(Array.isArray(node.pins), `Invalid pins on node "${node.id}".`);
    for (const pin of node.pins) {
      check(isRecord(pin) && hasText(pin.name) && (pin.direction === 'in' || pin.direction === 'out') &&
        (pin.type === undefined || typeof pin.type === 'string'), `Invalid pin on node "${node.id}".`);
      claim(elementIds, pin.id, 'element');
      pins.set(pin.id, { owner: node.id, direction: pin.direction });
    }
  }

  for (const edge of value.edges) {
    check(isRecord(edge), 'Invalid Activity semantic edge.');
    claim(elementIds, edge.id, 'element');
    check(edge.kind === 'control' || edge.kind === 'object', `Unsupported edge kind on "${edge.id}".`);
    check(edge.kind === 'control'
      ? edge.conditionId === undefined || (hasText(edge.conditionId) && conditionIds.has(edge.conditionId))
      : edge.conditionId === undefined, `Invalid condition reference on edge "${edge.id}".`);
    for (const [endpoint, direction] of [[edge.source, 'out'], [edge.target, 'in']] as const) {
      check(isRecord(endpoint) && hasText(endpoint.nodeId) && nodeIds.has(endpoint.nodeId),
        `Unknown endpoint node on edge "${edge.id}".`);
      if (edge.kind === 'control') {
        check(endpoint.pinId === undefined, `Control edge "${edge.id}" needs node endpoints.`);
      } else {
        const pin = hasText(endpoint.pinId) ? pins.get(endpoint.pinId) : undefined;
        check(pin && pin.owner === endpoint.nodeId && pin.direction === direction,
          `Invalid ${direction} pin endpoint on object edge "${edge.id}".`);
      }
    }
  }
}

export function readActivitySemantics(json: string): ActivitySemanticDocument {
  const value: unknown = JSON.parse(json);
  validateActivitySemantics(value);
  return value;
}

export function writeActivitySemantics(document: ActivitySemanticDocument): string {
  validateActivitySemantics(document);
  return JSON.stringify(document, null, 2);
}
