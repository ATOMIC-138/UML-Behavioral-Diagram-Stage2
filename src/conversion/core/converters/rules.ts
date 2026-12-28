import type { DiagramType } from "../shared/types";
import type { ProcessNode } from "./conversion-model";

export interface ConversionRule {
  id: string;
  source: DiagramType | "*";
  target: DiagramType | "*";
  construct: ProcessNode["kind"];
  action: "preserve" | "transform" | "unsupported";
  description: string;
}

/**
 * Structural rule registry. Only syntax whose semantics are form-independent
 * is preserved generically. Alternatives and parallel regions are deliberately
 * form-specific: SD alternatives use interaction-fragment semantics, while
 * SMD/AD alternatives use guarded control/state branching. Parallel semantics
 * likewise differ unless an explicit conversion rule below applies.
 */
export const CONVERSION_RULES: readonly ConversionRule[] = [
  ...(["SMD", "SD"] as const).map((source) => ({
    id: "assignment.parallel.to-ad.fork-join",
    source,
    target: "AD" as const,
    construct: "parallel" as const,
    action: "transform" as const,
    description:
      "Render simple closed parallel behavior as an activity fork followed by the default AND join.",
  })),
  {
    id: "assignment.ad-fork-join.to-smd.orthogonal-completion",
    source: "AD",
    target: "SMD",
    construct: "fork",
    action: "transform",
    description:
      "Lower an adjacent default fork/join pair to orthogonal state regions whose composite completion provides AND synchronization.",
  },
  {
    id: "assignment.ad-fork-join.to-sd.parallel-fragment",
    source: "AD",
    target: "SD",
    construct: "fork",
    action: "transform",
    description:
      "Lower an adjacent default fork/join pair to a parallel combined fragment.",
  },
  ...(["SMD", "SD"] as const).map((target) => ({
    id: `assignment.ad-join.to-${target.toLowerCase()}.paired-only`,
    source: "AD" as const,
    target,
    construct: "join" as const,
    action: "transform" as const,
    description: `A default join is converted only with its adjacent fork when targeting ${target}.`,
  })),
  ...(["fork", "join"] as const).map((construct) => ({
    id: `${construct}.to-ad.preserve`,
    source: "AD" as const,
    target: "AD" as const,
    construct,
    action: "preserve" as const,
    description: `Preserve the activity-compatible ${construct} construct.`,
  })),
  ...(["interaction", "continuation", "terminal", "reference", "sequence", "continuation_chain"] as const)
    .map((construct) => ({ id: `core.${construct}.preserve`, source: "*" as const, target: "*" as const,
      construct, action: "preserve" as const, description: `Preserve form-independent ${construct} structure.` })),
  ...(["parallel"] as const).flatMap((construct) => (["SD", "SMD", "AD"] as const).map((form) => ({
    id: `core.${construct}.${form.toLowerCase()}.preserve`, source: form, target: form,
    construct, action: "preserve" as const, description: `Preserve ${construct} within ${form}.`,
  }))),
  ...(["parallel"] as const).flatMap((construct) => (["SD", "SMD", "AD"] as const)
    .flatMap((source) => (["SD", "SMD", "AD"] as const).filter((target) => target !== source)
      .map((target) => ({ id: `core.parallel.${source.toLowerCase()}-to-${target.toLowerCase()}.transform`,
        source, target, construct, action: "transform" as const,
        description: `Translate the common parallel AST structure from ${source} to ${target}; AD fork/join lowering applies only to closed branches.` })))),
  ...(["alternative"] as const).flatMap((construct) =>
    (["SD", "SMD", "AD"] as const).flatMap((source) =>
      (["SD", "SMD", "AD"] as const).map((target) => ({
        id: `${construct}.${source.toLowerCase()}-to-${target.toLowerCase()}.${source === target ? "preserve" : "unsupported"}`,
        source,
        target,
        construct,
        action: source === target ? "preserve" as const : "transform" as const,
        description: source === target
          ? `Preserve ${construct} within ${source}, where its semantics are unchanged.`
          : `Translate the common alternative AST structure from ${source} to ${target}, preserving branch order and guards.`,
      })),
    ),
  ),
  { id: "core.region.name.preserve", source: "*", target: "*", construct: "region",
    action: "preserve", description: "Preserve common named grouping; form-specific attributes are checked by the converter." },
  ...(["fork", "join"] as const).map((construct) => ({
    id: `${construct}.unsupported`,
    source: "*" as const,
    target: "*" as const,
    construct,
    action: "unsupported" as const,
    description: `No behavior-preserving ${construct} rule is available for this source/target context.`,
  })),
  {
    id: "sd.weak-sequence.preserve",
    source: "SD",
    target: "SD",
    construct: "extension",
    action: "preserve",
    description: "Preserve SD weak sequencing and its interaction order within SD.",
  },
  ...(["SMD", "AD"] as const).map((target) => ({
    id: `sd.weak-sequence.to-${target.toLowerCase()}.linearize`,
    source: "SD" as const,
    target,
    construct: "extension" as const,
    action: "transform" as const,
    description: `Expand SD weak sequencing into its participant-constrained strict-order alternatives for ${target}.`,
  })),
  {
    id: "extension.unsupported",
    source: "*",
    target: "*",
    construct: "extension",
    action: "unsupported",
    description:
      "No target-specific rule is registered for this extension construct.",
  },
];

export function findConversionRule(
  source: DiagramType,
  target: DiagramType,
  construct: ConversionRule["construct"],
): ConversionRule | undefined {
  return CONVERSION_RULES.find(
    (rule) =>
      rule.construct === construct &&
      (rule.source === "*" || rule.source === source) &&
      (rule.target === "*" || rule.target === target),
  );
}
