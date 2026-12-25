import { describe, expect, it } from 'vitest';
import { loadActivityLib } from '../../activity/loadActivityLib.js';
import { parseProgram } from '../../../src/conversion/core/language/parser';
import { parseExpression } from '../../../src/conversion/core/language/standalone-parser';
import { parse as parseSequence } from '../../../src/sequence/pretty/parser.js';

loadActivityLib('pad/parser.js');
const { parseProcessAlgebra: parseActivity } = globalThis.PrettyAD;

describe('Process algebra parser comparison', () => {
  it('preserves the interaction and continuation in i1 . C', () => {
    const source = 'i1 . C';

    const core = parseProgram(`System = ${source}`);
    expect(core.diagnostics).toEqual([]);
    expect(core.ast?.equations[0]?.expression).toMatchObject({
      kind: 'Sequence',
      elements: [
        { kind: 'Interaction', name: 'i1' },
        { kind: 'Continuation', marker: 'C' },
      ],
    });

    expect(parseActivity(source)).toMatchObject({
      type: 'prefix',
      id: 'i1',
      next: { type: 'continue', symbol: 'C' },
    });

    expect(parseSequence(source)).toMatchObject({
      kind: 'sequence',
      connector: '.',
      items: [
        { kind: 'message', id: 'i1' },
        { kind: 'terminal', value: 'C' },
      ],
    });
  });

  it('rejects an incomplete expression after the dot', () => {
    const source = 'i1 .';

    const core = parseProgram(`System = ${source}`);
    expect(core.ast).toBeNull();
    expect(core.diagnostics.length).toBeGreaterThan(0);

    expect(() => parseActivity(source)).toThrow();
    expect(() => parseSequence(source)).toThrow();
  });
  it('preserves both guards in a guarded alternative', () => {
    const source = '(i1 . C) alt [approved, rejected] (i2 . C)';
    const core = parseProgram(`System = ${source}`);

    expect(core.diagnostics).toEqual([]);
    const alternative = core.ast.equations[0].expression;
    expect(alternative.kind).toBe('Alternative');
    expect(
      alternative.branches.map(
        (branch) => branch.expression.elements[0].metadata.condition.guard,
      ),
    ).toEqual(['approved', 'rejected']);

    expect(parseActivity(source)).toMatchObject({
      type: 'alt',
      guards: ['approved', 'rejected'],
    });
    expect(parseSequence(source)).toMatchObject({
      kind: 'fragment',
      op: 'alt',
      guards: ['approved', 'rejected'],
    });
  });

  it('preserves the bounds and guard of a loop in Activity and Sequence', () => {
    const source = '(loop(1,3)[retry]: i1 . C)';

    for (const dialect of ['activity', 'sequence']) {
      expect(parseExpression(source, dialect)).toMatchObject({
        diagnostics: [],
        ast: {
          kind: 'CombinedFragment', operator: 'loop',
          bounds: { min: '1', max: '3' }, guard: 'retry',
        },
      });
    }
    // The equation grammar has no loop production. Both standalone grammars do.
    expect(
      parseProgram(`System = ${source}`).diagnostics.length,
    ).toBeGreaterThan(0);
    expect(parseActivity(source)).toMatchObject({
      type: 'loop',
      min: 1,
      max: 3,
      cond: 'retry',
    });
    expect(parseSequence(source)).toMatchObject({
      kind: 'fragment',
      op: 'loop',
      bounds: '1,3',
      guards: ['retry'],
    });
  });

  it('preserves fork and join in the core and Activity parsers', () => {
    const source = 'fork(i1 . C, i2 . C) >> join';
    const core = parseProgram(`System = ${source}`);

    expect(core.diagnostics).toEqual([]);
    expect(core.ast?.equations[0]?.expression).toMatchObject({
      kind: 'ContinuationChain',
      elements: [{ kind: 'Fork' }, { kind: 'Join' }],
    });
    expect(parseActivity(source)).toMatchObject({
      type: 'sequence',
      branches: [{ type: 'fork' }, { type: 'join' }],
    });
    expect(() => parseSequence(source)).toThrow();
  });
});

describe('Shared syntax and diagram-specific rules', () => {
  it('keeps nested grouping and the two prefix operators before adapting to legacy trees', () => {
    const source = 'i1 strict (i2 . ((ref Tail)))';
    for (const dialect of ['activity', 'sequence']) {
      expect(parseExpression(source, dialect)).toMatchObject({
        diagnostics: [],
        ast: {
          kind: 'Sequence', connectors: ['strict'], elements: [
            { kind: 'Interaction', name: 'i1' },
            { kind: 'Parenthesized', expression: { kind: 'Sequence', connectors: ['.'] } },
          ],
        },
      });
    }
    expect(parseProgram('A = i1 strict i2 . ref Tail').ast.equations[0].expression).toMatchObject({
      connectors: ['strict', '.'],
      elements: [{ name: 'i1' }, { name: 'i2' }, { kind: 'Reference', target: 'Tail' }],
    });
    expect(parseActivity(source)).toEqual({
      type: 'prefix', id: 'i1', next: { type: 'prefix', id: 'i2', next: { type: 'ref', name: 'Tail' } },
    });
    expect(parseSequence(source)).toEqual({
      kind: 'sequence', connector: 'strict', items: [
        { kind: 'message', id: 'i1' },
        { kind: 'sequence', connector: '.', items: [{ kind: 'message', id: 'i2' }, { kind: 'ref', name: 'Tail' }] },
      ],
    });
    for (const parse of [parseActivity, parseSequence]) {
      expect(parse('i1 strict i2 . ref Tail')).toEqual(parse(source));
      expect(() => parse('i1')).toThrow(/after the interaction/);
      expect(() => parse('(i1 . C) . C')).toThrow(/before the prefix/);
    }
    expect(parseProgram('A = (i1 . C) . C').diagnostics).toEqual([]);
  });

  it('applies equation precedence and requires grouping for mixed Pretty chains', () => {
    const source = 'i1 . C alt i2 . C par i3 . C >> i4 . C';
    expect(parseProgram(`A = ${source}`).ast.equations[0].expression).toMatchObject({
      kind: 'ContinuationChain',
      elements: [
        {
          kind: 'Alternative',
          branches: [{ kind: 'Sequence' }, { kind: 'Parallel', branches: [{ kind: 'Sequence' }, { kind: 'Sequence' }] }],
        },
        { kind: 'Sequence' },
      ],
    });
    for (const parse of [parseActivity, parseSequence]) expect(() => parse(source)).toThrow(/Mixed chain operators/);

    const grouped = '((i1 . C) alt ((i2 . C) par (i3 . C))) >> i4 . C >> ref Tail';
    expect(parseActivity(grouped)).toMatchObject({
      type: 'sequence', branches: [{ type: 'alt', branches: [{ type: 'prefix' }, { type: 'par' }] }, { type: 'prefix' }, { type: 'ref' }],
    });
    expect(parseSequence(grouped)).toMatchObject({
      op: 'strict', operands: [{ op: 'alt', operands: [{ kind: 'sequence' }, { op: 'par' }] }, { kind: 'sequence' }, { kind: 'ref' }],
    });
  });

  it('splits only top-level commas in guards and preserves quotes and escaped delimiters', () => {
    const left = String.raw`check({name: "x, \"y\"", flags: [1, 2]}, value)`;
    const right = "reason == 'a, b]'";
    const source = `((i1 . C)) alt [${left}, ${right}] (i2 . C)`;
    for (const parse of [parseActivity, parseSequence]) expect(parse(source).guards).toEqual([left, right]);
    const program = parseProgram(`A = ${source}`);
    expect(program.diagnostics).toEqual([]);
    expect(program.ast.equations[0].expression.guards).toEqual([
      String.raw`check ( { name : "x, \"y\"" , flags : [ 1 , 2 ] } , value )`,
      right,
    ]);
    expect(parseActivity("i1 . C alt [customer's order, rejected] i2 . C").guards)
      .toEqual(["customer's order", "rejected"]);
  });

  it('reports malformed guard brackets at the source character through all parsers', () => {
    const source = 'i1 . C alt [check(a], fallback] i2 . C';
    const offset = source.indexOf(']');
    expect(parseProgram(`A = ${source}`).diagnostics[0]).toMatchObject({
      code: 'PARSE_MISMATCHED_CONDITION_DELIMITER', equationName: 'A',
      span: { start: { offset: offset + 4, column: offset + 5, line: 1 } },
    });
    expect(() => parseActivity(source)).toThrow(/Mismatched delimiter/);
    try {
      parseActivity(source);
    } catch (error) {
      expect(error).toBeInstanceOf(globalThis.PrettyAD.ParseError);
      expect(error).toMatchObject({ position: offset, line: 1, column: offset + 1 });
    }
    expect(() => parseSequence(source)).toThrow(new RegExp(`Mismatched delimiter.*at character ${offset + 1}`));
  });

  it('preserves diagram-specific guards, reference identifiers and loop limits', () => {
    expect(parseActivity('fork(i1 . C, ref Done) >> join[ready(a, b)]')).toMatchObject({
      branches: [{ type: 'fork', branches: [{ type: 'prefix' }, { type: 'ref', name: 'Done' }] }, { type: 'join', cond: 'ready(a, b)' }],
    });
    expect(parseActivity('(loop(4)[]: ref Done)')).toEqual({
      type: 'loop', min: null, max: 4, cond: '', body: { type: 'ref', name: 'Done' },
    });
    expect(parseSequence('(loop(2,*)[ready("a,b")]: 訊息 seq i2 . ref 預約)')).toMatchObject({
      op: 'loop', bounds: '2,*', guards: ['ready("a,b")'],
      operands: [{ connector: '.', items: [{ op: 'seq', operands: [{ id: '訊息' }, { id: 'i2' }] }, { name: '預約' }] }],
    });
    expect(parseSequence('(loop(*): i1 . C)').bounds).toBe('0,*');
    expect(() => parseActivity('(loop(2,*): i1 . C)')).toThrow(/integer loop bound/);
    expect(() => parseActivity('i1 seq i2 . C')).toThrow(/Weak sequencing/);
    for (const parse of [parseActivity, parseSequence]) {
      expect(() => parse('(loop(3,1): i1 . C)')).toThrow(/cannot exceed/);
      expect(() => parse('pseudo(choice: i1 . C, i2 . C)')).toThrow();
    }
    expect(() => parseSequence('([inlane["A"]]: i1 . C)')).toThrow(/attributes are not defined/);
    expect(() => parseActivity('(opt[ready]: i1 . C)')).toThrow(/not part of activity diagrams/);
    expect(parseSequence('(consider[i1]: (opt[ready]: i1 . C))')).toMatchObject({
      op: 'consider', filter: ['i1'], operands: [{ op: 'opt', guards: ['ready'] }],
    });
  });

  it('supports revised guard chains in equations and preserves grouping in the native prefix parsers', () => {
    const ungrouped = 'i1 . C alt [g1, g2] i2 . C alt i3 . C';
    const program = parseProgram(`A = ${ungrouped}`);
    expect(program.diagnostics).toEqual([]);
    expect(program.ast.equations[0].expression).toMatchObject({ kind: 'Alternative', guards: ['g1', 'g2', ''] });
    expect(parseProgram('A = i1 alt[g1,g2] i2 alt[g3,g4] i3').diagnostics[0])
      .toMatchObject({ code: 'PARSE_GUARDED_ALTERNATIVE_ARITY' });
    expect(() => parseActivity(ungrouped)).toThrow(/parentheses/);
    expect(() => parseSequence(ungrouped)).toThrow(/parentheses/);

    const grouped = '((i1 . C) alt [g1, g2] (i2 . C)) alt (i3 . C)';
    expect(parseProgram(`A = ${grouped}`).diagnostics).toEqual([]);
    expect(parseActivity(grouped)).toMatchObject({
      type: 'alt',
      guards: [],
      branches: [{ type: 'alt', guards: ['g1', 'g2'] }, { type: 'prefix', id: 'i3' }],
    });
    expect(parseSequence(grouped)).toMatchObject({
      kind: 'fragment',
      op: 'alt',
      guards: [],
      operands: [{ kind: 'fragment', op: 'alt', guards: ['g1', 'g2'] }, { kind: 'sequence' }],
    });
  });

  it('allows lone apostrophes and inch marks in Activity conditions without weakening quoted names', () => {
    expect(parseActivity("join[rock 'n roll]")).toEqual({
      type: 'join',
      cond: "rock 'n roll",
    });
    expect(parseActivity('join[5" pipe]')).toEqual({
      type: 'join',
      cond: '5" pipe',
    });
    expect(parseActivity('join[5" pipe] >> join[3" valve]')).toMatchObject({
      type: 'sequence',
      branches: [
        { type: 'join', cond: '5" pipe' },
        { type: 'join', cond: '3" valve' },
      ],
    });
    expect(parseActivity('join[5" pipe] >> raise["Done"]')).toMatchObject({
      type: 'sequence',
      branches: [
        { type: 'join', cond: '5" pipe' },
        { type: 'raise', name: 'Done' },
      ],
    });
    expect(parseActivity("i1 . C alt [rock 'n roll, 5\" pipe] i2 . C").guards).toEqual([
      "rock 'n roll",
      '5" pipe',
    ]);
    expect(parseActivity('join["unclosed]')).toEqual({
      type: 'join',
      cond: '"unclosed',
    });

    const multilineError = () => parseActivity("join[rock 'n roll]\n>> )");
    expect(multilineError).toThrow(globalThis.PrettyAD.ParseError);
    expect(multilineError).toThrow(expect.objectContaining({ line: 2 }));

    expect(() => parseActivity('raise["Unclosed]')).toThrow(globalThis.PrettyAD.ParseError);
    expect(() => parseActivity('([inlane["Unclosed]]: i1 . C)')).toThrow(globalThis.PrettyAD.ParseError);
    expect(() => parseSequence('(opt[5" pipe]: i1 . C)')).toThrow();
    expect(parseProgram('A = (["Active]: i1)').diagnostics[0]).toMatchObject({
      code: 'LEX_UNTERMINATED_STRING',
    });
  });

  it('does not let two apostrophes in Activity conditions pair up across the expression', () => {
    expect(parseActivity("join[rock 'n roll] >> join[pop 'n rock]")).toMatchObject({
      type: 'sequence',
      branches: [
        { type: 'join', cond: "rock 'n roll" },
        { type: 'join', cond: "pop 'n rock" },
      ],
    });
    expect(parseActivity("i1 . C alt [the '90s, the '00s] i2 . C").guards).toEqual(["the '90s", "the '00s"]);
    expect(parseActivity("join['a, b]']")).toEqual({ type: 'join', cond: "'a, b]'" });
  });
});
