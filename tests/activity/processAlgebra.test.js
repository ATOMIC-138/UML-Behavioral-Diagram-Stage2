import { describe, expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib.js';

const bridge = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const examples = bridge.examples();
const invalid = examples.filter(example => example.category.startsWith('Invalid input'));

describe('PrettyAD process algebra through the editor bridge', () => {
  it.each(examples.filter(example => !invalid.includes(example)))('$name', ({ pa, context }) => {
    const input = bridge.fromProcessAlgebra(pa, context, 'structured');
    expect(input.nodes.length).toBeGreaterThan(1);
    expect(input.edges.length).toBeGreaterThan(0);
    expect(input.meta.source).toEqual({ processAlgebra: pa, context });
  });

  it.each(invalid)('$name produces an error at the expected stage', ({ name, pa, context }) => {
    if (name === 'Fork without join') {
      expect(bridge.PrettyAD.parseProcessAlgebra(pa)).toMatchObject({ type: 'sequence' });
      expect(() => bridge.fromProcessAlgebra(pa, context, 'structured')).toThrow(/join/i);
    } else {
      expect(() => bridge.fromProcessAlgebra(pa, context, 'structured')).toThrow(bridge.PrettyAD.ParseError);
    }
  });

  it('keeps an imported loop, its guard, and the original source in Activity saves', () => {
    const { pa, context } = examples.find(example => example.name === 'Loop with bounds and guard');
    for (const layout of ['smart', 'structured']) {
      const input = bridge.fromProcessAlgebra(pa, context, layout);
      expect(input.edges).toContainEqual(expect.objectContaining({
        label: '[retry]', constraint: '{min = 1, max = 3}',
      }));
      const saved = model.serialize(model.prepare(input).doc);
      expect(saved.meta.source).toEqual({ processAlgebra: pa, context });
    }
  });

  it('reports the shared location as a PrettyAD ParseError', () => {
    const parse = () => bridge.fromProcessAlgebra('i1 .\n  )', {}, 'structured');
    expect(parse).toThrow(bridge.PrettyAD.ParseError);
    expect(parse).toThrow(expect.objectContaining({ position: 7, line: 2, column: 3 }));
  });

  it('throws an explicit hint when PrettyAD syntax is called without installActivityParser', () => {
    const original = globalThis.PrettyAD.processAlgebraSyntax;
    delete globalThis.PrettyAD.processAlgebraSyntax;
    try {
      expect(() => bridge.PrettyAD.parseProcessAlgebra('i1 . C')).toThrow(/installActivityParser/);
      expect(() => bridge.PrettyAD.tokenize('i1 . C')).toThrow(/installActivityParser/);
    } finally {
      globalThis.PrettyAD.processAlgebraSyntax = original;
    }
  });

  it('preserves lone quotes inside activity conditions through structured layout', () => {
    for (const cond of ["rock 'n roll", '5" pipe']) {
      const input = bridge.fromProcessAlgebra(`fork(i1 . C, i2 . C) >> join[${cond}] >> i3 . C`, {}, 'structured');
      expect(input.nodes.length).toBeGreaterThan(2);
      expect(input.nodes).toContainEqual(expect.objectContaining({
        type: 'join',
        joinSpec: cond,
      }));
    }
  });
});
