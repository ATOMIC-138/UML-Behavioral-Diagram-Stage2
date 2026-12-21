import type {
  ConversionDocument,
  ProcessNode,
} from "../converters/conversion-model";
import type { ProgramNode } from "../language/ast";
import { analyzeProgram } from "./analyzer";
import type { SemanticExpr, SemanticProgram } from "./ir";

function toProcessNode(expr: SemanticExpr): ProcessNode {
  switch (expr.kind) {
    case "interaction":
      return {
        kind: "interaction",
        name: expr.name,
        ...(expr.metadata !== undefined ? { metadata: expr.metadata } : {}),
      };
    case "continuation":
      return {
        kind: "continuation",
        marker: expr.marker ?? "C",
        resolution: expr.resolution,
      };
    case "terminal":
      return { kind: "terminal", marker: expr.marker };
    case "reference":
      return {
        kind: "reference",
        target: expr.target,
        resolution: expr.resolution,
      };
    case "sequence":
      return {
        kind: "sequence",
        elements: expr.elements.map(toProcessNode),
      };
    case "continuation_chain":
      return {
        kind: "continuation_chain",
        elements: expr.elements.map(toProcessNode),
      };
    case "alternative":
      return {
        kind: "alternative",
        branches: expr.branches.map(toProcessNode),
      };
    case "parallel":
      return {
        kind: "parallel",
        branches: expr.branches.map(toProcessNode),
      };
    case "region":
      return {
        kind: "region",
        attributes: expr.attributes,
        expression: toProcessNode(expr.expression),
      };
    case "fork":
      return {
        kind: "fork",
        branches: expr.branches.map(toProcessNode),
      };
    case "join":
      return { kind: "join" };
    case "extension":
      return {
        kind: "extension",
        construct: expr.construct,
        sourceForm: expr.sourceForm,
        ...(expr.payload !== undefined
          ? { payload: toExtensionPayload(expr.payload) }
          : {}),
      };
  }
}

function toExtensionPayload(
  payload: NonNullable<Extract<SemanticExpr, { kind: "extension" }>["payload"]>,
): NonNullable<Extract<ProcessNode, { kind: "extension" }>["payload"]> {
  switch (payload.construct) {
    case "weak_sequence":
      return { ...payload, interactions: payload.interactions.map(toProcessNode) };
    case "region":
      return { ...payload, expression: toProcessNode(payload.expression) };
    case "pseudostate":
      return { ...payload, branches: payload.branches.map(toProcessNode) };
    case "state_behavior":
      return { ...payload, behavior: toProcessNode(payload.behavior), owner: toProcessNode(payload.owner) };
    case "combined_fragment":
      return { ...payload, expression: toProcessNode(payload.expression) };
    case "interrupt_region":
      return {
        ...payload,
        handlers: payload.handlers.map((handler) => ({
          ...handler,
          expression: toProcessNode(handler.expression),
        })),
        body: toProcessNode(payload.body),
      };
  }
}

/**
 * Adapts Member B's Common Semantic IR into Member C's converter contract.
 */
export function toConversionDocument(
  semantic: SemanticProgram,
): ConversionDocument {
  return {
    completeness: semantic.completeness,
    equations: semantic.equations.map((equation) => ({
      name: equation.name,
      expression: toProcessNode(equation.expression),
    })),
    diagnostics: semantic.diagnostics,
  };
}

/**
 * Drop-in `ConversionDocumentProvider` for `convertSource` in `src/application/workflow.ts`.
 */
export function provideConversionDocument(ast: ProgramNode): ConversionDocument {
  return toConversionDocument(analyzeProgram(ast));
}
