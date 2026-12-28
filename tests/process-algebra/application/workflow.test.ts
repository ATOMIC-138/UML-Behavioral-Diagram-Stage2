import { describe, expect, it } from "vitest";
import {
  analyzeSource,
  convertSource,
  getConversionTargets,
} from "../../../src/conversion/core/application/workflow";
import { SEMANTIC_DIAGNOSTIC_CODES } from "../../../src/conversion/core/diagnostics";

const DIRECTED_PAIRS = [
  ["SMD", "AD"],
  ["AD", "SMD"],
  ["SMD", "SD"],
  ["SD", "SMD"],
  ["AD", "SD"],
  ["SD", "AD"],
] as const;

describe("application workflow", () => {
  it.each([
    ["SD", ["SMD", "AD"]],
    ["SMD", ["SD", "AD"]],
    ["AD", ["SD", "SMD"]],
  ] as const)("offers Convert To choices from %s", (source, targets) => {
    expect(getConversionTargets(source)).toEqual(targets);
  });

  it("uses the semantic provider to report completeness and references", () => {
    const result = analyzeSource("System = ref Missing");

    expect(result.syntaxValid).toBe(true);
    expect(result.status).toBe("valid_incomplete");
    expect(result.diagnostics[0]).toMatchObject({
      code: SEMANTIC_DIAGNOSTIC_CODES.undefinedReference,
      severity: "warning",
    });
  });

  it("reports referenced sub-equation continuations as resolved", () => {
    const result = analyzeSource("System = ref A\nA = i1 . C");

    expect(result.status).toBe("valid_complete");
    expect(result.diagnostics).toEqual([]);
  });

  it("reports an unreferenced equation continuation as unresolved", () => {
    const result = analyzeSource("System = i1\nUnused = i2 . C");

    expect(result.status).toBe("valid_incomplete");
    expect(result.diagnostics[0]).toMatchObject({
      code: SEMANTIC_DIAGNOSTIC_CODES.unresolvedContinuation,
      severity: "warning",
      equationName: "Unused",
    });
  });

  it("surfaces location-aware syntax errors and does not convert malformed input", () => {
    const analysis = analyzeSource("System = i1 .");
    const conversion = convertSource("System = i1 .", "SD", "AD");

    expect(analysis.status).toBe("syntax_error");
    expect(analysis.diagnostics[0]).toMatchObject({
      code: "PARSE_MISSING_OPERAND",
      equationName: "System",
      span: { start: { line: 1 } },
    });
    expect(conversion.status).toBe("syntax_error");
    expect(conversion.output).toBeNull();
    expect(conversion.reparsed).toBe(false);
  });

  it("converts with the default semantic provider and preserves incomplete input", () => {
    const result = convertSource("System = i1 . ref Next", "SD", "SMD");

    expect(result.output).toBe("System = i1 . ref Next");
    expect(result.reparsed).toBe(true);
    expect(result.status).toBe("success_with_warnings");
    expect(result.diagnostics.map(({ code }) => code)).toEqual([
      SEMANTIC_DIAGNOSTIC_CODES.undefinedReference,
      "CONVERSION_INCOMPLETE_SOURCE",
      "CONVERSION_UNRESOLVED_REFERENCE",
      "CONVERSION_BEHAVIOR_UNVERIFIED",
    ]);
    expect(result.behaviorEquivalence).toBe("inconclusive");
  });

  it.each([
    ["direct tail recursion", "System = i1 . ref System"],
    ["mutual tail recursion", "System = i1 . ref Next\nNext = i2 . ref System"],
  ])("coinductively verifies structurally preserved %s", (_label, source) => {
    const result = convertSource(source, "SMD", "SD");
    expect(result.output).not.toBeNull();
    expect(result.behaviorEquivalence).toBe("equivalent");
    expect(result.diagnostics.map(({ code }) => code)).not.toContain("CONVERSION_BEHAVIOR_UNVERIFIED");
  });

  it("keeps recursive conversions with alternative semantics inconclusive", () => {
    const result = convertSource("System = (i1 alt i2) . ref System", "SMD", "SD");
    expect(result.output).not.toBeNull();
    expect(result.behaviorEquivalence).toBe("inconclusive");
  });

  it("coinductively verifies recursive alternatives when every converted branch retains an explicit guard", () => {
    const source = "System = (guard[x], -, behavior[i1]) alt (guard[!x], -, behavior[i2]) . ref System";
    const result = convertSource(source, "SMD", "SD");
    expect(result.output).not.toBeNull();
    expect(result.behaviorEquivalence).toBe("equivalent");
  });

  it.each([
    ["alternative", "System = (i1 alt i2) . ref System", "SMD"],
    ["parallel", "System = i1 par ref System", "SMD"],
    ["continuation chain", "System = i1 >> ref System", "SMD"],
    ["activity fork/join", "System = fork(i1, ref System) >> join", "AD"],
  ] as const)("coinductively verifies structurally preserved same-form recursive %s", (_label, source, form) => {
    const result = convertSource(source, form, form);
    expect(result.output).not.toBeNull();
    expect(result.behaviorEquivalence).toBe("equivalent");
  });

  it("uses target-specific synchronized-parallel rules in the real workflow", () => {
    const source =
      "System = (ref A par ref B) >> ref Done\nA = i1 >> C\nB = i2 >> C\nDone = i3";

    const smd = convertSource(source, "SMD", "SMD");
    const ad = convertSource(source, "SMD", "AD");

    expect(smd.status).toBe("success");
    expect(ad.status).toBe("success");
    expect(smd.output).toContain("System = (ref A par ref B) >> ref Done");
    expect(ad.output).toContain(
      "System = fork(ref A, ref B) >> join >> ref Done",
    );
    expect(ad.appliedRules).toContain(
      "assignment.parallel.to-ad.fork-join",
    );
    expect(smd.reparsed).toBe(true);
    expect(ad.reparsed).toBe(true);
  });

  it.each([
    ["SMD", "AD", "System = (i1 . C) par (i2 . C)"],
    ["SD", "AD", "System = (i1 . C) par (i2 . C)"],
    ["AD", "SMD", "System = fork(i1 . C, i2 . C) >> join"],
    ["AD", "SD", "System = fork(i1 . C, i2 . C) >> join"],
  ] as const)("trace-checks closed parallel synchronization from %s to %s", (sourceForm, targetForm, source) => {
    const result = convertSource(source, sourceForm, targetForm);
    expect(result.output).not.toBeNull();
    expect(result.behaviorEquivalence).toBe("equivalent");
  });

  it("lowers the supported AD default fork/join pattern through the real workflow", () => {
    const source =
      "System = fork(ref A, ref B) >> join >> ref Done\nA = i1 >> C\nB = i2 >> C\nDone = i3";

    const smd = convertSource(source, "AD", "SMD");

    expect(smd.status).toBe("success");
    expect(smd.output).toContain("System = (ref A par ref B) >> ref Done");
    expect(smd.appliedRules).toContain(
      "assignment.ad-fork-join.to-smd.orthogonal-completion",
    );
    expect(smd.reparsed).toBe(true);
  });

  it.each(DIRECTED_PAIRS)(
    "preserves a three-interaction strict sequence from %s to %s",
    (source, target) => {
      const result = convertSource(
        "System = i1 strict i2 strict i3",
        source,
        target,
      );

      expect(result.output).toBe("System = i1 . i2 . i3");
      expect(result.reparsed).toBe(true);
    },
  );

  it.each(DIRECTED_PAIRS)(
    "preserves guarded alternatives and explicit optional bypass from %s to %s",
    (source, target) => {
      const guarded = convertSource(
        "System = (guard[x > 0], -, name[Positive]) alt (guard[x <= 0], -, name[Other])",
        source,
        target,
      );
      const optional = convertSource(
        "System = (i1 . C) alt C",
        source,
        target,
      );

      expect(guarded.output).toContain("guard[x > 0]");
      expect(guarded.output).toContain("guard[x <= 0]");
      expect(guarded.reparsed).toBe(true);
      expect(optional.output).toBe("System = (i1 . C) alt C");
      expect(optional.reparsed).toBe(true);
    },
  );

  it.each(DIRECTED_PAIRS)(
    "preserves named references and simple hierarchy from %s to %s",
    (source, target) => {
      const result = convertSource(
        'System = (["Checkout"]: ref Payment >> i3)\nPayment = i1 >> i2',
        source,
        target,
      );

      expect(result.output).toBe(
        'System = (["Checkout"]: ref Payment >> i3)\nPayment = i1 >> i2',
      );
      expect(result.reparsed).toBe(true);
    },
  );

  it.each(DIRECTED_PAIRS)(
    "preserves continuation and terminal identity from %s to %s",
    (source, target) => {
      const result = convertSource(
        "System = (i1 . C) alt (i2 . ©) alt 0 alt ◉",
        source,
        target,
      );

      expect(result.output).toBe(
        "System = (i1 . C) alt (i2 . ©) alt 0 alt ◉",
      );
      expect(result.reparsed).toBe(true);
    },
  );

  it.each([
    ["SMD", "AD"],
    ["AD", "SMD"],
  ] as const)(
    "preserves basic guard and wrapper code from %s to %s",
    (source, target) => {
      const result = convertSource(
        'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate])',
        source,
        target,
      );

      expect(result.output).toBe(
        'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate])',
      );
      expect(result.reparsed).toBe(true);
    },
  );

  it("round-trips the supported subset without losing structured information", () => {
    const source =
      'System = (["Nested"]: (guard[ready], pre["count = 0"] post["count++"], name[Work]) >> ref Done)\nDone = finish . 0';
    const ad = convertSource(source, "SMD", "AD");
    expect(ad.output).not.toBeNull();

    const smd = convertSource(ad.output!, "AD", "SMD");
    expect(smd.output).toBe(ad.output);
    expect(smd.reparsed).toBe(true);
  });

  const parallel = "System = ((i1 . C) par (i2 . C)) >> (i3 . C)";
  const forkJoin = "System = fork(i1 . C, i2 . C) >> join >> (i3 . C)";

  it.each(DIRECTED_PAIRS)(
    "converts closed parallel with one shared continuation from %s to %s",
    (source, target) => {
      const result = convertSource(source === "AD" ? forkJoin : parallel, source, target);

      expect(result.output).toBe(target === "AD" ? forkJoin : parallel);
      expect(result.reparsed).toBe(true);
      if (source === "AD" && target === "SD") {
        expect(result.appliedRules).toContain("assignment.ad-fork-join.to-sd.parallel-fragment");
      }
    },
  );

  it.each(["SD", "SMD"] as const)("round-trips closed parallel from %s via AD", (source) => {
    const ad = convertSource(parallel, source, "AD");
    const roundTrip = convertSource(ad.output!, "AD", source);

    expect(roundTrip.output).toBe(parallel);
    expect(roundTrip.reparsed).toBe(true);
  });

  it.each([
    ["unterminated branch", "System = (i1 par (i2 . C)) >> i3"],
    ["terminal branch", "System = ((i1 . 0) par (i2 . C)) >> i3"],
    ["missing reference", "System = (ref Missing par (i2 . C)) >> i3"],
    ["recursive reference", "System = (ref Loop par (i2 . C)) >> i3\nLoop = i1 . ref Loop"],
    ["recursive behavior reference", "System = (((-, -, behavior[ref Loop]) . C) par (i2 . C)) >> i3\nLoop = (-, -, behavior[ref Loop]) . C"],
    ["nested parallel", "System = (((i1 . C) par (i2 . C)) par (i3 . C)) >> i4"],
  ])("rejects an unsupported AD synchronization with a %s", (_name, input) => {
    const result = convertSource(input, "SD", "AD");

    expect(result.status).toBe("unsupported");
    expect(result.output).toBeNull();
    expect(result.diagnostics.map(({ code }) => code)).toContain(
      "CONVERSION_PARALLEL_REQUIRES_CLOSED_BRANCHES",
    );
  });

  it("rejects an AD fork with a terminal branch even when joined", () => {
    const result = convertSource("System = fork(i1 . 0, i2 . C) >> join >> i3", "AD", "SD");

    expect(result.status).toBe("unsupported");
    expect(result.output).toBeNull();
    expect(result.diagnostics.map(({ code }) => code)).toContain(
      "CONVERSION_PARALLEL_REQUIRES_CLOSED_BRANCHES",
    );
  });

  it("rejects an AD join without its adjacent fork", () => {
    const result = convertSource("System = join >> i3", "AD", "SD");

    expect(result.status).toBe("unsupported");
    expect(result.diagnostics.map(({ code }) => code)).toContain(
      "CONVERSION_JOIN_REQUIRES_ADJACENT_FORK",
    );
  });
});
