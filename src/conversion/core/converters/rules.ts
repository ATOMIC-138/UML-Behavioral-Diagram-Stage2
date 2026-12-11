import type { DiagramType } from "../shared/types";
import type { CapabilityConstruct } from "./capabilities";

export interface ConversionRule {
  id: string;
  source: DiagramType | "*";
  target: DiagramType | "*";
  construct: CapabilityConstruct;
  action: "preserve" | "transform" | "unsupported";
  description: string;
}

/**
 * Structural rule registry. Shared nodes are preserved except where a
 * documented target-specific rule rewrites synchronized parallel behavior.
 * All other extension nodes remain unsupported until their grammar and
 * equivalence rules are settled.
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
  ...(
    [
      "interaction",
      "continuation",
      "terminal",
      "reference",
      "sequence",
      "continuation_chain",
      "alternative",
      "parallel",
      "region",
    ] as const
  ).map((construct) => ({
    id: `core.${construct}.preserve`,
    source: "*" as const,
    target: "*" as const,
    construct,
    action: "preserve" as const,
    description: `Preserve the shared ${construct} structure.`,
  })),
  ...(["fork", "join"] as const).map((construct) => ({
    id: `${construct}.unsupported`,
    source: "*" as const,
    target: "*" as const,
    construct,
    action: "unsupported" as const,
    description: `No behavior-preserving ${construct} rule is available for this source/target context.`,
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
