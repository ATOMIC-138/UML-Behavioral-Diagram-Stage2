import type { SelectionBehavior } from './semanticSelection';
import { updateLocal, type ActionValues } from './semanticActionParameters';
import { flowProperties, type RateProperties } from './semanticFlowRates';
import type { TransformationBehavior } from './semanticTransformation';
import {
  ACTIVITY_SEMANTIC_FORMAT, ActivitySemanticError, validateActivitySemantics,
  type ActivityInterruptBinding, type ActivityInterruptibleRegion, type ActivityCondition, type ActivityInteractionDefinition, type ActivityPin, type ActivityProcessReference,
  type ActivitySemanticDocument, type ActivitySemanticEdge, type ActivitySemanticNode, type ActivityValidationOptions,
} from './semanticDocument';

type EditableEndpoint = { nodeId: string; pinId?: string };

/** Commands carry model IDs so a batch can refer to elements created earlier in the batch. */
export type ActivityEdit =
  | { type: 'create-interruptible-region'; region: ActivityInterruptibleRegion }
  | { type: 'unbind-interrupt'; bindingId:string }
  | { type: 'bind-interrupt'; binding: ActivityInterruptBinding }
  | { type: 'rebind-interrupt'; bindingId: string; exitEdgeId: string; triggerUsageId?: string }
  | { type: 'create-interaction'; interaction: ActivityInteractionDefinition }
  | { type: 'set-action-input'; usageId: string; definition: ActivityInteractionDefinition; values: ActionValues }
  | { type: 'rename-interaction'; interactionId: string; name: string }
  | { type: 'create-node'; node: ActivitySemanticNode }
  | { type: 'set-occurrence-label'; usageId: string; label?: string }
  | { type: 'delete-node'; nodeId: string }
  | { type: 'replace-pins'; nodeId: string; pins: ActivityPin[] }
  | { type: 'object-selection'; edgeId:string; binding?:SelectionBehavior }
  | { type: 'object-rate'; edgeId: string; properties: RateProperties }
  | { type: 'object-transformation'; edgeId: string; binding?: TransformationBehavior }
  | { type: 'edge-text'; edgeId: string; field: 'name' | 'constraint' | 'weight'; value: string }
  | { type: 'edge-probability'; edgeId: string; value?: number }
  | { type: 'delete-occurrence'; usageId: string }
  | { type: 'create-condition'; condition: ActivityCondition }
  | { type: 'update-condition'; conditionId: string; expression: string }
  | { type: 'set-edge-guard'; edgeId: string; conditionId?: string }
  | { type: 'create-pin'; nodeId: string; pin: ActivityPin }
  | { type: 'rename-pin'; pinId: string; name: string }
  | { type: 'set-pin-type'; pinId: string; pinType?: string }
  | { type: 'delete-pin'; pinId: string }
  | { type: 'create-edge'; edge: ActivitySemanticEdge }
  | { type: 'reconnect-edge'; edgeId: string; source: EditableEndpoint; target: EditableEndpoint }
  | { type: 'delete-edge'; edgeId: string }
  | { type: 'rebind-process'; nodeId: string; processReference: ActivityProcessReference };

export type ActivityTransactionResult =
  | { ok: true; document: ActivitySemanticDocument }
  | { ok: false; document: ActivitySemanticDocument; error: ActivitySemanticError; operationIndex?: number };

export function createActivitySemanticDocument(processId: string = crypto.randomUUID()): ActivitySemanticDocument {
  const document: ActivitySemanticDocument = {
    format: ACTIVITY_SEMANTIC_FORMAT, version: 1, processId, interactions: [], conditions: [], nodes: [], edges: [],
  };
  validateActivitySemantics(document, { mode: 'draft' });
  return document;
}

function position<T extends { id: string }>(items: readonly T[], id: string, collection: string): number {
  const index = items.findIndex(item => item.id === id);
  if (index < 0) throw new ActivitySemanticError('UNKNOWN_ID', collection, `No record with ID "${id}" in ${collection}.`);
  return index;
}

function reserve(id: string, active: Set<string>, path: string, retired?: ReadonlySet<string>) {
  if (retired?.has(id)) throw new ActivitySemanticError('RETIRED_ID', path, `Retired ID "${id}" cannot be reused.`);
  if (active.has(id)) throw new ActivitySemanticError('DUPLICATE_ID', path, `Duplicate ID "${id}".`);
  active.add(id);
}

/**
 * Apply an ordered batch to a private working copy. Structural checks on the
 * final graph allow commands in the batch to establish references together.
 * Callers can retain the previous and next documents for undo and redo.
 */
export function applyActivityTransaction(
  document: ActivitySemanticDocument,
  edits: readonly ActivityEdit[],
  options: ActivityValidationOptions = {},
): ActivityTransactionResult {
  let operationIndex: number | undefined;
  try {
    // Allow a draft to be completed or rebound to a newer process catalog.
    validateActivitySemantics(document, { mode: 'draft' });
    const interactions = [...document.interactions];
    const conditions = [...document.conditions];
    const nodes = [...document.nodes];
    const edges = [...document.edges];
    const regions = [...(document.interruptibleRegions ?? [])];
    const bindings = [...(document.interruptBindings ?? [])];
    const retiredElements = new Set(document.retiredIds?.elements);
    const retiredUsages = new Set(document.retiredIds?.usages);
    const elementIds = new Set(edges.map(edge => edge.id));
    const usageIds = new Set<string>();
    const interactionIds = new Set(interactions.map(interaction => interaction.id));
    const conditionIds = new Set(conditions.map(condition => condition.id));

    function reserveNode(node: ActivitySemanticNode) {
      reserve(node.id, elementIds, '$.nodes', retiredElements);
      if (node.kind === 'action') reserve(node.occurrence.usageId, usageIds, '$.nodes.occurrence', retiredUsages);
      if ('pins' in node) {
        for (const pin of node.pins ?? []) reserve(pin.id, elementIds, '$.nodes.pins', retiredElements);
      }
    }
    for (const node of nodes) reserveNode(node);
    for (const region of regions) reserve(region.id, elementIds, '$.interruptibleRegions', retiredElements);
    for (const binding of bindings) reserve(binding.id, elementIds, '$.interruptBindings', retiredElements);

    function occurrence(usageId: string) {
      const index = nodes.findIndex(node => node.kind === 'action' && node.occurrence.usageId === usageId);
      const node = nodes[index];
      if (node?.kind !== 'action') throw new ActivitySemanticError('UNKNOWN_USAGE', '$.nodes.occurrence',
        `Unknown usage "${usageId}".`);
      return { index, node };
    }

    function pinLocation(pinId: string) {
      for (const [nodeIndex, node] of nodes.entries()) {
        if (node.kind !== 'action' && node.kind !== 'call') continue;
        const pins = node.pins ?? [];
        const pinIndex = pins.findIndex(pin => pin.id === pinId);
        if (pinIndex >= 0) return { nodeIndex, node, pins, pinIndex };
      }
      throw new ActivitySemanticError('UNKNOWN_PIN', '$.nodes.pins', `Unknown pin "${pinId}".`);
    }

    function apply(edit: ActivityEdit) {
      switch (edit.type) {
        case 'create-interruptible-region':
          reserve(edit.region.id, elementIds, '$.interruptibleRegions', retiredElements);
          regions.push(structuredClone(edit.region));
          return;
        case 'bind-interrupt':
          reserve(edit.binding.id, elementIds, '$.interruptBindings', retiredElements);
          bindings.push({ ...edit.binding });
          return;
        case 'unbind-interrupt': {
          const index = bindings.findIndex(binding => binding.id === edit.bindingId);
          if (index < 0) throw new ActivitySemanticError('UNKNOWN_BINDING', '$.interruptBindings', 'Unknown interrupt binding.');
          bindings.splice(index, 1);
          retiredElements.add(edit.bindingId);
          return;
        }
        case 'rebind-interrupt': {
          const index = bindings.findIndex(binding => binding.id === edit.bindingId);
          if (index < 0) throw new ActivitySemanticError('UNKNOWN_BINDING', '$.interruptBindings', 'Unknown interrupt binding.');
          const exit = edges.find(edge => edge.id === edit.exitEdgeId);
          if (!exit) throw new ActivitySemanticError('INVALID_EXIT', '$.edges', 'Unknown interrupting exit.');
          bindings[index] = { ...bindings[index], exitEdgeId: exit.id, handlerNodeId: exit.target.nodeId,
            triggerUsageId: edit.triggerUsageId ?? bindings[index].triggerUsageId };
          return;
        }
        case 'create-interaction':
          reserve(edit.interaction.id, interactionIds, '$.interactions');
          interactions.push({ ...edit.interaction });
          return;
        case 'set-action-input': {
          const { index, node } = occurrence(edit.usageId);
          const { interactionId } = node.occurrence;
          if (edit.definition.id !== interactionId) throw new ActivitySemanticError('UNKNOWN_INTERACTION', '$.interactions', 'Interaction ID mismatch.');
          interactions[position(interactions, interactionId, '$.interactions')] = structuredClone(edit.definition);
          const values = structuredClone(edit.values);
          nodes[index] = { ...node, occurrence: updateLocal(node.occurrence,
            { arguments: values.arguments, returnValue: values.returnValue }) };
          return;
        }
        case 'rename-interaction': {
          const index = position(interactions, edit.interactionId, '$.interactions');
          interactions[index] = { ...interactions[index], name: edit.name };
          return;
        }
        case 'create-node':
          reserveNode(edit.node);
          nodes.push(structuredClone(edit.node));
          return;
        case 'set-occurrence-label': {
          const { index, node } = occurrence(edit.usageId);
          const updated = updateLocal(node.occurrence, { label: edit.label });
          nodes[index] = { ...node, occurrence: updated };
          return;
        }
        case 'delete-node':
        case 'delete-occurrence': {
          const index = edit.type === 'delete-node' ? position(nodes, edit.nodeId, '$.nodes') : occurrence(edit.usageId).index;
          const node = nodes[index];
          const attached = edges.find(edge => edge.source.nodeId === node.id || edge.target.nodeId === node.id);
          if (attached) throw new ActivitySemanticError('ELEMENT_IN_USE', '$.nodes',
            `Node "${node.id}" is still connected to edge "${attached.id}".`);
          retiredElements.add(node.id);
          if ('pins' in node) for (const pin of node.pins ?? []) retiredElements.add(pin.id);
          if (node.kind === 'action') retiredUsages.add(node.occurrence.usageId);
          nodes.splice(index, 1);
          return;
        }
        case 'create-condition':
          reserve(edit.condition.id, conditionIds, '$.conditions');
          conditions.push({ ...edit.condition });
          return;
        case 'update-condition': {
          const index = position(conditions, edit.conditionId, '$.conditions');
          conditions[index] = { ...conditions[index], expression: edit.expression };
          return;
        }
        case 'set-edge-guard': {
          const index = position(edges, edit.edgeId, '$.edges');
          const edge = edges[index];
          if (edge.kind !== 'control') throw new ActivitySemanticError('INVALID_CONDITION_REFERENCE', '$.edges',
            `Object edge "${edge.id}" cannot bind a control guard.`);
          const updated = { ...edge };
          if (edit.conditionId === undefined) delete updated.conditionId;
          else updated.conditionId = edit.conditionId;
          edges[index] = updated;
          return;
        }
        case 'object-selection': {
          const index = position(edges, edit.edgeId, '$.edges');
          const edge = edges[index];
          if (edge.kind !== 'object') throw Error('Expected object flow');
          const next = {...edge};
          if (edit.binding) next.selectionBehavior = {...edit.binding};
          else delete next.selectionBehavior;
          edges[index] = next;
          return;
        }
        case 'object-rate': {
          const index = position(edges, edit.edgeId, '$.edges');
          const edge = edges[index];
          if (edge.kind !== 'object') throw Error('Expected object flow');
          const { rateKind, rate, units, ...rest } = edge;
          edges[index] = { ...rest, ...flowProperties({ ...edit.properties }) };
          return;
        }
        case 'edge-probability': {
          const index = position(edges, edit.edgeId, '$.edges');
          const edge = { ...edges[index] };
          if (edit.value === undefined) delete edge.probability;
          else edge.probability = edit.value;
          edges[index] = edge;
          return;
        }
        case 'object-transformation': {
          const index = position(edges, edit.edgeId, '$.edges');
          const edge = { ...edges[index] };
          if (edge.kind !== 'object') throw new ActivitySemanticError('INVALID_EDGE', '$.edges', 'Expected object flow');
          if (edit.binding === undefined) delete edge.transformationBehavior;
          else edge.transformationBehavior = structuredClone(edit.binding);
          edges[index] = edge;
          return;
        }
        case 'edge-text': {
          const index = position(edges, edit.edgeId, '$.edges');
          const edge = { ...edges[index] };
          if (edit.value) edge[edit.field] = edit.value;
          else delete edge[edit.field];
          edges[index] = edge;
          return;
        }
        case 'replace-pins': {
          const index = position(nodes, edit.nodeId, '$.nodes');
          const node = nodes[index];
          if (node.kind !== 'action' && node.kind !== 'call') throw new ActivitySemanticError('INVALID_PIN_OWNER', '$.nodes', 'Invalid pin owner.');
          const retained = new Set(edit.pins.map(pin => pin.id));
          for (const pin of node.pins ?? []) {
            if (!retained.has(pin.id)) apply({ type: 'delete-pin', pinId: pin.id });
          }
          for (const pin of edit.pins) {
            if (!node.pins?.some(old => old.id === pin.id)) reserve(pin.id, elementIds, '$.nodes.pins', retiredElements);
          }
          nodes[index] = { ...node, pins: structuredClone(edit.pins) };
          return;
        }
        case 'create-pin': {
          const index = position(nodes, edit.nodeId, '$.nodes');
          const node = nodes[index];
          if (node.kind !== 'action' && node.kind !== 'call') throw new ActivitySemanticError('INVALID_PIN_OWNER', '$.nodes',
            `Node "${node.id}" does not own action pins.`);
          reserve(edit.pin.id, elementIds, '$.nodes.pins', retiredElements);
          nodes[index] = { ...node, pins: [...(node.pins ?? []), { ...edit.pin }] };
          return;
        }
        case 'rename-pin':
        case 'set-pin-type': {
          const { nodeIndex, node, pins, pinIndex } = pinLocation(edit.pinId);
          const pin = { ...pins[pinIndex] };
          if (edit.type === 'rename-pin') pin.name = edit.name;
          else if (edit.pinType === undefined) delete pin.type;
          else pin.type = edit.pinType;
          nodes[nodeIndex] = { ...node, pins: pins.map((item, index) => index === pinIndex ? pin : item) };
          return;
        }
        case 'delete-pin': {
          const { nodeIndex, node, pins } = pinLocation(edit.pinId);
          const attached = edges.find(edge => edge.kind === 'object' &&
            (edge.source.pinId === edit.pinId || edge.target.pinId === edit.pinId));
          if (attached) throw new ActivitySemanticError('ELEMENT_IN_USE', '$.nodes.pins',
            `Pin "${edit.pinId}" is still connected to edge "${attached.id}".`);
          retiredElements.add(edit.pinId);
          nodes[nodeIndex] = { ...node, pins: pins.filter(pin => pin.id !== edit.pinId) };
          return;
        }
        case 'create-edge':
          reserve(edit.edge.id, elementIds, '$.edges', retiredElements);
          edges.push(structuredClone(edit.edge));
          return;
        case 'reconnect-edge': {
          const index = position(edges, edit.edgeId, '$.edges');
          const edge = edges[index];
          const { source, target } = edit;
          if (edge.kind === 'object') {
            if (!source.pinId || !target.pinId) throw new ActivitySemanticError('INVALID_PIN_ENDPOINT', '$.edges',
              `Object edge "${edge.id}" needs two pin endpoints.`);
            edges[index] = { ...edge, source: { ...source, pinId: source.pinId }, target: { ...target, pinId: target.pinId } };
          } else {
            edges[index] = { ...edge, source: { ...source }, target: { ...target } };
          }
          return;
        }
        case 'delete-edge': {
          const index = position(edges, edit.edgeId, '$.edges');
          edges.splice(index, 1);
          retiredElements.add(edit.edgeId);
          return;
        }
        case 'rebind-process': {
          const index = position(nodes, edit.nodeId, '$.nodes');
          const node = nodes[index];
          if (node.kind !== 'call') throw new ActivitySemanticError('INVALID_PROCESS_REFERENCE', '$.nodes',
            `Node "${node.id}" is not a process call.`);
          nodes[index] = { ...node, processReference: { ...edit.processReference } };
          return;
        }
        default:
          throw new ActivitySemanticError('UNKNOWN_EDIT', '$.edits', 'Unknown Activity edit command.');
      }
    }

    for (const [index, edit] of edits.entries()) {
      operationIndex = index;
      apply(edit);
    }
    operationIndex = undefined;
    const updated: ActivitySemanticDocument = {
      ...document, interactions, conditions, nodes, edges,
      ...(regions.length && { interruptibleRegions: regions }),
      ...(document.interruptBindings || bindings.length ? { interruptBindings: bindings } : {}),
      ...(retiredElements.size || retiredUsages.size
        ? { retiredIds: { elements: [...retiredElements], usages: [...retiredUsages] } } : {}),
    };
    validateActivitySemantics(updated, { ...options, mode: options.mode ?? 'draft' });
    return { ok: true, document: updated };
  } catch (error) {
    if (!(error instanceof ActivitySemanticError)) throw error;
    return { ok: false, document, error, ...(operationIndex !== undefined && { operationIndex }) };
  }
}
