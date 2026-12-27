import {
  parseExpression,
  type StandaloneExpression,
} from '../conversion/core/language/standalone-parser';
import { lex } from '../conversion/core/language/lexer';
import { prettyToRaw } from '../sequence/pretty/adapter.js';
import { computeInitialLayout } from '../sequence/layout/layoutEngine.js';
import type { SequenceLayoutModel } from '../sequence/types';
import type { Drawing, Node, Kind, Flow } from './interactionOverview';

export const examples = {
  'Order references': 'ref Validate >> ref Charge >> ref Notify',
  'Guarded payment':
    'ref Validate >> (ref Charge alt[approved, else] ref Reject) >> ref Notify',
  'Parallel checks': '(ref Validate par ref Charge) >> ref Notify',
  'Inline sequence': 'ref Validate >> (request . reply . C)',
  'Nested references': 'ref Checkout >> ref Checkout',
  'Loop and sequencing':
    '(loop(1,*)[retry]: ref Validate) >> (request seq reply strict notify . C)',
  'Invalid action': 'ordinaryAction . C',
  'Missing target': 'ref Unknown',
  'Unsupported construct': '([activityFinal]: ref Validate)',
};
export const sampleContext = JSON.stringify(
  {
    participants: ['Client', 'Store', 'Bank'].map((id) => ({ id, label: id })),
    interactions: {
      request: {
        from: 'Client',
        to: 'Store',
        type: 'sync',
        label: 'submitOrder()',
      },
      reply: { from: 'Store', to: 'Client', type: 'reply', label: 'receipt' },
      charge: { from: 'Store', to: 'Bank', type: 'sync', label: 'charge()' },
      reject: { from: 'Bank', to: 'Store', type: 'reply', label: 'declined' },
      notify: { from: 'Store', to: 'Client', type: 'async', label: 'notify()' },
    },
  },
  null,
  2,
);
export const sampleDefinitions =
  'Validate = request . reply . C\nCharge = charge . C\nReject = reject . C\nNotify = notify . C\nCheckout = request . ref Charge';
export function sampleSource(expr: string) {
  return 'System = ' + expr + '\n' + sampleDefinitions;
}

export function generateIOD(
  source: string,
  context: string,
  existing: NonNullable<Drawing['definitions']> = {},
  bind?: (name: string) => Partial<Node>,
): Drawing {
  const rootContext = JSON.parse(context || '{}');
  const definitions: Record<string, SequenceLayoutModel> = Object.assign(
    Object.create(null),
    existing,
  );
  const nodes: Node[] = [],
    flows: Flow[] = [];
  const named = new Map<string, { text: string; base: number }>();
  // Report positions in the originating source (main input or external definition body).
  function at(offset: number, originText = source, label?: string) {
    const before = originText.slice(0, offset).split('\n');
    return `${label ? ` in definition "${label}"` : ''} at line ${before.length}, column ${before.at(-1)!.length + 1}`;
  }
  let rootBase = 0;
  let root = source,
    name = 'Interaction Overview';
  if (/^\s*[\p{L}_][\p{L}\d_]*\s*=/u.test(source)) {
    // Read equation boundaries with the shared lexer. Each body uses the SD dialect.
    const { tokens, diagnostics } = lex(source);
    if (diagnostics.length) throw Error(diagnostics[0].message);
    let start = 0;
    for (const [i, t] of tokens.entries()) {
      if (t.type !== 'newline' && t.type !== 'eof') continue;
      if (i > start) {
        const first = tokens[start];
        if (first.type !== 'identifier' || tokens[start + 1]?.type !== 'equals')
          throw Error(
            'Expected a named equation at character ' +
              (first.span.start.offset + 1),
          );
        if (named.has(first.lexeme))
          throw Error('Duplicate definition: ' + first.lexeme);
        const from = tokens[start + 1].span.end.offset;
        const body = source.slice(from, t.span.start.offset);
        named.set(first.lexeme, {
          text: body.trim(),
          base: from + body.length - body.trimStart().length,
        });
      }
      start = i + 1;
    }
    name = named.has('System') ? 'System' : tokens[0].lexeme;
    ({ text: root, base: rootBase } = named.get(name)!);
    named.delete(name);
  }
  function parse(
    text: string,
    base: number,
    originText = source,
    originLabel?: string,
  ) {
    const { ast, diagnostics } = parseExpression(text, 'sequence');
    if (!ast)
      throw Error(
        (diagnostics[0]?.message ?? 'Invalid expression') +
          at(base + (diagnostics[0]?.span?.start.offset ?? 0), originText, originLabel),
      );
    return ast;
  }
  // Resolve only the referenced library processes, preserving per-SD metadata.
  const external = rootContext.definitions ?? {};
  const localNames = new Set(named.keys());
  const pending = new Set<string>();
  function resolve(id: string): SequenceLayoutModel {
    if (pending.has(id)) throw Error('Circular interaction reference: ' + id);
    if (id === name && root !== source)
      throw Error('Circular interaction reference: ' + id);
    if (
      !named.has(id) &&
      !Object.hasOwn(definitions, id) &&
      Object.hasOwn(external, id)
    ) {
      const def = external[id];
      if (
        !['interaction', 'SD'].includes(def?.kind) ||
        typeof def.source !== 'string'
      )
        throw Error('Expected SD definition: ' + id);
      pending.add(id);
      definitions[id] = inline(
        def.source,
        id,
        0,
        {
          ...rootContext,
          ...def.context,
        },
        def.source,
        id,
      );
      pending.delete(id);
    }
    const equation = named.get(id);
    if (equation) {
      pending.add(id);
      definitions[id] = inline(equation.text, id, equation.base);
      pending.delete(id);
      named.delete(id);
    }
    if (!Object.hasOwn(definitions, id))
      throw Error('Unresolved interaction reference: ' + id);
    return definitions[id];
  }
  function inline(
    text: string,
    id: string,
    base: number,
    model = rootContext,
    originText = source,
    originLabel?: string,
  ): SequenceLayoutModel {
    const references: Record<string, unknown> = Object.create(null);

    function check(a: StandaloneExpression) {
      if (a.kind === 'Reference') {
        resolve(a.target);
        references[a.target] = {
          participants: model.participants?.map((p: { id: string }) => p.id),
          targetDiagramId: a.target,
          label: a.target,
        };
      } else if (a.kind === 'Interaction') {
        if (!Object.hasOwn(model.interactions ?? {}, a.name))
          throw Error(
            'Expected an SD interaction, found action or unknown message "' +
              a.name +
              '"' +
              at(base + a.span.start.offset, originText, originLabel),
          );
      } else if (a.kind === 'WeakSequence')
        a.interactions.forEach((i) => {
          if (i.kind === 'Interaction') check(i);
        });
      else if ('elements' in a) a.elements.forEach(check);
      else if ('branches' in a) a.branches.forEach(check);
      else if ('expression' in a) check(a.expression);
    }
    check(parse(text, base, originText, originLabel));
    const raw = prettyToRaw({
      diagramId: id,
      algebra: text,
      model: { ...model, title: id, references },
    });
    if (!raw.messages.length && !raw.references?.length)
      throw Error('Empty interaction: ' + id);
    return computeInitialLayout(raw) as SequenceLayoutModel;
  }
  for (const key of [...named.keys()]) resolve(key);
  function add(kind: Kind, label = '', extra: Partial<Node> = {}) {
    const id = 'n' + nodes.length;
    nodes.push({ id, kind, label, x: 0, y: 0, ...extra });
    return id;
  }
  function link(from: string, to: string, label = '', sequence?: string) {
    flows.push({ id: 'f' + flows.length, from, to, label, sequence });
  }
  function walk(a: StandaloneExpression): [string, string] {
    switch (a.kind) {
      case 'Parenthesized':
        return walk(a.expression);
      case 'Reference': {
        const binding = localNames.has(a.target) ? undefined : bind?.(a.target);
        const key = binding?.target ?? a.target;
        if (Object.hasOwn(external, key)) resolve(key);
        if (
          (a.target === name && root !== source) ||
          !Object.hasOwn(definitions, key)
        )
          throw Error(
            'Unresolved ref ' + a.target + at(rootBase + a.span.start.offset),
          );
        const id = add('Interaction Use', a.target, { target: a.target, ...binding });
        return [id, id];
      }
      case 'ContinuationChain': {
        const parts = a.elements.map(walk);
        parts
          .slice(1)
          .forEach(([start], i) => link(parts[i][1], start, '', '>>'));
        return [parts[0][0], parts.at(-1)![1]];
      }
      case 'Parallel':
      case 'Alternative': {
        const kind = a.kind === 'Parallel' ? 'Fork / Join' : 'Decision / Merge';
        const start = add(kind),
          end = add(kind);
        a.branches.forEach((branch, i) => {
          const [first, last] = walk(branch);
          link(
            start,
            first,
            a.kind === 'Alternative' ? (a.guards?.[i] ?? '') : '',
          );
          link(last, end);
        });
        return [start, end];
      }
      case 'CombinedFragment': {
        if (a.operator !== 'loop') break;
        const bounds = a.bounds
          ? '(' + (a.bounds.min ?? '0') + ',' + a.bounds.max + ')'
          : '';
        const start = add('Decision / Merge', 'loop' + bounds),
          end = add('Decision / Merge');
        const [first, last] = walk(a.expression);
        link(start, first, a.guard || 'repeat');
        link(last, start);
        link(start, end, 'else');
        return [start, end];
      }
      case 'Interaction':
      case 'Sequence':
        break;
      default:
        throw Error(
          'Expected ref or inline SD' +
            at(rootBase + a.span.start.offset) +
            ' (' +
            a.kind +
            ')',
        );
    }
    const text = root.slice(a.span.start.offset, a.span.end.offset);
    const title = 'Interaction ' + (nodes.length + 1);
    const id = add('Inline Interaction', title, {
      inline: inline(text, title, rootBase + a.span.start.offset),
    });
    return [id, id];
  }
  const initial = add('Initial');
  const [start, end] = walk(parse(root, rootBase));
  link(initial, start);
  link(end, add('Final'));
  return { name, source, context, definitions, nodes, flows, stale: false };
}
