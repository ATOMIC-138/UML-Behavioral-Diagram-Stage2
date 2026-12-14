import { DIAGRAM_TYPES, type DiagramType } from "../shared/types";
import type { ProcessNode } from "./conversion-model";
import { findConversionRule } from "./rules";

export type CapabilityConstruct = ProcessNode["kind"];

export interface Capability {
  supported: boolean;
  /** Whether a conversion can preserve this construct without changing it. */
  preserves: boolean;
}

export type CapabilityMatrix = Record<
  DiagramType,
  Record<DiagramType, Record<CapabilityConstruct, Capability>>
>;

const ALL_CONSTRUCTS: CapabilityConstruct[] = [
  "interaction",
  "continuation",
  "terminal",
  "reference",
  "sequence",
  "continuation_chain",
  "alternative",
  "parallel",
  "region",
  "fork",
  "join",
  "extension",
];

function capabilityFor(
  source: DiagramType,
  target: DiagramType,
  construct: CapabilityConstruct,
): Capability {
  const action = findConversionRule(source, target, construct)?.action;
  return {
    supported: action === "preserve" || action === "transform",
    preserves: action === "preserve",
  };
}

export const CAPABILITY_MATRIX: CapabilityMatrix = Object.fromEntries(
  DIAGRAM_TYPES.map((source) => [
    source,
    Object.fromEntries(
      DIAGRAM_TYPES.map((target) => [
        target,
        Object.fromEntries(
          ALL_CONSTRUCTS.map((construct) => [
            construct,
            capabilityFor(source, target, construct),
          ]),
        ),
      ]),
    ),
  ]),
) as CapabilityMatrix;

export function supportsConstruct(
  source: DiagramType,
  target: DiagramType,
  construct: CapabilityConstruct,
): boolean {
  return CAPABILITY_MATRIX[source][target][construct].supported;
}
