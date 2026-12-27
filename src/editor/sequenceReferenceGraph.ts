import { fromConversionMetadata, toSmdTransition } from "../shared/interaction/adapters";
import { analyzeSource } from '../conversion/core/application/workflow';
import { analyzeProgram } from '../conversion/core/semantic/analyzer';
import type { ExpressionNode } from '../conversion/core/language/ast';
import type { ProcessDefinition } from '../references/referenceRegistry';
import type { ExternalEdgeInput, ExternalNodeInput, PseudostateKind } from '../types/graph';

const PSEUDO_KINDS: Record<string, PseudostateKind> = {
  initial: 'initial',
  choice: 'choice',
  junction: 'junction',
  fork: 'fork',
  join: 'join',
  shallowH: 'shallowHistory',
  deepH: 'deepHistory',
  entryP: 'entryPoint',
  exitP: 'exitPoint',
  terminate: 'terminate',
};

/** Project a Registry reference expression using the shared PA parser rather than splitting on `>>`. */
export function sequenceReferenceGraph(definition: ProcessDefinition, modelId: string): string {
  const source = definition.processAlgebra.trim();
  const equations = /^\p{L}[\p{L}\p{N}_]*\s*=|^_[\p{L}\p{N}_]*\s*=/u.test(source)
    ? source
    : `Reference = ${source}`;
  const analysis = analyzeSource(equations);
  if (!analysis.ast || !analysis.ast.equations.length) {
    const firstError = analysis.diagnostics.find((d) => d.severity !== 'information');
    throw new Error(firstError ? `Unsupported PA expression: ${firstError.message}` : 'Unsupported PA expression.');
  }
  const entryName = analyzeProgram(analysis.ast).entryEquation;
  const entry = (entryName ? analysis.ast.equations.find((eq) => eq.name === entryName) : undefined)?.expression
    ?? analysis.ast.equations[0].expression;
  const nodes: ExternalNodeInput[] = [];
  const edges: ExternalEdgeInput[] = [];
  let stateCounter = 0;
  let edgeCounter = 0;

  const newState = (): string => {
    const id = `s${stateCounter}`;
    nodes.push({ id, label: `S${stateCounter + 1}` });
    stateCounter++;
    return id;
  };

  const build = (node: ExpressionNode, from: string, to?: string, guard?: string): string => {
    switch (node.kind) {
      case 'Continuation':
        if (to && to !== from) {
          edges.push({ id: `e${edgeCounter++}`, source: from, target: to, ...(guard ? { guard } : {}) });
          return to;
        }
        return from;
      case 'Terminal': {
        const end = `term${stateCounter++}`;
        nodes.push({ id: end, umlKind: 'pseudostate', pseudostateKind: 'terminate' });
        edges.push({ id: `e${edgeCounter++}`, source: from, target: end, ...(guard ? { guard } : {}) });
        return end;
      }
      case 'Interaction':
      case 'AugmentedInteraction': {
        const target = to ?? newState();
        const metadata = node.kind === 'AugmentedInteraction' ? node.metadata : undefined;
        const ref = metadata?.behavior.reference;
        const fields = metadata ? toSmdTransition(fromConversionMetadata(`e${edgeCounter}`, metadata)) : undefined;
        if (fields) {
          // A legacy specification may not be a recognised operation call; keep
          // the original behavior text rather than silently discarding it.
          if (!ref && metadata?.behavior.specification && !fields.interaction.behavior.signature)
            fields.interaction.behavior.signature = metadata.behavior.specification;
          if (guard && guard !== fields.interaction.condition.localGuard) {
            fields.interaction.condition.inheritedGuards = [guard];
          }
        }
        edges.push({
          id: `e${edgeCounter++}`,
          source: from,
          target,
          label: ref ? `ref ${ref}` : node.name,
          ...(guard && !fields ? { guard } : {}),
          ...(fields ? { interaction: fields.interaction } : {}),
        });
        return target;
      }
      case 'Reference': {
        const target = to ?? newState();
        edges.push({
          id: `e${edgeCounter++}`,
          source: from,
          target,
          label: `ref ${node.target}`,
          ...(guard ? { guard } : {}),
          interaction: { condition: { triggers: [] }, wrapper: {}, behavior: { paRef: node.target } },
        });
        return target;
      }
      case 'Parenthesized':
        return build(node.expression, from, to, guard);
      case 'Sequence':
      case 'ContinuationChain': {
        const items = node.elements.filter((item) => item.kind !== 'Continuation');
        if (!items.length) return build({ kind: 'Continuation', span: node.span }, from, to, guard);
        let current = from;
        items.forEach((item, index) => {
          const isLast = index === items.length - 1;
          current = build(item, current, isLast ? to : undefined, index === 0 ? guard : undefined);
        });
        return current;
      }
      case 'Alternative': {
        const join = to ?? newState();
        node.branches.forEach((branch, index) => {
          build(branch, from, join, node.guards?.[index] ?? guard);
        });
        return join;
      }
      case 'Parallel':
      case 'Fork': {
        const fork = `fork${stateCounter++}`;
        const join = `join${stateCounter++}`;
        nodes.push({ id: fork, umlKind: 'pseudostate', pseudostateKind: 'fork' });
        nodes.push({ id: join, umlKind: 'pseudostate', pseudostateKind: 'join' });
        edges.push({ id: `e${edgeCounter++}`, source: from, target: fork, ...(guard ? { guard } : {}) });
        for (const branch of node.branches) build(branch, fork, join);
        const next = to ?? newState();
        edges.push({ id: `e${edgeCounter++}`, source: join, target: next });
        return next;
      }
      case 'Join': {
        const join = `join${stateCounter++}`;
        nodes.push({ id: join, umlKind: 'pseudostate', pseudostateKind: 'join' });
        edges.push({ id: `e${edgeCounter++}`, source: from, target: join, ...(guard ? { guard } : {}) });
        return join;
      }
      case 'Region':
        return build(node.expression, from, to, guard);
      case 'Pseudostate': {
        const kind = PSEUDO_KINDS[node.pseudostateType];
        if (!kind) throw new Error(`Unsupported SMD pseudostate: ${node.pseudostateType}`);
        const pseudo = `pseudo${stateCounter++}`;
        nodes.push({ id: pseudo, umlKind: 'pseudostate', pseudostateKind: kind });
        edges.push({ id: `e${edgeCounter++}`, source: from, target: pseudo, ...(guard ? { guard } : {}) });
        if (kind === 'terminate') return pseudo;
        const next = to ?? newState();
        if (node.branches.length) {
          for (const branch of node.branches) build(branch, pseudo, next);
        } else {
          edges.push({ id: `e${edgeCounter++}`, source: pseudo, target: next });
        }
        return next;
      }
      case 'StateBehavior':
        return build(node.behavior, from, to, guard);
      default:
        throw new Error(`Unsupported PA construct in reference window: ${node.kind}`);
    }
  };

  const start = newState();
  build(entry, start);
  return JSON.stringify({
    metadata: { modelId, referenceName: definition.name },
    nodes,
    edges,
  });
}
