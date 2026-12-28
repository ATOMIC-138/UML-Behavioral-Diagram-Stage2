import { describe, expect, it } from "vitest";
import { convertSource } from "../../src/conversion/core/application/workflow";
import type { DiagramType } from "../../src/conversion/core/shared/types";

const forms: DiagramType[] = ["SD", "SMD", "AD"];

function commonFragmentExpressions(): string[] {
  const atoms = ["i1", "i2", "C", "0", "◉"];
  const expressions = [...atoms];
  for (const left of atoms) {
    for (const right of atoms) {
      expressions.push(`(${left} . ${right})`);
      expressions.push(`(${left} alt ${right})`);
    }
  }
  expressions.push("((guard[x > 0], -, behavior[i1]) alt (guard[x <= 0], -, behavior[i2]))");
  return expressions;
}

describe("general equation conversion trace evidence", () => {
  it("preserves bounded common-fragment traces for all diagram-form pairs", () => {
    for (const expression of commonFragmentExpressions()) {
      for (const source of forms) {
        for (const target of forms) {
          const result = convertSource(`System = ${expression}`, source, target);
          expect(result.output, `${source} to ${target}: ${expression}`).not.toBeNull();
          expect(result.behaviorEquivalence, `${source} to ${target}: ${expression}`).toBe("equivalent");
        }
      }
    }
  });

  it("checks references and every named equation across all diagram-form pairs", () => {
    for (const source of forms) {
      for (const target of forms) {
        const result = convertSource("System = i1 . ref A\nA = (i2 alt i3) . C", source, target);
        expect(result.output, `${source} to ${target}`).not.toBeNull();
        expect(result.behaviorEquivalence, `${source} to ${target}`).toBe("equivalent");
      }
    }
  });

  it("checks independently referenced parallel branches across diagram-form pairs", () => {
    const sourceText = "System = ref A par ref B\nA = i1 . C\nB = i2 . C";
    for (const source of forms) {
      for (const target of forms) {
        const result = convertSource(sourceText, source, target);
        expect(result.output, `${source} to ${target}`).not.toBeNull();
        expect(result.behaviorEquivalence, `${source} to ${target}`).toBe("equivalent");
      }
    }
  });
});
