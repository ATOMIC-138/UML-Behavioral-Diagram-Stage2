import type { Diagnostic, DiagnosticSeverity, SourceSpan } from "../shared/types";

export const SEMANTIC_DIAGNOSTIC_CODES = {
  emptyProgram: "SEMANTIC_EMPTY_PROGRAM",
  duplicateEquation: "SEMANTIC_DUPLICATE_EQUATION",
  undefinedReference: "SEMANTIC_UNDEFINED_REFERENCE",
  unresolvedContinuation: "SEMANTIC_UNRESOLVED_CONTINUATION",
  recursiveReference: "SEMANTIC_RECURSIVE_REFERENCE",
  unsupportedExtension: "GENERATOR_UNSUPPORTED_EXTENSION",
  reparseFailed: "GENERATOR_REPARSE_FAILED",
} as const;

export type SemanticDiagnosticCode =
  (typeof SEMANTIC_DIAGNOSTIC_CODES)[keyof typeof SEMANTIC_DIAGNOSTIC_CODES];

export function createDiagnostic(
  code: string,
  severity: DiagnosticSeverity,
  message: string,
  options: { equationName?: string; span?: SourceSpan } = {},
): Diagnostic {
  return {
    code,
    severity,
    message,
    ...(options.equationName ? { equationName: options.equationName } : {}),
    ...(options.span ? { span: options.span } : {}),
  };
}

export function semanticError(
  code: string,
  message: string,
  options?: { equationName?: string; span?: SourceSpan },
): Diagnostic {
  return createDiagnostic(code, "error", message, options);
}

export function semanticWarning(
  code: string,
  message: string,
  options?: { equationName?: string; span?: SourceSpan },
): Diagnostic {
  return createDiagnostic(code, "warning", message, options);
}

export function semanticInfo(
  code: string,
  message: string,
  options?: { equationName?: string; span?: SourceSpan },
): Diagnostic {
  return createDiagnostic(code, "information", message, options);
}
