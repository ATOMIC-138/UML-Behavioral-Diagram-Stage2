import { describe, expect, it } from "vitest";
import { lex } from "../../../src/conversion/core/language/lexer";
import { TOKEN_TYPES } from "../../../src/conversion/core/language/token-types";

describe("lexer", () => {
  it("recognizes the initial language tokens", () => {
    const result = lex("System = (i1 . ref A) alt i2 par C");

    expect(result.diagnostics).toEqual([]);
    expect(result.tokens.map(({ type, lexeme }) => [type, lexeme])).toEqual([
      [TOKEN_TYPES.identifier, "System"],
      [TOKEN_TYPES.equals, "="],
      [TOKEN_TYPES.leftParen, "("],
      [TOKEN_TYPES.identifier, "i1"],
      [TOKEN_TYPES.dot, "."],
      [TOKEN_TYPES.ref, "ref"],
      [TOKEN_TYPES.identifier, "A"],
      [TOKEN_TYPES.rightParen, ")"],
      [TOKEN_TYPES.alt, "alt"],
      [TOKEN_TYPES.identifier, "i2"],
      [TOKEN_TYPES.par, "par"],
      [TOKEN_TYPES.identifier, "C"],
      [TOKEN_TYPES.eof, ""],
    ]);
  });

  it("tracks one-based line and column positions across CRLF input", () => {
    const result = lex("A = i1\r\nB = ref A");
    const secondEquationName = result.tokens.find(
      (token) => token.lexeme === "B",
    );

    expect(secondEquationName?.span.start).toEqual({
      offset: 8,
      line: 2,
      column: 1,
    });
  });

  it("recognizes continuation chains and fork/join punctuation", () => {
    const result = lex("System = fork(ref A, ref B) >> join");

    expect(result.diagnostics).toEqual([]);
    expect(result.tokens.map(({ type, lexeme }) => [type, lexeme])).toEqual([
      [TOKEN_TYPES.identifier, "System"],
      [TOKEN_TYPES.equals, "="],
      [TOKEN_TYPES.fork, "fork"],
      [TOKEN_TYPES.leftParen, "("],
      [TOKEN_TYPES.ref, "ref"],
      [TOKEN_TYPES.identifier, "A"],
      [TOKEN_TYPES.comma, ","],
      [TOKEN_TYPES.ref, "ref"],
      [TOKEN_TYPES.identifier, "B"],
      [TOKEN_TYPES.rightParen, ")"],
      [TOKEN_TYPES.continuationChain, ">>"],
      [TOKEN_TYPES.join, "join"],
      [TOKEN_TYPES.eof, ""],
    ]);
  });

  it("treats Object.prototype property names as identifiers", () => {
    const result = lex("constructor = toString . ref __proto__");

    expect(result.diagnostics).toEqual([]);
    expect(result.tokens.map(({ type, lexeme }) => [type, lexeme])).toEqual([
      [TOKEN_TYPES.identifier, "constructor"],
      [TOKEN_TYPES.equals, "="],
      [TOKEN_TYPES.identifier, "toString"],
      [TOKEN_TYPES.dot, "."],
      [TOKEN_TYPES.ref, "ref"],
      [TOKEN_TYPES.identifier, "__proto__"],
      [TOKEN_TYPES.eof, ""],
    ]);
  });

  it("recognizes specialized region, fragment, pseudostate, and weak-sequence tokens", () => {
    const result = lex(
      'A = (["Active", invariant[ready && count > 0]]: i1 seq i2 par pseudo(choice: i3, i4))',
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.tokens.map((token) => token.type)).toContain(
      TOKEN_TYPES.stringLiteral,
    );
    expect(result.tokens.map((token) => token.type)).toContain(
      TOKEN_TYPES.invariant,
    );
    expect(result.tokens.map((token) => token.type)).toContain(TOKEN_TYPES.seq);
    expect(result.tokens.map((token) => token.type)).toContain(
      TOKEN_TYPES.pseudo,
    );
    expect(result.tokens.map((token) => token.lexeme)).toContain("&&");
  });

  it("reports an unterminated quoted region name", () => {
    const result = lex('A = (["Active]: i1)');

    expect(result.diagnostics[0]).toMatchObject({
      code: "LEX_UNTERMINATED_STRING",
      severity: "error",
    });
  });

  it("recognizes assignment-scoped augmented interactions and terminal markers", () => {
    const result = lex(
      'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate]) strict ©\nStop = ◉',
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.tokens.map(({ type }) => type)).toEqual(
      expect.arrayContaining([
        TOKEN_TYPES.guard,
        TOKEN_TYPES.pre,
        TOKEN_TYPES.post,
        TOKEN_TYPES.name,
        TOKEN_TYPES.strict,
        TOKEN_TYPES.continuationSymbol,
        TOKEN_TYPES.terminal,
      ]),
    );
  });

  it("reports unexpected characters without hiding their location", () => {
    const result = lex("A = i1 @ C");

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({
      code: "LEX_UNEXPECTED_CHARACTER",
      severity: "error",
      span: { start: { line: 1, column: 8 } },
    });
  });
});
