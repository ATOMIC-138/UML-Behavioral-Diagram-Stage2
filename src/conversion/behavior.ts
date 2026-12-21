import { analyzeProgram } from './core/semantic/analyzer';
import type { ProgramNode } from './core/language/ast';
import { toConversionDocument } from './core/semantic/to-conversion-document';
import { createParallelCompletionCheck } from './core/converters/parallel-completion';
import type { ProcessNode } from './core/converters/conversion-model';
import type { AugmentedInteractionMetadata } from './core/shared/types';

export type Behavior =
  | { kind: 'action'; name: string; metadata?: AugmentedInteractionMetadata }
  | { kind: 'reference'; target: string; metadata?: AugmentedInteractionMetadata }
  | { kind: 'sequence' | 'alternative' | 'parallel'; items: Behavior[] }
  | { kind: 'pseudostate'; pseudostateKind: import('../types/graph').PseudostateKind; branches: Behavior[] }
  | { kind: 'stateContent'; phase: 'entry' | 'do' | 'exit'; owner: Behavior; expression: Behavior }
  | { kind: 'region'; name?: string; defer?: string[]; invariant?: string; body: Behavior }
  | { kind: 'continue' | 'terminate' };

export function readBehavior(ast: ProgramNode) {
  const program = analyzeProgram(ast);
  if (program.recursion.cycles.length) {
    const cycles = program.recursion.cycles.map((cycle) => cycle.join(' → ')).join(', ');
    throw new Error(`Recursive references (${cycles}) cannot be expanded into a finite diagram.`);
  }
  if (program.completeness !== 'complete' || !program.entryEquation) {
    throw new Error('The converted equations must have a complete entry process.');
  }
  const document = toConversionDocument(program);
  const branchesComplete = createParallelCompletionCheck(document);

  function parallel(branches: ProcessNode[]): Behavior {
    if (!branchesComplete(branches)) {
      throw new Error('Parallel conversion requires branches with explicit completion and one shared continuation.');
    }
    return { kind: 'parallel', items: branches.map(normalize) };
  }

  function normalize(node: ProcessNode): Behavior {
    switch (node.kind) {
      case 'interaction':
        return node.metadata?.behavior.reference
          ? { kind: 'reference', target: node.metadata.behavior.reference, metadata: node.metadata }
          : { kind: 'action', name: node.name, metadata: node.metadata };
      case 'reference':
        return { kind: 'reference', target: node.target };
      case 'continuation':
        if (node.resolution !== 'resolved') throw new Error('The converted process contains an unresolved continuation.');
        return { kind: 'continue' };
      case 'terminal':
        return { kind: 'terminate' };
      case 'sequence':
        return { kind: 'sequence', items: node.elements.map(normalize) };
      case 'continuation_chain': {
        const items: Behavior[] = [];
        for (let index = 0; index < node.elements.length; index++) {
          const current = node.elements[index];
          if (current.kind === 'fork' && node.elements[index + 1]?.kind === 'join') {
            items.push(parallel(current.branches));
            index++;
          } else {
            items.push(normalize(current));
          }
        }
        return { kind: 'sequence', items };
      }
      case 'alternative':
        return { kind: 'alternative', items: node.branches.map(normalize) };
      case 'parallel':
        return parallel(node.branches);
      case 'region':
        return {
          kind: 'region',
          name: node.attributes.find((attribute) => attribute.kind === 'name')?.value,
          defer: node.attributes.find((attribute) => attribute.kind === 'defer')?.events,
          invariant: node.attributes.find((attribute) => attribute.kind === 'invariant')?.condition,
          body: normalize(node.expression),
        };
      case 'extension': {
        if (node.construct === 'state_behavior' && node.sourceForm === 'SMD' && node.payload?.construct === 'state_behavior') {
          return {
            kind: 'stateContent',
            phase: node.payload.behaviorKind,
            owner: normalize(node.payload.owner),
            expression: normalize(node.payload.behavior),
          };
        }
        if (node.construct !== 'pseudostate' || node.sourceForm !== 'SMD' || node.payload?.construct !== 'pseudostate') {
          throw new Error('The target renderer cannot represent ' + node.construct + ' in this conversion.');
        }
        const kinds: Record<string, import('../types/graph').PseudostateKind> = {
          initial: 'initial', choice: 'choice', junction: 'junction', fork: 'fork', join: 'join',
          shallowH: 'shallowHistory', deepH: 'deepHistory', entryP: 'entryPoint', exitP: 'exitPoint', terminate: 'terminate',
        };
        const pseudostateKind = kinds[node.payload.pseudostateType];
        if (!pseudostateKind) throw new Error('Unsupported SMD pseudostate: ' + node.payload.pseudostateType);
        return { kind: 'pseudostate', pseudostateKind, branches: node.payload.branches.map(normalize) };
      }
      default:
        throw new Error('The target renderer cannot represent ' + node.kind + ' in this conversion.');
    }
  }

  const definitions = new Map(document.equations.map(({ name, expression }) => [name, normalize(expression)]));
  return { name: program.entryEquation, body: definitions.get(program.entryEquation)!, definitions };
}

// Figure out whether the rendered path should have an outgoing edge. The
// semantic analyzer has already resolved all references and continuation markers.
export function canContinue(behavior: Behavior, definitions: ReadonlyMap<string, Behavior>): boolean {
  switch (behavior.kind) {
    case 'terminate':
      return false;
    case 'reference': {
      const definition = definitions.get(behavior.target);
      return definition !== undefined && canContinue(definition, definitions);
    }
    case 'sequence':
    case 'parallel':
      return behavior.items.every((item) => canContinue(item, definitions));
    case 'alternative':
      return behavior.items.some((item) => canContinue(item, definitions));
    case 'region':
      return canContinue(behavior.body, definitions);
    case 'pseudostate':
      if (behavior.pseudostateKind === 'terminate') return false;
      if (behavior.pseudostateKind === 'choice' || behavior.pseudostateKind === 'junction')
        return behavior.branches.some((branch) => canContinue(branch, definitions));
      return behavior.branches.length ? canContinue(behavior.branches[0], definitions) : true;
    case 'stateContent':
      return canContinue(behavior.owner, definitions);
    default:
      return true;
  }
}

export function behaviorExpression(behavior: Behavior): string {
  switch (behavior.kind) {
    case 'action': return behavior.name;
    case 'reference': return `ref ${behavior.target}`;
    case 'continue': return 'C';
    case 'terminate': return '0';
    case 'sequence': return behavior.items.map(behaviorExpression).join(' >> ');
    case 'alternative': return behavior.items.map(behaviorExpression).join(' alt ');
    case 'parallel': return behavior.items.map(behaviorExpression).join(' par ');
    case 'region': return `([${behavior.name ?? ''}]: ${behaviorExpression(behavior.body)})`;
    case 'pseudostate': return `pseudo(${behavior.pseudostateKind}: ${behavior.branches.map(behaviorExpression).join(', ')})`;
    case 'stateContent': return `${behavior.phase}(${behaviorExpression(behavior.expression)} : ${behaviorExpression(behavior.owner)})`;
  }
}

export function leadingGuard(behavior: Behavior): string | undefined {
  if (behavior.kind === 'action' || behavior.kind === 'reference') return behavior.metadata?.condition?.guard;
  if (behavior.kind === 'region') return leadingGuard(behavior.body);
  if (behavior.kind === 'sequence' && behavior.items.length) return leadingGuard(behavior.items[0]);
}
