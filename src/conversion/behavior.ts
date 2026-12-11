import { analyzeProgram } from './core/semantic/analyzer';
import { parseProgram } from './core/language/parser';
import { toConversionDocument } from './core/semantic/to-conversion-document';
import { createParallelCompletionCheck } from './core/converters/parallel-completion';
import type { ProcessNode } from './core/converters/conversion-model';
import type { AugmentedInteractionMetadata } from './core/shared/types';

export type Behavior =
  | { kind: 'action'; name: string; metadata?: AugmentedInteractionMetadata }
  | { kind: 'reference'; target: string; metadata?: AugmentedInteractionMetadata }
  | { kind: 'sequence' | 'alternative' | 'parallel'; items: Behavior[] }
  | { kind: 'region'; name?: string; body: Behavior }
  | { kind: 'continue' | 'terminate' };

export function readBehavior(source: string) {
  const parsed = parseProgram(source);
  if (!parsed.ast || parsed.diagnostics.length) throw new Error('Cannot parse the converted equations.');
  const program = analyzeProgram(parsed.ast);
  if (program.recursion.cycles.length) throw new Error('Cross-diagram rendering of recursive processes is unsupported.');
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
        if (node.attributes.some((attribute) => attribute.kind !== 'name')) {
          throw new Error('Only simple named regions can be displayed after conversion.');
        }
        return { kind: 'region', name: node.attributes.find((attribute) => attribute.kind === 'name')?.value, body: normalize(node.expression) };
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
    default:
      return true;
  }
}

export function leadingGuard(behavior: Behavior): string | undefined {
  if (behavior.kind === 'action' || behavior.kind === 'reference') return behavior.metadata?.condition?.guard;
  if (behavior.kind === 'region') return leadingGuard(behavior.body);
  if (behavior.kind === 'sequence' && behavior.items.length) return leadingGuard(behavior.items[0]);
}
