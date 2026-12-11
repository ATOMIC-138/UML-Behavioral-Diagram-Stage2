import type { ProgramNode } from "../language/ast";
import { parseProgram } from "../language/parser";
import type { Diagnostic } from "../shared/types";
import {
  SEMANTIC_DIAGNOSTIC_CODES,
  semanticError,
} from "../diagnostics/semantic-diagnostics";
import { generateProgram, type PrintableProgram } from "./generator";

export interface VerifiedGenerationResult {
  text: string | null;
  reparsed: boolean;
  ast: ProgramNode | null;
  diagnostics: Diagnostic[];
}

/**
 * Generates equations from Semantic IR and immediately re-parses the output
 * using the parser to verify syntactic validity.
 */
export function generateAndVerifyProgram(
  program: PrintableProgram,
): VerifiedGenerationResult {
  let text: string;
  try {
    text = generateProgram(program);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate process algebra output.";
    return {
      text: null,
      reparsed: false,
      ast: null,
      diagnostics: [
        semanticError(SEMANTIC_DIAGNOSTIC_CODES.unsupportedExtension, message),
      ],
    };
  }

  const parsed = parseProgram(text);
  if (!parsed.ast || parsed.diagnostics.length > 0) {
    return {
      text: null,
      reparsed: false,
      ast: null,
      diagnostics: [
        semanticError(
          SEMANTIC_DIAGNOSTIC_CODES.reparseFailed,
          "Generated equation output failed syntax re-parsing.",
        ),
        ...parsed.diagnostics,
      ],
    };
  }

  return {
    text,
    reparsed: true,
    ast: parsed.ast,
    diagnostics: [],
  };
}
