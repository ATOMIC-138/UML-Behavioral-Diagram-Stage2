import { describe, expect, it } from "vitest";
import { parseProgram } from "../../../src/conversion/core/language/parser";

describe("parser", () => {
  it("parses a valid equation into a structured AST", () => {
    const result = parseProgram("System = i1 . ref A");

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations[0]).toMatchObject({
      kind: "Equation",
      name: "System",
      expression: {
        kind: "Sequence",
        elements: [
          { kind: "Interaction", name: "i1" },
          { kind: "Reference", target: "A" },
        ],
      },
    });
  });

  it("parses multiple equations and leaves reference resolution to validation", () => {
    const result = parseProgram(
      "System = i1 . ref A\nA = (i2 . C) alt (i3 . C)",
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations.map((equation) => equation.name)).toEqual([
      "System",
      "A",
    ]);
  });

  it("applies sequence before parallel and parallel before alternative", () => {
    const result = parseProgram("A = i1 alt i2 par i3 . C");

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations[0].expression).toMatchObject({
      kind: "Alternative",
      branches: [
        { kind: "Interaction", name: "i1" },
        {
          kind: "Parallel",
          branches: [
            { kind: "Interaction", name: "i2" },
            {
              kind: "Sequence",
              elements: [
                { kind: "Interaction", name: "i3" },
                { kind: "Continuation" },
              ],
            },
          ],
        },
      ],
    });
  });

  it("parses fork/join inside a continuation chain", () => {
    const result = parseProgram(
      "System = fork(ref A, ref B) >> join >> ref Done",
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations[0].expression).toMatchObject({
      kind: "ContinuationChain",
      elements: [
        {
          kind: "Fork",
          branches: [
            { kind: "Reference", target: "A" },
            { kind: "Reference", target: "B" },
          ],
        },
        { kind: "Join" },
        { kind: "Reference", target: "Done" },
      ],
    });
  });

  it("reports a fork with fewer than two branches", () => {
    const result = parseProgram("System = fork(ref A)");

    expect(result.ast).toBeNull();
    expect(result.diagnostics[0]).toMatchObject({
      code: "PARSE_EXPECTED_FORK_SEPARATOR",
      equationName: "System",
    });
  });

  it("parses SD weak sequencing separately from strict dot sequencing", () => {
    const result = parseProgram("System = i1 seq i2 . C");

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations[0].expression).toMatchObject({
      kind: "Sequence",
      elements: [
        {
          kind: "WeakSequence",
          interactions: [
            { kind: "Interaction", name: "i1" },
            { kind: "Interaction", name: "i2" },
          ],
        },
        { kind: "Continuation" },
      ],
    });
  });

  it("parses named SMD regions, properties, and orthogonal behavior", () => {
    const result = parseProgram(
      'System = (["Active", defer[pause, stop], invariant[ready && count > 0]]: i1 par i2)',
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations[0].expression).toMatchObject({
      kind: "Region",
      attributes: [
        { kind: "name", value: "Active" },
        { kind: "defer", events: ["pause", "stop"] },
        { kind: "invariant", condition: "ready && count > 0" },
      ],
      expression: { kind: "Parallel" },
    });
  });

  it("parses SMD pseudostate branches", () => {
    const result = parseProgram("System = pseudo(choice: i1 . C, i2 . C)");

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations[0].expression).toMatchObject({
      kind: "Pseudostate",
      pseudostateType: "choice",
      branches: [{ kind: "Sequence" }, { kind: "Sequence" }],
    });
  });

  it("accepts fork and join as SMD pseudostate types", () => {
    const result = parseProgram(
      "ForkPoint = pseudo(fork: i1, i2)\nJoinPoint = pseudo(join: i3)",
    );

    expect(result.diagnostics).toEqual([]);
    expect(
      result.ast?.equations.map((equation) => equation.expression),
    ).toMatchObject([
      { kind: "Pseudostate", pseudostateType: "fork" },
      { kind: "Pseudostate", pseudostateType: "join" },
    ]);
  });

  it("parses neg and assert trace classifications", () => {
    const result = parseProgram(
      "Negative = (neg: bad . C)\nRequired = (assert[authorized]: good . C)",
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations.map((equation) => equation.expression)).toMatchObject([
      {
        kind: "CombinedFragment",
        operator: "neg",
        traceClassification: "negative",
      },
      {
        kind: "CombinedFragment",
        operator: "assert",
        guard: "authorized",
        traceClassification: "asserted",
      },
    ]);
  });

  it("parses AD interruptible regions with explicit handlers", () => {
    const result = parseProgram(
      "System = (interrupt[cancel: cleanup . C, timeout: retry . C]: work . C)",
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations[0].expression).toMatchObject({
      kind: "InterruptRegion",
      handlers: [
        { trigger: "cancel", expression: { kind: "Sequence" } },
        { trigger: "timeout", expression: { kind: "Sequence" } },
      ],
      body: { kind: "Sequence" },
    });
  });

  it("rejects continuation operands in weak sequencing", () => {
    const result = parseProgram("System = i1 seq C");

    expect(result.ast).toBeNull();
    expect(result.diagnostics[0]).toMatchObject({
      code: "PARSE_EXPECTED_WEAK_INTERACTION",
      equationName: "System",
    });
  });

  it("parses basic guard and pre/post wrapper metadata without flattening it", () => {
    const result = parseProgram(
      'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate, smd: Calculating]) strict ©',
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations[0].expression).toMatchObject({
      kind: "Sequence",
      elements: [
        {
          kind: "AugmentedInteraction",
          name: "Calculate",
          metadata: {
            condition: { guard: "i < 3" },
            wrapper: { pre: "i = 0", post: "i++" },
            behavior: { name: "Calculate", smdName: "Calculating" },
          },
        },
        { kind: "Continuation", marker: "©" },
      ],
    });
  });

  it("parses behavior signatures and named behavior references", () => {
    const result = parseProgram(
      "Call = (-, -, behavior[D.h(In: x; Out: y)])\nUse = (-, -, name[Payment], behavior[ref ProcessPayment])",
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations.map((equation) => equation.expression)).toMatchObject([
      {
        kind: "AugmentedInteraction",
        metadata: { behavior: { specification: "D . h ( In : x ; Out : y )" } },
      },
      {
        kind: "AugmentedInteraction",
        metadata: {
          behavior: {
            name: "Payment",
            specification: "ref ProcessPayment",
            reference: "ProcessPayment",
          },
        },
      },
    ]);
  });

  it("distinguishes continuation and terminal markers", () => {
    const result = parseProgram("Continue = C alt ©\nStop = 0 alt ◉");

    expect(result.diagnostics).toEqual([]);
    expect(result.ast?.equations.map((equation) => equation.expression)).toMatchObject([
      {
        kind: "Alternative",
        branches: [
          { kind: "Continuation", marker: "C" },
          { kind: "Continuation", marker: "©" },
        ],
      },
      {
        kind: "Alternative",
        branches: [
          { kind: "Terminal", marker: "0" },
          { kind: "Terminal", marker: "◉" },
        ],
      },
    ]);
  });

  it("reports a missing operand after an operator", () => {
    const result = parseProgram("A = i1 alt");

    expect(result.ast).toBeNull();
    expect(result.diagnostics[0]).toMatchObject({
      code: "PARSE_MISSING_OPERAND",
      equationName: "A",
      span: { start: { line: 1, column: 11 } },
    });
    expect(result.diagnostics[0].message).toContain("after 'alt'");
  });

  it("reports an unclosed parenthesized expression", () => {
    const result = parseProgram("A = (i1 . C");

    expect(result.ast).toBeNull();
    expect(result.diagnostics[0]).toMatchObject({
      code: "PARSE_EXPECTED_RIGHT_PAREN",
      equationName: "A",
    });
  });

  it("reports the equation and location when an expression is missing", () => {
    const result = parseProgram("A =\nB = i2");

    expect(result.ast).toBeNull();
    expect(result.diagnostics[0]).toMatchObject({
      code: "PARSE_EXPECTED_EXPRESSION",
      equationName: "A",
      span: { start: { line: 1, column: 4 } },
    });
  });
});
