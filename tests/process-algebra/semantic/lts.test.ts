import { describe, expect, it } from "vitest";
import { parseProgram } from "../../../src/conversion/core/language/parser";
import { compareConversionTraces, enumerateTraces, tracesEquivalent } from "../../../src/conversion/core/semantic/lts";
import { conversionDocumentFromSyntaxAst } from "../../../src/conversion/core/converters/from-syntax-ast";

function program(source: string) {
  const parsed = parseProgram(source);
  if (!parsed.ast) throw new Error(`Could not parse fixture: ${source}`);
  return parsed.ast;
}

describe("bounded common LTS trace semantics", () => {
  it("preserves strict sequencing order", () => {
    expect(enumerateTraces(program("System = i1 . i2")).traces)
      .toEqual([JSON.stringify(["i1", "i2"])]);
  });

  it("enumerates alternatives as separate traces", () => {
    expect(enumerateTraces(program("System = i1 alt i2")).traces)
      .toEqual([JSON.stringify(["i1"]), JSON.stringify(["i2"])]);
  });

  it("enumerates both interleavings for two atomic parallel branches", () => {
    expect(enumerateTraces(program("System = i1 par i2")).traces)
      .toEqual([JSON.stringify(["i1", "i2"]), JSON.stringify(["i2", "i1"])]);
  });

  it("interleaves a multi-step branch with another branch at each interaction", () => {
    expect(enumerateTraces(program("System = (i1 . i2) par i3")).traces)
      .toEqual([
        JSON.stringify(["i1", "i2", "i3"]),
        JSON.stringify(["i1", "i3", "i2"]),
        JSON.stringify(["i3", "i1", "i2"]),
      ]);
  });

  it("distinguishes flow final from activity final", () => {
    expect(tracesEquivalent(program("System = 0"), program("System = ◉")).equivalent)
      .toBe(false);
  });

  it("returns inconclusive for recursive references instead of claiming equivalence", () => {
    const result = enumerateTraces(program("System = ref Loop\nLoop = i1 . ref Loop"));
    expect(result.status).toBe("inconclusive");
    expect(result.reason).toContain("Recursive reference");
  });

  it("allows repeated nonrecursive references after each equation returns", () => {
    expect(enumerateTraces(program("System = ref A . ref A\nA = i1")).traces)
      .toEqual([JSON.stringify(["i1", "i1"])]);
  });

  it("does not add a guard twice when the parser also stores it on the entry interaction", () => {
    const parsed = program("System = i1 alt[g1,g2] i2");
    const result = enumerateTraces(parsed);
    expect(result.status).toBe("complete");
    expect(result.traces).toHaveLength(2);
    expect(result.traces.every((trace) => !trace.includes("guard:g"))).toBe(true);
    expect(compareConversionTraces(conversionDocumentFromSyntaxAst(parsed), parsed).equivalent).toBe(true);
  });

  it("returns inconclusive for weak sequencing without lifeline order data", () => {
    const result = enumerateTraces(program("System = i1 seq i2"));
    expect(result.status).toBe("inconclusive");
    expect(result.reason).toContain("Weak-sequence participant membership is missing");
  });

  it("returns inconclusive for a continuation chain without participant information", () => {
    const result = enumerateTraces(program("System = i1 >> i2"));
    expect(result.status).toBe("inconclusive");
    expect(result.reason).toContain("Continuation-chain participant membership is missing");
  });

  it("uses lifeline membership to enumerate weak-sequence linearizations", () => {
    const weak = program("System = i1 seq i2 seq i3");
    const result = enumerateTraces(weak, undefined, 2048, { i1: ["A"], i2: ["B"], i3: ["A"] });
    expect(result.status).toBe("complete");
    expect(result.traces).toEqual([
      JSON.stringify(["i1", "i2", "i3"]),
      JSON.stringify(["i1", "i3", "i2"]),
      JSON.stringify(["i2", "i1", "i3"]),
    ]);
  });

  it("matches weak sequence to strict order only when participant constraints leave one trace", () => {
    const weak = program("System = i1 seq i2");
    const strict = program("System = i1 . i2");
    expect(tracesEquivalent(weak, strict, undefined, { i1: ["A"], i2: ["A"] }).equivalent).toBe(true);
    expect(tracesEquivalent(weak, strict, undefined, { i1: ["A"], i2: ["B"] }).equivalent).toBe(false);
  });

  it("checks interaction-only continuation chains when participant order is provided", () => {
    const chain = program("System = i1 >> i2");
    const independent = enumerateTraces(chain, undefined, 2048, { i1: ["A"], i2: ["B"] });
    expect(independent.status).toBe("complete");
    expect(independent.traces).toEqual([
      JSON.stringify(["i1", "i2"]),
      JSON.stringify(["i2", "i1"]),
    ]);
    const ordered = enumerateTraces(chain, undefined, 2048, { i1: ["A"], i2: ["A"] });
    expect(ordered.traces).toEqual([JSON.stringify(["i1", "i2"])]);
  });

  it("tracks references locally while a branch interleaves with its sibling", () => {
    const result = enumerateTraces(program("System = ref A par i2\nA = i1 . C"));
    expect(result.status).toBe("complete");
    expect(result.traces).toEqual([
      JSON.stringify(["i1", "C", "i2"]),
      JSON.stringify(["i1", "i2", "C"]),
      JSON.stringify(["i2", "i1", "C"]),
    ]);
  });

  it("does not confuse sibling reference calls with recursion", () => {
    const result = enumerateTraces(program("System = ref A par ref A\nA = i1"));
    expect(result.status).toBe("complete");
    expect(result.traces).toEqual([JSON.stringify(["i1", "i1"])]);
  });

  it("checks unreferenced equations when comparing converted programs", () => {
    expect(tracesEquivalent(
      program("System = i1\nHelper = i2"),
      program("System = i1\nHelper = i3"),
    ).equivalent).toBe(false);
  });

  it("lets a completed parallel branch finish while its sibling continues", () => {
    expect(enumerateTraces(program("System = (i1 . 0) par i2")).traces).toEqual([
      JSON.stringify(["i1", "0", "i2"]),
      JSON.stringify(["i1", "i2", "0"]),
      JSON.stringify(["i2", "i1", "0"]),
    ]);
  });
});
