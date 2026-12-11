import {
  formatAugmentedInteraction,
  formatRegionAttributes,
} from "../shared/format-augmented-interaction";
import type {
  AugmentedInteractionMetadata,
  DiagramType,
  RegionAttributeData,
} from "../shared/types";

export type PrintableExpr =
  | { kind: "interaction"; name: string; metadata?: AugmentedInteractionMetadata }
  | { kind: "continuation"; marker?: "C" | "©" }
  | { kind: "terminal"; marker: "0" | "◉" }
  | { kind: "reference"; target: string }
  | { kind: "sequence"; elements: readonly PrintableExpr[] }
  | { kind: "continuation_chain"; elements: readonly PrintableExpr[] }
  | { kind: "alternative"; branches: readonly PrintableExpr[] }
  | { kind: "parallel"; branches: readonly PrintableExpr[] }
  | {
      kind: "region";
      attributes: readonly RegionAttributeData[];
      expression: PrintableExpr;
    }
  | { kind: "fork"; branches: readonly PrintableExpr[] }
  | { kind: "join" }
  | { kind: "extension"; construct: string; sourceForm: DiagramType };

export interface PrintableEquation {
  name: string;
  expression: PrintableExpr;
}

export interface PrintableProgram {
  equations: readonly PrintableEquation[];
}

interface RenderedExpr {
  text: string;
  precedence: number;
}

const PRECEDENCE: Record<PrintableExpr["kind"], number> = {
  continuation_chain: 0,
  alternative: 1,
  parallel: 2,
  region: 4,
  sequence: 3,
  interaction: 4,
  continuation: 4,
  terminal: 4,
  reference: 4,
  fork: 4,
  join: 4,
  extension: 4,
};

function renderComposite(
  children: readonly PrintableExpr[],
  operator: "." | ">>" | "par" | "alt",
  precedence: number,
): RenderedExpr {
  if (children.length === 0) {
    throw new Error(`Cannot generate empty '${operator}' expression.`);
  }
  if (children.length === 1) {
    return renderExpr(children[0]);
  }

  const text = children
    .map((child) => {
      const rendered = renderExpr(child);
      return rendered.precedence < precedence
        ? `(${rendered.text})`
        : rendered.text;
    })
    .join(` ${operator} `);

  return { text, precedence };
}

function renderExpr(expr: PrintableExpr): RenderedExpr {
  switch (expr.kind) {
    case "interaction":
      return {
        text: expr.metadata
          ? formatAugmentedInteraction(expr.metadata)
          : expr.name,
        precedence: PRECEDENCE.interaction,
      };
    case "continuation":
      return {
        text: expr.marker ?? "C",
        precedence: PRECEDENCE.continuation,
      };
    case "terminal":
      return { text: expr.marker, precedence: PRECEDENCE.terminal };
    case "reference":
      return { text: `ref ${expr.target}`, precedence: PRECEDENCE.reference };
    case "sequence":
      return renderComposite(expr.elements, ".", PRECEDENCE.sequence);
    case "continuation_chain":
      return renderComposite(
        expr.elements,
        ">>",
        PRECEDENCE.continuation_chain,
      );
    case "parallel":
      return renderComposite(expr.branches, "par", PRECEDENCE.parallel);
    case "region":
      return {
        text: `([${formatRegionAttributes(expr.attributes)}]: ${renderExpr(expr.expression).text})`,
        precedence: PRECEDENCE.region,
      };
    case "alternative":
      return renderComposite(expr.branches, "alt", PRECEDENCE.alternative);
    case "fork":
      return {
        text: `fork(${expr.branches.map((branch) => renderExpr(branch).text).join(", ")})`,
        precedence: PRECEDENCE.fork,
      };
    case "join":
      return { text: "join", precedence: PRECEDENCE.join };
    case "extension":
      throw new Error(
        `Cannot generate plain core syntax for ${expr.sourceForm} extension construct '${expr.construct}'.`,
      );
  }
}

/**
 * Generates a precedence-aware process algebra expression string.
 */
export function generateExpression(expr: PrintableExpr): string {
  return renderExpr(expr).text;
}

/**
 * Generates a single `Name = <expression>` equation line.
 */
export function generateEquation(equation: PrintableEquation): string {
  return `${equation.name} = ${generateExpression(equation.expression)}`;
}

/**
 * Generates newline-separated process algebra equations from Semantic IR
 * (or any structurally compatible equation list).
 */
export function generateProgram(program: PrintableProgram): string {
  if (program.equations.length === 0) {
    throw new Error("Cannot generate output for an empty program.");
  }
  return program.equations.map(generateEquation).join("\n");
}
