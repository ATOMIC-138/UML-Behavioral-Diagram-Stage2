import { describe, expect, it } from "vitest";
import { convertSource } from "../../../src/conversion/core/application/workflow";
import { SEMANTIC_DIAGNOSTIC_CODES } from "../../../src/conversion/core/diagnostics";
import type { ProgramNode } from "../../../src/conversion/core/language/ast";
import { parseProgram } from "../../../src/conversion/core/language/parser";
import {
  analyzeProgram,
  provideConversionDocument,
  toConversionDocument,
} from "../../../src/conversion/core/semantic";

function mustParse(source: string) {
  const parsed = parseProgram(source);
  expect(parsed.diagnostics).toEqual([]);
  expect(parsed.ast).not.toBeNull();
  return parsed.ast!;
}

describe("semantic analyzer", () => {
  it("marks a valid single equation as valid_complete", () => {
    const result = analyzeProgram(mustParse("System = i1 . i2"));

    expect(result.status).toBe("valid_complete");
    expect(result.completeness).toBe("complete");
    expect(result.entryEquation).toBe("System");
    expect(result.diagnostics).toEqual([]);
    expect(result.referenceTable.unresolvedTargets).toEqual([]);
  });

  it("resolves multiple referenced equations and continuation in referenced sub-equations", () => {
    const result = analyzeProgram(
      mustParse("System = i1 . ref A\nA = (i2 . C) alt (i3 . C)"),
    );

    expect(result.status).toBe("valid_complete");
    expect(result.completeness).toBe("complete");
    expect(result.diagnostics).toEqual([]);
    expect(result.referenceTable.references).toMatchObject([
      { target: "A", fromEquation: "System", defined: true },
    ]);

    const subEquation = result.referenceTable.definitions["A"];
    expect(subEquation.expression).toMatchObject({
      kind: "alternative",
      branches: [
        {
          kind: "sequence",
          elements: [
            { kind: "interaction", name: "i2" },
            { kind: "continuation", resolution: "resolved" },
          ],
        },
        {
          kind: "sequence",
          elements: [
            { kind: "interaction", name: "i3" },
            { kind: "continuation", resolution: "resolved" },
          ],
        },
      ],
    });
  });

  it("reports an undefined reference as a completeness warning", () => {
    const result = analyzeProgram(mustParse("System = i1 . ref Missing"));

    expect(result.status).toBe("valid_incomplete");
    expect(result.completeness).toBe("incomplete");
    expect(result.referenceTable.unresolvedTargets).toEqual(["Missing"]);
    expect(result.referenceTable.references).toMatchObject([
      { target: "Missing", fromEquation: "System", defined: false },
    ]);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({
      code: SEMANTIC_DIAGNOSTIC_CODES.undefinedReference,
      severity: "warning",
      equationName: "System",
      span: { start: { line: 1, column: 19 } },
    });
  });

  it("treats the final entry continuation as normal end and reports unreferenced continuations", () => {
    const topLevel = analyzeProgram(mustParse("System = i1 . C"));
    expect(topLevel.status).toBe("valid_complete");
    expect(topLevel.diagnostics).toEqual([]);
    expect(topLevel.equations[0].expression).toMatchObject({
      kind: "sequence",
      elements: [
        { kind: "interaction", name: "i1" },
        { kind: "continuation", resolution: "resolved" },
      ],
    });

    const unreferenced = analyzeProgram(mustParse("System = i1\nUnused = i2 . C"));
    expect(unreferenced.status).toBe("valid_incomplete");
    expect(unreferenced.diagnostics[0]).toMatchObject({
      code: SEMANTIC_DIAGNOSTIC_CODES.unresolvedContinuation,
      severity: "warning",
      equationName: "Unused",
    });
  });

  it("uses the source continuation marker in the unresolved continuation warning", () => {
    const copyright = analyzeProgram(mustParse("System = i1\nUnused = i2 . ©"));
    expect(copyright.diagnostics).toHaveLength(1);
    expect(copyright.diagnostics[0]).toMatchObject({
      code: SEMANTIC_DIAGNOSTIC_CODES.unresolvedContinuation,
      equationName: "Unused",
    });
    expect(copyright.diagnostics[0].message).toContain("Continuation '©'");
    expect(copyright.diagnostics[0].message).not.toContain("'C'");

    const plain = analyzeProgram(mustParse("System = i1\nUnused = i2 . C"));
    expect(plain.diagnostics[0].message).toContain("Continuation 'C'");
  });

  it("treats behavior[ref X] as a reference for the table, completeness and caller tracking", () => {
    const result = analyzeProgram(
      mustParse("System = (-, -, name[Pay], behavior[ref A])\nA = i1 . C"),
    );

    expect(result.status).toBe("valid_complete");
    expect(result.completeness).toBe("complete");
    expect(result.diagnostics).toEqual([]);
    expect(result.referenceTable.references).toMatchObject([
      { target: "A", fromEquation: "System", defined: true },
    ]);
    expect(result.referenceTable.definitions["A"].expression).toMatchObject({
      kind: "sequence",
      elements: [
        { kind: "interaction", name: "i1" },
        { kind: "continuation", marker: "C", resolution: "resolved" },
      ],
    });
    expect(result.equations[0].expression).toMatchObject({
      kind: "interaction",
      name: "Pay",
      metadata: { behavior: { reference: "A" } },
    });
  });

  it("reports an undefined behavior[ref X] target as incomplete", () => {
    const result = analyzeProgram(
      mustParse("System = (-, -, behavior[ref Missing])"),
    );

    expect(result.status).toBe("valid_incomplete");
    expect(result.referenceTable.unresolvedTargets).toEqual(["Missing"]);
    expect(result.referenceTable.references).toMatchObject([
      { target: "Missing", fromEquation: "System", defined: false },
    ]);
    expect(result.diagnostics).toMatchObject([
      {
        code: SEMANTIC_DIAGNOSTIC_CODES.undefinedReference,
        severity: "warning",
        equationName: "System",
      },
    ]);
  });

  it("detects recursion through behavior[ref X]", () => {
    const result = analyzeProgram(
      mustParse("System = ref A\nA = i1 . (-, -, behavior[ref B])\nB = i2 . ref A"),
    );

    expect(result.status).toBe("valid_complete");
    expect(result.recursion.recursiveEquations).toEqual(["A", "B"]);
    expect(result.recursion.cycles).toEqual([["A", "B", "A"]]);
  });

  it("handles direct and mutual recursive references safely", () => {
    const direct = analyzeProgram(mustParse("System = i1 . ref System"));
    expect(direct.status).toBe("valid_complete");
    expect(direct.recursion.recursiveEquations).toEqual(["System"]);
    expect(direct.recursion.cycles).toEqual([["System", "System"]]);
    expect(direct.diagnostics).toMatchObject([
      {
        code: SEMANTIC_DIAGNOSTIC_CODES.recursiveReference,
        severity: "information",
      },
    ]);

    const mutual = analyzeProgram(
      mustParse("System = ref A\nA = i1 . ref B\nB = i2 . ref A"),
    );
    expect(mutual.status).toBe("valid_complete");
    expect(mutual.recursion.recursiveEquations).toEqual(["A", "B"]);
    expect(mutual.recursion.cycles).toEqual([["A", "B", "A"]]);
  });

  it("reports duplicate equation definitions as semantic errors", () => {
    const result = analyzeProgram(mustParse("A = i1\nA = i2"));

    expect(result.status).toBe("valid_incomplete");
    expect(result.diagnostics).toMatchObject([
      {
        code: SEMANTIC_DIAGNOSTIC_CODES.duplicateEquation,
        severity: "error",
        equationName: "A",
        span: { start: { line: 2, column: 1 } },
      },
    ]);
  });

  it("stores Object.prototype-colliding equation names safely in the reference table", () => {
    const dummySpan = {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 2, offset: 1 },
    };
    const program: ProgramNode = {
      kind: "Program",
      span: dummySpan,
      equations: [
        {
          kind: "Equation",
          name: "System",
          nameSpan: dummySpan,
          span: dummySpan,
          expression: {
            kind: "Sequence",
            span: dummySpan,
            elements: [
              {
                kind: "Reference",
                target: "constructor",
                targetSpan: dummySpan,
                span: dummySpan,
              },
              {
                kind: "Reference",
                target: "toString",
                targetSpan: dummySpan,
                span: dummySpan,
              },
              {
                kind: "Reference",
                target: "__proto__",
                targetSpan: dummySpan,
                span: dummySpan,
              },
            ],
          },
        },
        ...(["constructor", "toString", "__proto__"] as const).map((name) => ({
          kind: "Equation" as const,
          name,
          nameSpan: dummySpan,
          span: dummySpan,
          expression: {
            kind: "Sequence" as const,
            span: dummySpan,
            elements: [
              { kind: "Interaction" as const, name: "i1", span: dummySpan },
              { kind: "Continuation" as const, span: dummySpan },
            ],
          },
        })),
      ],
    };

    const result = analyzeProgram(program);

    expect(result.status).toBe("valid_complete");
    expect(result.diagnostics).toEqual([]);
    for (const name of ["System", "constructor", "toString", "__proto__"]) {
      expect(Object.hasOwn(result.referenceTable.definitions, name)).toBe(true);
      expect(result.referenceTable.definitions[name]?.name).toBe(name);
    }
    expect("valueOf" in result.referenceTable.definitions).toBe(false);
  });

  it("adapts Semantic IR to Member C's ConversionDocument contract", () => {
    const completeDoc = toConversionDocument(
      analyzeProgram(mustParse("System = i1 . ref A\nA = i2 . C")),
    );
    expect(completeDoc.completeness).toBe("complete");
    expect(completeDoc.diagnostics).toEqual([]);

    const completeConversion = convertSource(
      "System = i1 . ref A\nA = i2 . C",
      "SD",
      "AD",
      provideConversionDocument,
    );
    expect(completeConversion.status).toBe("success");
    expect(completeConversion.output).toBe("System = i1 . ref A\nA = i2 . C");
    expect(completeConversion.reparsed).toBe(true);

    const incompleteConversion = convertSource(
      "System = ref Missing . C",
      "AD",
      "SMD",
      provideConversionDocument,
    );
    expect(incompleteConversion.status).toBe("success_with_warnings");
    expect(incompleteConversion.output).toBe("System = ref Missing . C");
    expect(incompleteConversion.reparsed).toBe(true);
    expect(incompleteConversion.diagnostics.map(({ code }) => code)).toContain(
      "CONVERSION_UNRESOLVED_REFERENCE",
    );
    // The final C of the entry equation is a normal end, so only the missing
    // reference makes this conversion incomplete.
    expect(incompleteConversion.diagnostics.map(({ code }) => code)).not.toContain(
      "CONVERSION_UNRESOLVED_CONTINUATION",
    );
  });

  it("preserves specialized syntax as typed extension payloads", () => {
    const semantic = analyzeProgram(
      mustParse(
        'System = (["Active"]: i1 seq i2 par pseudo(choice: (neg: bad), (assert[ok]: good)))',
      ),
    );
    const document = toConversionDocument(semantic);

    expect(document.equations[0].expression).toMatchObject({
      kind: "region",
      attributes: [{ kind: "name", value: "Active" }],
      expression: {
        kind: "parallel",
        branches: [
          {
            kind: "extension",
            construct: "weak_sequence",
            sourceForm: "SD",
          },
          {
            kind: "extension",
            construct: "pseudostate",
            sourceForm: "SMD",
            payload: {
              branches: [
                {
                  kind: "extension",
                  construct: "combined_fragment",
                  payload: { traceClassification: "negative" },
                },
                {
                  kind: "extension",
                  construct: "combined_fragment",
                  payload: { traceClassification: "asserted", guard: "ok" },
                },
              ],
            },
          },
        ],
      },
    });
  });

  it("preserves AD interrupt handlers and body in the adapter contract", () => {
    const document = toConversionDocument(
      analyzeProgram(
        mustParse("System = (interrupt[cancel: cleanup]: work)"),
      ),
    );

    expect(document.equations[0].expression).toMatchObject({
      kind: "extension",
      construct: "interrupt_region",
      sourceForm: "AD",
      payload: {
        construct: "interrupt_region",
        handlers: [
          {
            trigger: "cancel",
            expression: { kind: "interaction", name: "cleanup" },
          },
        ],
        body: { kind: "interaction", name: "work" },
      },
    });
  });

  it("preserves augmented interaction metadata and terminal identity", () => {
    const document = toConversionDocument(
      analyzeProgram(
        mustParse(
          'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate]) . 0',
        ),
      ),
    );

    expect(document.equations[0].expression).toMatchObject({
      kind: "sequence",
      elements: [
        {
          kind: "interaction",
          name: "Calculate",
          metadata: {
            condition: { guard: "i < 3" },
            wrapper: { pre: "i = 0", post: "i++" },
          },
        },
        { kind: "terminal", marker: "0" },
      ],
    });
  });
});
