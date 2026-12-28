import type {
  Diagnostic,
  DiagramType,
  ValidationStatus,
} from "../shared/types";
import type { ProgramNode } from "../language/ast";

export interface AnalysisResult {
  status: ValidationStatus;
  syntaxValid: boolean;
  diagnostics: Diagnostic[];
  ast?: ProgramNode;
}

export interface ConversionResult {
  status: "success" | "success_with_warnings" | "unsupported" | "syntax_error";
  target: DiagramType;
  output: string | null;
  diagnostics: Diagnostic[];
  appliedRules: string[];
  reparsed: boolean;
  /** The generated target equations, parsed while validating the output. */
  targetAst?: ProgramNode;
  /** Bounded common-LTS trace comparison; inconclusive cases are never called equivalent. */
  behaviorEquivalence?: "equivalent" | "different" | "inconclusive";
}
