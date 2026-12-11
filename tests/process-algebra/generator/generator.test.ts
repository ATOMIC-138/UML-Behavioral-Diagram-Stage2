import { describe, expect, it } from "vitest";
import { SEMANTIC_DIAGNOSTIC_CODES } from "../../../src/conversion/core/diagnostics";
import {
  generateAndVerifyProgram,
  generateExpression,
  generateProgram,
} from "../../../src/conversion/core/generator";
import { parseProgram } from "../../../src/conversion/core/language/parser";
import { analyzeProgram } from "../../../src/conversion/core/semantic";

function roundTripSource(source: string) {
  const parsed = parseProgram(source);
  expect(parsed.diagnostics).toEqual([]);
  expect(parsed.ast).not.toBeNull();

  const semantic = analyzeProgram(parsed.ast!);
  return generateAndVerifyProgram(semantic);
}

describe("equation generator", () => {
  it("inserts parentheses only where precedence requires them", () => {
    const cases: Array<[string, string]> = [
      ["System = i1 alt i2 par i3 . C", "System = i1 alt i2 par i3 . C"],
      ["System = (i1 alt i2) . i3", "System = (i1 alt i2) . i3"],
      ["System = (i1 par i2) . i3", "System = (i1 par i2) . i3"],
      ["System = (i1 alt i2) par i3", "System = (i1 alt i2) par i3"],
      ["System = ((i1 . i2)) par i3", "System = i1 . i2 par i3"],
      [
        "System = (ref A par ref B) >> ref Done",
        "System = ref A par ref B >> ref Done",
      ],
      [
        "System = fork(ref A, ref B) >> join >> ref Done",
        "System = fork(ref A, ref B) >> join >> ref Done",
      ],
      [
        'System = (["Nested"]: i1 strict 0)',
        'System = (["Nested"]: i1 . 0)',
      ],
      [
        'System = (guard[x > 0], pre["x = 0"] post["x++"], name[Work]) . ◉',
        'System = (guard[x > 0], pre["x = 0"] post["x++"], name[Work]) . ◉',
      ],
    ];

    for (const [input, expected] of cases) {
      const parsed = parseProgram(input);
      expect(parsed.diagnostics).toEqual([]);
      const semantic = analyzeProgram(parsed.ast!);
      expect(generateProgram(semantic)).toBe(expected);
    }
  });

  it("generates nested alt, par, and sequence expressions and re-parses cleanly", () => {
    const verified = roundTripSource(
      "System = (i1 . (ref A alt i2)) par ref B\nA = (i3 . C) alt (i4 . C)\nB = i5 . ref B",
    );

    expect(verified.reparsed).toBe(true);
    expect(verified.diagnostics).toEqual([]);
    expect(verified.text).toBe(
      "System = i1 . (ref A alt i2) par ref B\nA = i3 . C alt i4 . C\nB = i5 . ref B",
    );
    expect(verified.ast?.equations.map((eq) => eq.name)).toEqual([
      "System",
      "A",
      "B",
    ]);
  });

  it("formats standalone expressions directly from Semantic IR nodes", () => {
    const exprText = generateExpression({
      kind: "sequence",
      elements: [
        {
          kind: "alternative",
          branches: [
            { kind: "interaction", name: "a" },
            { kind: "interaction", name: "b" },
          ],
        },
        { kind: "reference", target: "Next" },
      ],
    });

    expect(exprText).toBe("(a alt b) . ref Next");
  });

  it("reports extension nodes cleanly during verified generation", () => {
    const result = generateAndVerifyProgram({
      equations: [
        {
          name: "System",
          expression: {
            kind: "extension",
            construct: "interruptible_region",
            sourceForm: "AD",
          },
        },
      ],
    });

    expect(result.reparsed).toBe(false);
    expect(result.text).toBeNull();
    expect(result.diagnostics[0]).toMatchObject({
      code: SEMANTIC_DIAGNOSTIC_CODES.unsupportedExtension,
      severity: "error",
    });
  });
});
