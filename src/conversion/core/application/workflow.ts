import type { ProgramNode } from "../language/ast";
import { parseProgram } from "../language/parser";
import { convertDocument } from "../converters/convert";
import type { ConversionDocument } from "../converters/conversion-model";
import { provideConversionDocument } from "../semantic/to-conversion-document";
import { DIAGRAM_TYPES, type DiagramType } from "../shared/types";
import type { AnalysisResult, ConversionResult } from "./result-types";

export type ConversionDocumentProvider = (ast: ProgramNode) => ConversionDocument;

export function getConversionTargets(sourceType: DiagramType): DiagramType[] {
  return DIAGRAM_TYPES.filter((type) => type !== sourceType);
}

interface SourceAnalysis {
  result: AnalysisResult;
  document?: ConversionDocument;
}

function analyzeSourceWithDocument(
  source: string,
  provideDocument: ConversionDocumentProvider,
): SourceAnalysis {
  const parsed = parseProgram(source);
  if (!parsed.ast || parsed.diagnostics.length > 0) {
    return {
      result: {
        status: "syntax_error",
        syntaxValid: false,
        diagnostics: parsed.diagnostics,
      },
    };
  }

  const document = provideDocument(parsed.ast);
  const status =
    document.completeness === "complete"
      ? "valid_complete"
      : document.completeness === "incomplete"
        ? "valid_incomplete"
        : "not_checked";

  return {
    document,
    result: {
      status,
      syntaxValid: true,
      ast: parsed.ast,
      diagnostics: document.diagnostics ?? [],
    },
  };
}

/**
 * Parses source text and connects Member B's analyzer through the converter
 * contract. A different semantic provider can be injected for focused tests.
 */
export function analyzeSource(
  source: string,
  provideDocument: ConversionDocumentProvider = provideConversionDocument,
): AnalysisResult {
  return analyzeSourceWithDocument(source, provideDocument).result;
}

export function convertSource(
  source: string,
  sourceType: DiagramType,
  target: DiagramType,
  provideDocument: ConversionDocumentProvider = provideConversionDocument,
): ConversionResult {
  const { result: analysis, document } = analyzeSourceWithDocument(
    source,
    provideDocument,
  );
  if (!analysis.ast) {
    return {
      status: "syntax_error",
      target,
      output: null,
      diagnostics: analysis.diagnostics,
      appliedRules: [],
      reparsed: false,
    };
  }

  if (!document) {
    return {
      status: "unsupported",
      target,
      output: null,
      diagnostics: [
        {
          code: "SEMANTIC_DOCUMENT_MISSING",
          severity: "error",
          message: "Semantic analysis did not provide a conversion document.",
        },
      ],
      appliedRules: [],
      reparsed: false,
    };
  }

  return convertDocument(document, { source: sourceType, target });
}
