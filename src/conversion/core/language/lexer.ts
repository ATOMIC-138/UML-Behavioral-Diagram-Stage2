import type { SourcePosition, SourceSpan } from "../shared/types";
import { syntaxDiagnostic } from "./syntax-diagnostics";
import {
  TOKEN_TYPES,
  type LexResult,
  type Token,
  type TokenType,
} from "./token-types";

const KEYWORDS: Readonly<Record<string, TokenType>> = {
  alt: TOKEN_TYPES.alt,
  par: TOKEN_TYPES.par,
  seq: TOKEN_TYPES.seq,
  strict: TOKEN_TYPES.strict,
  ref: TOKEN_TYPES.ref,
  fork: TOKEN_TYPES.fork,
  join: TOKEN_TYPES.join,
  pseudo: TOKEN_TYPES.pseudo,
  entry: TOKEN_TYPES.entry,
  do: TOKEN_TYPES.do,
  exit: TOKEN_TYPES.exit,
  neg: TOKEN_TYPES.neg,
  assert: TOKEN_TYPES.assert,
  interrupt: TOKEN_TYPES.interrupt,
  defer: TOKEN_TYPES.defer,
  invariant: TOKEN_TYPES.invariant,
  guard: TOKEN_TYPES.guard,
  pre: TOKEN_TYPES.pre,
  post: TOKEN_TYPES.post,
  name: TOKEN_TYPES.name,
  behavior: TOKEN_TYPES.behavior,
  smd: TOKEN_TYPES.smd,
};

export type ParserDialect = "program" | "activity" | "sequence";

const ASCII_IDENTIFIER = /[A-Za-z_][A-Za-z0-9_]*/y;
const UNICODE_IDENTIFIER = /[\p{L}_][\p{L}\p{N}_]*/uy;
const PUNCTUATION: Partial<Record<string, TokenType>> = {
  "=": TOKEN_TYPES.equals,
  ".": TOKEN_TYPES.dot,
  ":": TOKEN_TYPES.colon,
  ",": TOKEN_TYPES.comma,
  "(": TOKEN_TYPES.leftParen,
  ")": TOKEN_TYPES.rightParen,
  "[": TOKEN_TYPES.leftBracket,
  "]": TOKEN_TYPES.rightBracket,
  "{": TOKEN_TYPES.leftBrace,
  "}": TOKEN_TYPES.rightBrace,
  ";": TOKEN_TYPES.conditionSymbol,
};

export function lex(source: string, dialect: ParserDialect = "program"): LexResult {
  const tokens: Token[] = [];
  const diagnostics: LexResult["diagnostics"] = [];
  let offset = 0;
  let line = 1;
  let column = 1;

  const position = (): SourcePosition => ({ offset, line, column });
  const spanFrom = (start: SourcePosition): SourceSpan => ({
    start,
    end: position(),
  });
  const pushToken = (
    type: TokenType,
    lexeme: string,
    start: SourcePosition,
  ) => {
    tokens.push({ type, lexeme, span: spanFrom(start) });
  };

  while (offset < source.length) {
    const character = source[offset];

    if (character === "\r" || character === "\n") {
      const start = position();
      const isCrLf = character === "\r" && source[offset + 1] === "\n";
      const lexeme = isCrLf ? "\r\n" : character;
      offset += isCrLf ? 2 : 1;
      line += 1;
      column = 1;
      if (dialect === "program") pushToken(TOKEN_TYPES.newline, lexeme, start);
      continue;
    }

    if (character === " " || character === "\t" || character === "\f" ||
        (dialect !== "program" && /\s/u.test(character))) {
      offset += 1;
      column += 1;
      continue;
    }

    const identifier = dialect === "sequence" ? UNICODE_IDENTIFIER : ASCII_IDENTIFIER;
    identifier.lastIndex = offset;
    const identifierMatch = identifier.exec(source);
    if (identifierMatch) {
      const start = position();
      const [lexeme] = identifierMatch;
      offset += lexeme.length;
      column += lexeme.length;
      const tokenType = Object.hasOwn(KEYWORDS, lexeme)
        ? KEYWORDS[lexeme]
        : TOKEN_TYPES.identifier;
      pushToken(tokenType, lexeme, start);
      continue;
    }

    if (/[0-9]/.test(character)) {
      const start = position();
      const startOffset = offset;
      while (offset < source.length && /[0-9]/.test(source[offset])) {
        offset += 1;
        column += 1;
      }
      pushToken(
        TOKEN_TYPES.numberLiteral,
        source.slice(startOffset, offset),
        start,
      );
      continue;
    }

    // Activity conditions can contain apostrophes (don't, 'n) or inch marks (5").
    const previousCharacter = source[offset - 1] ?? "";
    const startsQuote =
      (character === '"' &&
        (dialect !== "activity" || !/[0-9]/.test(previousCharacter))) ||
      (character === "'" &&
        (dialect !== "activity" || !/[\p{L}\p{N}_]/u.test(previousCharacter)));
    if (startsQuote) {
      const start = position();
      const startOffset = offset;
      offset += 1;
      column += 1;
      let escaped = false;
      let closed = false;
      while (offset < source.length) {
        const current = source[offset];
        if (current === "\r" || current === "\n") {
          if (dialect === "program") break;
          offset += current === "\r" && source[offset + 1] === "\n" ? 2 : 1;
          line += 1;
          column = 1;
          escaped = false;
          continue;
        }
        offset += 1;
        column += 1;
        if (current === character && !escaped) {
          // In Activity conditions an apostrophe followed by a letter or digit closes nothing,
          // so the two in "rock 'n roll ... pop 'n rock" do not pair up.
          closed = !(dialect === "activity" && character === "'" && /[\p{L}\p{N}_]/u.test(source[offset] ?? ""));
          break;
        }
        escaped = current === "\\" && !escaped;
      }
      const lexeme = source.slice(startOffset, offset);
      if (!closed) {
        if (dialect === "activity") {
          // A lone quote inside an activity condition (e.g., join[rock 'n roll] or join[5" pipe])
          // stays a literal symbol; quoted-name positions like raise["E"] still require stringLiteral.
          offset = startOffset + 1;
          line = start.line;
          column = start.column + 1;
          pushToken(TOKEN_TYPES.conditionSymbol, character, start);
        } else {
          diagnostics.push(
            syntaxDiagnostic(
              "LEX_UNTERMINATED_STRING",
              "Unterminated string literal.",
              spanFrom(start),
            ),
          );
        }
      } else {
        pushToken(character === '"' ? TOKEN_TYPES.stringLiteral : TOKEN_TYPES.quotedCondition, lexeme, start);
      }
      continue;
    }

    if (source.startsWith(">>", offset)) {
      const start = position();
      offset += 2;
      column += 2;
      pushToken(TOKEN_TYPES.continuationChain, ">>", start);
      continue;
    }

    if (dialect === "program" && source.startsWith("==", offset)) {
      const start = position();
      const startOffset = offset;
      while (source[offset] === "=") {
        offset += 1;
        column += 1;
      }
      pushToken(TOKEN_TYPES.conditionSymbol, source.slice(startOffset, offset), start);
      continue;
    }

    if (character === "◉" || character === "©") {
      const start = position();
      offset += 1;
      column += 1;
      pushToken(
        character === "◉" ? TOKEN_TYPES.terminal : TOKEN_TYPES.continuationSymbol,
        character,
        start,
      );
      continue;
    }

    const punctuationType = PUNCTUATION[character];
    if (punctuationType) {
      const start = position();
      offset += 1;
      column += 1;
      pushToken(punctuationType, character, start);
      continue;
    }

    if (dialect === "program" && /^[!<>+\-*/&|%]$/.test(character)) {
      const start = position();
      const startOffset = offset;
      while (
        offset < source.length &&
        /^[!<>+\-*/&|%=]$/.test(source[offset])
      ) {
        offset += 1;
        column += 1;
      }
      pushToken(
        TOKEN_TYPES.conditionSymbol,
        source.slice(startOffset, offset),
        start,
      );
      continue;
    }

    const start = position();
    const symbol = String.fromCodePoint(source.codePointAt(offset)!);
    offset += symbol.length;
    column += symbol.length;
    if (dialect === "program") {
      diagnostics.push(syntaxDiagnostic(
        "LEX_UNEXPECTED_CHARACTER",
        `Unexpected character ${JSON.stringify(symbol)}.`,
        spanFrom(start),
      ));
    } else {
      pushToken(TOKEN_TYPES.conditionSymbol, symbol, start);
    }
  }

  const eofPosition = position();
  tokens.push({
    type: TOKEN_TYPES.eof,
    lexeme: "",
    span: { start: eofPosition, end: eofPosition },
  });

  return { tokens, diagnostics };
}
