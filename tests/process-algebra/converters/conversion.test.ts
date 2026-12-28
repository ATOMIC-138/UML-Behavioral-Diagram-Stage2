import { describe, expect, it } from "vitest";
import { convertDocument } from "../../../src/conversion/core/converters/convert";
import {
  CAPABILITY_MATRIX,
  type CapabilityConstruct,
} from "../../../src/conversion/core/converters/capabilities";
import type { ConversionDocument } from "../../../src/conversion/core/converters/conversion-model";
import { conversionDocumentFromSyntaxAst } from "../../../src/conversion/core/converters/from-syntax-ast";
import { CONVERSION_RULES } from "../../../src/conversion/core/converters/rules";
import { parseProgram } from "../../../src/conversion/core/language/parser";
import { DIAGRAM_TYPES } from "../../../src/conversion/core/shared/types";

describe("conversion rules", () => {
  it("reports common-LTS equivalence for a supported behavior-preserving conversion", () => {
    const result = convertDocument({
      completeness: "complete",
      equations: [{ name: "System", expression: { kind: "sequence", elements: [
        { kind: "interaction", name: "i1" },
        { kind: "interaction", name: "i2" },
      ] } }],
    }, { source: "SMD", target: "SMD" });
    expect(result.behaviorEquivalence).toBe("equivalent");
    expect(result.diagnostics.map(({ code }) => code)).not.toContain("CONVERSION_BEHAVIOR_UNVERIFIED");
  });

  it("preserves SD weak sequencing and checks its participant-constrained traces", () => {
    const parsed = parseProgram("System = i1 seq i2");
    expect(parsed.ast).not.toBeNull();
    const base = conversionDocumentFromSyntaxAst(parsed.ast!);
    const result = convertDocument({
      ...base,
      interactionParticipants: { i1: ["Client"], i2: ["Client"] },
    }, { source: "SD", target: "SD" });
    expect(result.output).toBe("System = i1 seq i2");
    expect(result.appliedRules).toContain("sd.weak-sequence.preserve");
    expect(result.behaviorEquivalence).toBe("equivalent");

    const withoutParticipants = convertDocument(base, { source: "SD", target: "SD" });
    expect(withoutParticipants.status).toBe("success");
    expect(withoutParticipants.behaviorEquivalence).toBe("equivalent");
    expect(withoutParticipants.diagnostics.map(({ code }) => code)).not.toContain("CONVERSION_BEHAVIOR_UNVERIFIED");
  });

  it("linearizes SD weak sequence into equivalent target alternatives when participants are known", () => {
    const parsed = parseProgram("System = i1 seq i2");
    expect(parsed.ast).not.toBeNull();
    const base = conversionDocumentFromSyntaxAst(parsed.ast!);
    for (const target of ["SMD", "AD"] as const) {
      const result = convertDocument({
        ...base,
        interactionParticipants: { i1: ["Client"], i2: ["Server"] },
      }, { source: "SD", target });
      expect(result.status).toBe("success");
      expect(result.output).toBe("System = (i1 . i2) alt (i2 . i1)");
      expect(result.appliedRules).toContain(`sd.weak-sequence.to-${target.toLowerCase()}.linearize`);
      expect(result.behaviorEquivalence).toBe("equivalent");
    }
  });

  it("reduces weak-sequence translation to strict order when interactions share a lifeline", () => {
    const parsed = parseProgram("System = i1 seq i2");
    const base = conversionDocumentFromSyntaxAst(parsed.ast!);
    const result = convertDocument({
      ...base,
      interactionParticipants: { i1: ["Client"], i2: ["Client"] },
    }, { source: "SD", target: "SMD" });
    expect(result.output).toBe("System = i1 . i2");
    expect(result.behaviorEquivalence).toBe("equivalent");
  });

  it("linearizes interaction-only continuation chains across forms when participant order is known", () => {
    const parsed = parseProgram("System = i1 >> i2");
    const base = conversionDocumentFromSyntaxAst(parsed.ast!);
    const result = convertDocument({
      ...base,
      interactionParticipants: { i1: ["Client"], i2: ["Server"] },
    }, { source: "SMD", target: "AD" });
    expect(result.output).toBe("System = (i1 . i2) alt (i2 . i1)");
    expect(result.behaviorEquivalence).toBe("equivalent");
    expect(result.appliedRules).toContain("common.continuation-chain.smd-to-ad.linearize");
  });

  it("rejects cross-form weak-sequence translation when participant data is missing", () => {
    const parsed = parseProgram("System = i1 seq i2");
    const result = convertDocument(conversionDocumentFromSyntaxAst(parsed.ast!), { source: "SD", target: "SMD" });
    expect(result.status).toBe("unsupported");
    expect(result.output).toBeNull();
    expect(result.diagnostics.map(({ code }) => code)).toContain("CONVERSION_SEQUENCE_PARTICIPANTS_REQUIRED");
  });

  it("declares shared constructs and target-specific fork/join capabilities", () => {
    const sharedConstructs: CapabilityConstruct[] = [
      "interaction",
      "continuation",
      "terminal",
      "reference",
      "sequence",
      "continuation_chain",
    ];

    for (const diagram of DIAGRAM_TYPES) {
      for (const construct of sharedConstructs) {
        for (const target of DIAGRAM_TYPES) {
          expect(CAPABILITY_MATRIX[diagram][target][construct]).toEqual({
            supported: true,
            preserves: true,
          });
        }
      }
    }
    expect(CAPABILITY_MATRIX.SMD.AD.parallel).toEqual({
      supported: true,
      preserves: false,
    });
    expect(CAPABILITY_MATRIX.SD.AD.parallel).toEqual({
      supported: true,
      preserves: false,
    });
    expect(CAPABILITY_MATRIX.AD.AD.parallel).toEqual({
      supported: true,
      preserves: true,
    });
    expect(CAPABILITY_MATRIX.AD.SMD.fork).toEqual({
      supported: true,
      preserves: false,
    });
    expect(CAPABILITY_MATRIX.AD.SMD.join).toEqual({
      supported: true,
      preserves: false,
    });
    expect(CAPABILITY_MATRIX.AD.SD.fork).toEqual({
      supported: true,
      preserves: false,
    });
    expect(CAPABILITY_MATRIX.SD.SMD.fork).toEqual({
      supported: false,
      preserves: false,
    });
    expect(CAPABILITY_MATRIX.AD.AD.fork).toEqual({
      supported: true,
      preserves: true,
    });
    expect(CONVERSION_RULES.map(({ id }) => id)).toContain(
      "assignment.parallel.to-ad.fork-join",
    );
  });

  it("produces different SMD and AD equations for synchronized parallel behavior", () => {
    const parsed = parseProgram(
      "System = (ref A par ref B) >> ref Done\nA = i1 >> C\nB = i2 >> C\nDone = i3",
    );
    expect(parsed.ast).not.toBeNull();
    const document = conversionDocumentFromSyntaxAst(parsed.ast!);

    const smd = convertDocument(document, { source: "SMD", target: "SMD" });
    const ad = convertDocument(document, { source: "SMD", target: "AD" });

    expect(smd.output).toContain(
      "System = (ref A par ref B) >> ref Done",
    );
    expect(ad.output).toContain(
      "System = fork(ref A, ref B) >> join >> ref Done",
    );
    expect(ad.appliedRules).toContain(
      "assignment.parallel.to-ad.fork-join",
    );
    expect(smd.reparsed).toBe(true);
    expect(ad.reparsed).toBe(true);
  });

  it("preserves parallel notation when the source and target are both AD", () => {
    const parsed = parseProgram("System = i1 par i2");
    expect(parsed.ast).not.toBeNull();

    const result = convertDocument(
      conversionDocumentFromSyntaxAst(parsed.ast!),
      { source: "AD", target: "AD" },
    );

    expect(result.output).toBe("System = i1 par i2");
    expect(result.appliedRules).toContain("core.parallel.ad.preserve");
    expect(result.reparsed).toBe(true);
  });

  it.each(DIAGRAM_TYPES)("preserves multiple equations, references, nesting, and continuations within %s", (form) => {
    const source = "System = i1 . (ref A) >> i4\nA = (i2 . C) alt (i3 . 0)";
    const parsed = parseProgram(source);
    expect(parsed.ast).not.toBeNull();
    const result = convertDocument(conversionDocumentFromSyntaxAst(parsed.ast!), { source: form, target: form });
    expect(["success", "success_with_warnings"]).toContain(result.status);
    expect(result.output).toContain("System = (i1 . ref A) >> i4");
    expect(result.output).toContain("A = (i2 . C) alt (i3 . 0)");
    expect(result.targetAst?.equations.map(({ name }) => name)).toEqual(["System", "A"]);
    expect(result.reparsed).toBe(true);
  });

  it.each([
    ["SD", "SMD"], ["SD", "AD"], ["SMD", "SD"], ["SMD", "AD"], ["AD", "SD"], ["AD", "SMD"],
  ] as const)("translates alternative AST structure from %s to %s", (source, target) => {
    const parsed = parseProgram("System = i1 alt i2\nA = i3");
    const result = convertDocument(conversionDocumentFromSyntaxAst(parsed.ast!), { source, target });
    expect(["success", "success_with_warnings"]).toContain(result.status);
    expect(result.output).toContain("System = i1 alt i2");
    expect(result.targetAst?.equations.map(({ name }) => name)).toEqual(["System", "A"]);
  });

  it.each([["SD", "SMD"], ["AD", "SD"], ["AD", "SMD"]] as const)(
    "translates common parallel structure from %s to %s", (source, target) => {
      const parsed = parseProgram("System = (i1 . C) par (i2 . C)");
      const result = convertDocument(conversionDocumentFromSyntaxAst(parsed.ast!), { source, target });
      expect(["success", "success_with_warnings"]).toContain(result.status);
      expect(result.output).toContain("par");
      expect(result.reparsed).toBe(true);
    },
  );

  it.each([["SD", "SMD"], ["SD", "AD"], ["SMD", "SD"], ["SMD", "AD"], ["AD", "SD"], ["AD", "SMD"]] as const)(
    "preserves common named grouping from %s to %s", (source, target) => {
      const parsed = parseProgram('System = (["Region"]: i1 . C)');
      const result = convertDocument(conversionDocumentFromSyntaxAst(parsed.ast!), { source, target });
      expect(result.output).toBe('System = (["Region"]: i1 . C)');
      expect(result.reparsed).toBe(true);
    },
  );

  it.each([["SD", "SMD"], ["SMD", "AD"], ["AD", "SD"]] as const)("rejects SMD-only region attributes from %s to %s", (source, target) => {
    const parsed = parseProgram("System = ([defer[event]]: i1 . C)");
    const result = convertDocument(conversionDocumentFromSyntaxAst(parsed.ast!), { source, target });
    expect(result.status).toBe("unsupported");
    expect(result.output).toBeNull();
  });

  it("preserves SMD-only region attributes within SMD", () => {
    const parsed = parseProgram('System = (["Named", defer[event], invariant[ready]]: i1 . C)');
    expect(parsed.ast).not.toBeNull();
    const result = convertDocument(conversionDocumentFromSyntaxAst(parsed.ast!), { source: "SMD", target: "SMD" });
    expect(result.output).toBe('System = (["Named", defer[event], invariant[ready]]: i1 . C)');
    expect(result.reparsed).toBe(true);
    expect(result.behaviorEquivalence).toBe("equivalent");
  });

  it("lowers an adjacent default AD fork/join pair to SMD parallel completion", () => {
    const parsed = parseProgram(
      "System = fork(ref A, ref B) >> join >> ref Done\nA = i1 >> C\nB = i2 >> C\nDone = i3",
    );
    expect(parsed.ast).not.toBeNull();

    const result = convertDocument(
      conversionDocumentFromSyntaxAst(parsed.ast!),
      { source: "AD", target: "SMD" },
    );

    expect(result.output).toContain(
      "System = (ref A par ref B) >> ref Done",
    );
    expect(result.appliedRules).toContain(
      "assignment.ad-fork-join.to-smd.orthogonal-completion",
    );
    expect(result.reparsed).toBe(true);
  });

  it("lowers an adjacent default AD fork/join pair to an SD parallel fragment", () => {
    const parsed = parseProgram("System = fork(i1 . C, i2 . ©) >> join >> i3");
    expect(parsed.ast).not.toBeNull();

    const result = convertDocument(
      conversionDocumentFromSyntaxAst(parsed.ast!),
      { source: "AD", target: "SD" },
    );

    expect(result.output).toBe("System = ((i1 . C) par (i2 . ©)) >> i3");
    expect(result.appliedRules).toContain(
      "assignment.ad-fork-join.to-sd.parallel-fragment",
    );
    expect(result.reparsed).toBe(true);
  });

  it("rejects an AD fork without an adjacent default join when targeting SMD", () => {
    const parsed = parseProgram("System = fork(i1, i2) >> i3");
    expect(parsed.ast).not.toBeNull();

    const result = convertDocument(
      conversionDocumentFromSyntaxAst(parsed.ast!),
      { source: "AD", target: "SMD" },
    );

    expect(result.status).toBe("unsupported");
    expect(result.output).toBeNull();
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        code: "CONVERSION_FORK_REQUIRES_ADJACENT_JOIN",
      }),
    );
  });

  it("preserves core expression structure and reparses generated target text", () => {
    const parsed = parseProgram("System = i1 . (ref A) par C\nA = i3");
    expect(parsed.ast).not.toBeNull();

    const result = convertDocument(
      conversionDocumentFromSyntaxAst(parsed.ast!),
      { source: "SMD", target: "SMD" },
    );

    expect(result.status).toBe("success_with_warnings");
    expect(result.output).toBe("System = (i1 . ref A) par C\nA = i3");
    expect(result.reparsed).toBe(true);
    expect(result.appliedRules).toContain("core.parallel.smd.preserve");
    expect(result.diagnostics.map(({ code }) => code)).toEqual([
      "CONVERSION_COMPLETENESS_UNCHECKED",
      "CONVERSION_REFERENCE_UNCHECKED",
      "CONVERSION_CONTINUATION_UNCHECKED",
    ]);
    expect(result.behaviorEquivalence).toBe("equivalent");
  });

  it("preserves known unresolved information while converting incomplete input", () => {
    const document: ConversionDocument = {
      completeness: "incomplete",
      equations: [
        {
          name: "System",
          expression: {
            kind: "sequence",
            elements: [
              {
                kind: "reference",
                target: "Missing",
                resolution: "unresolved",
              },
              { kind: "continuation", resolution: "unresolved" },
            ],
          },
        },
      ],
    };

    const result = convertDocument(document, { source: "AD", target: "SMD" });

    expect(result.status).toBe("success_with_warnings");
    expect(result.output).toBe("System = ref Missing . C");
    expect(result.reparsed).toBe(true);
    expect(result.diagnostics.map(({ code }) => code)).toEqual([
      "CONVERSION_INCOMPLETE_SOURCE",
      "CONVERSION_UNRESOLVED_REFERENCE",
      "CONVERSION_UNRESOLVED_CONTINUATION",
      "CONVERSION_BEHAVIOR_UNVERIFIED",
    ]);
    expect(result.behaviorEquivalence).toBe("inconclusive");
  });

  it("does not emit output when the semantic provider reports an error", () => {
    const result = convertDocument(
      {
        completeness: "complete",
        equations: [
          {
            name: "System",
            expression: { kind: "interaction", name: "i1" },
          },
        ],
        diagnostics: [
          {
            code: "SEMANTIC_DUPLICATE_EQUATION",
            severity: "error",
            message: "Equation name is duplicated.",
          },
        ],
      },
      { source: "SD", target: "AD" },
    );

    expect(result.status).toBe("unsupported");
    expect(result.output).toBeNull();
    expect(result.reparsed).toBe(false);
  });

  it.each([
    ["SMD", "AD"],
    ["AD", "SMD"],
  ] as const)(
    "preserves guard and pre/post wrapper metadata from %s to %s",
    (source, target) => {
      const parsed = parseProgram(
        'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate]) . 0',
      );
      expect(parsed.ast).not.toBeNull();

      const result = convertDocument(
        conversionDocumentFromSyntaxAst(parsed.ast!),
        { source, target },
      );

      expect(result.output).toBe(
        'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate]) . 0',
      );
      expect(result.reparsed).toBe(true);
    },
  );

  it("preserves simple hierarchy and terminal versus continuation markers", () => {
    const parsed = parseProgram(
      'System = (["Nested"]: (i1 . C) alt 0) >> (i2 . ©)',
    );
    expect(parsed.ast).not.toBeNull();

    const result = convertDocument(
      conversionDocumentFromSyntaxAst(parsed.ast!),
      { source: "SMD", target: "SMD" },
    );

    expect(result.output).toBe(
      'System = (["Nested"]: (i1 . C) alt 0) >> (i2 . ©)',
    );
    expect(result.reparsed).toBe(true);
  });

  it.each([
    ["AD", "SMD"],
    ["SMD", "AD"],
  ] as const)(
    "reports %s-specific constructs as unsupported when converting to %s",
    (source, target) => {
      const result = convertDocument(
        {
          equations: [
            {
              name: "System",
              expression: {
                kind: "extension",
                construct: `${source}-specific-region`,
                sourceForm: source,
              },
            },
          ],
        },
        { source, target },
      );

      expect(result.status).toBe("unsupported");
      expect(result.output).toBeNull();
      expect(result.reparsed).toBe(false);
      expect(result.diagnostics.find(({ code }) => code === "CONVERSION_UNSUPPORTED_CONSTRUCT")).toMatchObject({
        code: "CONVERSION_UNSUPPORTED_CONSTRUCT",
        message: expect.stringContaining(`${source}-specific-region`),
      });
    },
  );
});
