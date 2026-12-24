import { flowProperties } from './semanticFlowRates';
import type { TransformationBehavior } from './semanticTransformation';
import {
  validateActivitySemantics, type ActivitySemanticDocument, type ActivitySemanticNode, type ActivityValidationOptions,
} from './semanticDocument';

// Preserve the original Phase 1A import API. The provisional source adapter
// belongs to import, and projection consumes only the saved semantic document.
export { materializeActivitySemantics, type ActivityImportOptions, type ProvisionalActivityUsage } from './semanticImport';

/** Minimal structural type for the existing classic UMLBridge.fromPadModel API. */
export interface ActivityPadInput {
  version: 1;
  nodes: {
    id: string; kind: ActivitySemanticNode['kind']; label: string;
    interaction?: string;
    pins?: { id: string; name: string; dir: 'in' | 'out'; type?: string }[];
    continuation?: boolean;
  }[];
  regions?: { id: string; kind: 'interruptible'; members: string[] }[];
  edges: {
    id: string; kind: 'control' | 'object' | 'interrupt'; interruptRegionId?: string; source: string; target: string;
    sourcePin?: string; targetPin?: string; guard?: string; flowStyle?: 'side'; weight?: string; probability?: number;
    transformationBehavior?: TransformationBehavior;
  }[];
}

interface BridgeOutput {
  nodes: { id: string; usageId?: string; ref?: string }[];
  edges: { id: string; conditionId?: string }[];
}

/** Prepare an unpositioned editor input. The normal Activity layout pipeline places it. */
export function projectActivitySemantics<Drawing extends BridgeOutput>(
  document: ActivitySemanticDocument,
  fromPadModel: (model: ActivityPadInput) => Drawing,
  options?: ActivityValidationOptions,
): Drawing {
  validateActivitySemantics(document, options);
  const exits = new Map(document.interruptBindings?.map(binding => [binding.exitEdgeId, binding.regionId]));
  const definitions = new Map(document.interactions.map(definition => [definition.id, definition]));
  const conditions = new Map(document.conditions.map(({ id, expression }) => [id, expression]));
  const model: ActivityPadInput = {
    version: 1,
    ...(document.interruptibleRegions && {
      regions: document.interruptibleRegions.map(region => ({
        id: region.id, kind: 'interruptible' as const, members: [...region.memberNodeIds],
      })),
    }),
    nodes: document.nodes.map(node => {
      const { id, kind } = node;
      if (kind === 'connector') return { id, kind, label: 'C', continuation: true };
      if (kind !== 'action' && kind !== 'call') return { id, kind, label: '' };
      const pins = node.pins?.map(({ direction, ...pin }) => ({ ...pin, dir: direction }));
      if (kind === 'call') return { id, kind, label: node.processReference.label, pins };
      const interaction = node.occurrence.interactionId;
      const definition = definitions.get(interaction)!;
      const label = node.occurrence.local?.label ?? definition.name ?? interaction;
      return { id, kind, label, interaction, pins };
    }),
    edges: document.edges.map(edge => {
      const { id, kind, source, target } = edge;
      const interruptRegionId = exits.get(id);
      const flow = { id, kind, source: source.nodeId, target: target.nodeId,
        ...(edge.weight && { weight: edge.weight }),
        ...(edge.probability !== undefined && { probability: edge.probability }),
        ...(edge.name && { label: edge.name }), ...(edge.constraint && { constraint: edge.constraint }) };
      return kind === 'object'
        ? { ...flow, ...flowProperties({ ...edge }),
          ...(edge.selectionBehavior && {selectionBehavior:{...edge.selectionBehavior}}),
          ...(edge.transformationBehavior && { transformationBehavior: edge.transformationBehavior }),
          sourcePin: source.pinId, targetPin: target.pinId, flowStyle: 'side' }
        : { ...flow, ...(interruptRegionId && { kind: 'interrupt' as const, interruptRegionId }),
          ...(edge.conditionId && { guard: `[${conditions.get(edge.conditionId)}]` }) };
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
