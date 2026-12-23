import type { ProcessCheck } from '../conversion/processCompatibility';
import type { ProcessNode } from '../conversion/processLanguage';
import {
  ACTIVITY_SEMANTIC_FORMAT, validateActivitySemantics,
  type ActivityAction, type ActivityInteractionDefinition, type ActivityOccurrence,
  type ActivityProcessReference, type ActivitySemanticDocument, type ActivitySemanticNode,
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
  | { type: 'sequence'; branches: BuilderExpression[]; guards: [] };

interface BuilderOutput {
  nodes: readonly { id: string; kind: string; interaction?: string; ref?: string }[];
  edges: readonly { kind: string; source: string; target: string }[];
}

type BuildActivity = (
  expression: BuilderExpression,
  context: { interactions: Record<string, { label: string }> },
) => BuilderOutput;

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
    throw new Error('A compatible Activity ProcessCheck is required.');
  }

  const interactions = new Map<string, ActivityInteractionDefinition>();
  for (const { id, name } of options.interactions ?? []) {
    if (interactions.has(id)) throw new Error(`Duplicate interaction ID "${id}".`);
    interactions.set(id, { id, name });
  }
  const bindings = new Map<number, ProvisionalActivityUsage>();
  for (const binding of options.provisionalUsages ?? []) {
    if (!Number.isInteger(binding.sourceOffset) || binding.sourceOffset < 0 || bindings.has(binding.sourceOffset)) {
      throw new Error(`Invalid or duplicate usage binding at offset ${binding.sourceOffset}.`);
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
          throw new Error(`Missing or mismatched usage binding for "${symbol}" at offset ${offset}.`);
        }
        bindings.delete(offset);
        const settings = binding ?? { usageId: crypto.randomUUID(), interactionId: symbol };
        let definition = interactions.get(settings.interactionId);
        if (!definition) {
          if (binding) throw new Error(`Unknown interaction "${settings.interactionId}" for usage "${settings.usageId}".`);
          definition = legacyDefinitions.get(symbol) ?? { id: crypto.randomUUID(), name: symbol };
          legacyDefinitions.set(symbol, definition);
        }
        const key = `usage:${settings.usageId}`;
        if (plannedNodes.has(key)) throw new Error(`Duplicate usage ID "${settings.usageId}".`);
        const occurrence = {
          usageId: settings.usageId, interactionId: definition.id,
          ...(binding?.local && { local: { ...binding.local } }),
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
        if (!target) throw new Error(`Process reference "${symbol}" needs an explicit process ID.`);
        const id = crypto.randomUUID();
        const key = `call:${id}`;
        plannedNodes.set(key, { id, kind: 'call', processReference: { ...target } });
        labels.set(key, { label: target.label });
        return { type: 'ref', name: key };
      }
    }
    throw new Error(`Phase 1A cannot project accepted Activity construct "${node.kind}" at offset ${node.span.start.offset}.`);
  }

  const expression = lower(accepted.ast);
  if (bindings.size) throw new Error(`Unused Activity usage binding at offset ${bindings.keys().next().value}.`);
  const built = buildActivity(expression, { interactions: Object.fromEntries(labels) });
  const nodes = new Map<string, ActivitySemanticNode>();
  for (const { id, kind, interaction, ref } of built.nodes) {
    if (kind === 'initial' || kind === 'connector' || kind === 'flowFinal') {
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
  };
  validateActivitySemantics(document);
  return document;
}

/** Minimal structural type for the existing classic UMLBridge.fromPadModel API. */
interface BridgeInput {
  version: 1;
  nodes: {
    id: string; kind: ActivitySemanticNode['kind']; label: string;
    interaction?: string;
    pins?: { id: string; name: string; dir: 'in' | 'out'; type?: string }[];
    continuation?: boolean;
  }[];
  edges: {
    id: string; kind: 'control' | 'object'; source: string; target: string;
    sourcePin?: string; targetPin?: string; guard?: string;
  }[];
}

interface BridgeOutput {
  nodes: { id: string; usageId?: string; ref?: string }[];
  edges: { id: string; conditionId?: string }[];
}

/** Prepare an unpositioned editor input. The normal Activity layout pipeline places it. */
export function projectActivitySemantics<Drawing extends BridgeOutput>(
  document: ActivitySemanticDocument,
  fromPadModel: (model: BridgeInput) => Drawing,
): Drawing {
  validateActivitySemantics(document);
  const definitions = new Map(document.interactions.map(definition => [definition.id, definition]));
  const conditions = new Map(document.conditions.map(({ id, expression }) => [id, expression]));
  const model: BridgeInput = {
    version: 1,
    nodes: document.nodes.map(node => {
      const { id, kind } = node;
      if (kind === 'connector') return { id, kind, label: 'C', continuation: true };
      if (kind !== 'action' && kind !== 'call') return { id, kind, label: '' };
      const pins = node.pins?.map(({ id, name, direction, type }) => ({ id, name, dir: direction, type }));
      if (kind === 'call') return { id, kind, label: node.processReference.label, pins };
      const interaction = node.occurrence.interactionId;
      const definition = definitions.get(interaction)!;
      const label = node.occurrence.local?.label ?? definition.name ?? interaction;
      return { id, kind, label, interaction, pins };
    }),
    edges: document.edges.map(edge => {
      const { id, kind, source, target } = edge;
      const flow = { id, kind, source: source.nodeId, target: target.nodeId };
      return kind === 'object'
        ? { ...flow, sourcePin: source.pinId, targetPin: target.pinId }
        : { ...flow, ...(edge.conditionId && { guard: `[${conditions.get(edge.conditionId)}]` }) };
    }),
  };
  const drawing = fromPadModel(model);
  const nodesById = new Map(document.nodes.map(node => [node.id, node]));
  const edgesById = new Map(document.edges.map(edge => [edge.id, edge]));
  for (const node of drawing.nodes) {
    const semantic = nodesById.get(node.id);
    if (semantic?.kind === 'action') node.usageId = semantic.occurrence.usageId;
    if (semantic?.kind === 'call') node.ref = semantic.processReference.processId;
  }
  for (const edge of drawing.edges) {
    const semantic = edgesById.get(edge.id);
    if (semantic?.kind === 'control' && semantic.conditionId) edge.conditionId = semantic.conditionId;
  }
  return drawing;
}
