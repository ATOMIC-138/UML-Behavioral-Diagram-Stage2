/**
 * Operation-signature helpers: `Owner.op(a: int, b) : bool` <-> operation / arguments / returnValue.
 * Deliberately lenient — text that is not a call signature (e.g. `ref Validate`, `Receive Order`)
 * yields no operation, so callers keep the original text.
 */

export interface ParsedSignature {
  /** Qualifier before the operation (`Owner` in `Owner.op()`), if any. */
  owner?: string;
  operation: string;
  arguments: string[];
  returnValue?: string;
}

const SIGNATURE = /^\s*(?:([\p{L}_][\p{L}\p{N}_.]*)\s*\.\s*)?([\p{L}_][\p{L}\p{N}_]*)\s*\((.*)\)\s*(?::\s*(.+?))?\s*$/su;

/** Splits on top-level `,` or `;` (the process-algebra form `D.h(In: x; Out: y)`), ignoring nested brackets and quotes. */
export function splitArguments(text: string, triggerList = false): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  let current = '';
  for (const ch of text) {
    if (quote) {
      current += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if ((triggerList ? '([{' : '([{<').includes(ch)) depth++;
    else if ((triggerList ? ')]}' : ')]}>').includes(ch)) depth--;
    else if ((ch === ',' || (!triggerList && ch === ';')) && depth === 0) {
      out.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/** Parses an operation signature; returns undefined when the text is not one. */
export function parseSignature(text: string | undefined): ParsedSignature | undefined {
  if (!text) return undefined;
  const match = SIGNATURE.exec(text);
  if (!match) return undefined;
  const [, owner, operation, args, returnValue] = match;
  return {
    ...(owner ? { owner } : {}),
    operation,
    arguments: splitArguments(args),
    ...(returnValue ? { returnValue: returnValue.trim() } : {}),
  };
}

/** Formats `op(a, b) : r` (with `owner.` when given). */
export function formatSignature(sig: ParsedSignature): string {
  const head = sig.owner ? `${sig.owner}.${sig.operation}` : sig.operation;
  return `${head}(${sig.arguments.join(', ')})${sig.returnValue ? ` : ${sig.returnValue}` : ''}`;
}
