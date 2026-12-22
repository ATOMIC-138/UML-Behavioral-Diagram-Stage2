import type { Diagnostic, SourceSpan } from "../shared/types";

export const TOKEN_TYPES = {
  identifier: "identifier",
  equals: "equals",
  dot: "dot",
  colon: "colon",
  continuationChain: "continuationChain",
  comma: "comma",
  leftParen: "leftParen",
  rightParen: "rightParen",
  leftBracket: "leftBracket",
  rightBracket: "rightBracket",
  leftBrace: "leftBrace",
  rightBrace: "rightBrace",
  stringLiteral: "stringLiteral",
  quotedCondition: "quotedCondition",
  numberLiteral: "numberLiteral",
  conditionSymbol: "conditionSymbol",
  terminal: "terminal",
  continuationSymbol: "continuationSymbol",
  alt: "alt",
  par: "par",
  seq: "seq",
  strict: "strict",
  ref: "ref",
  fork: "fork",
  join: "join",
  pseudo: "pseudo",
  entry: "entry",
  do: "do",
  exit: "exit",
  neg: "neg",
  assert: "assert",
  interrupt: "interrupt",
  defer: "defer",
  invariant: "invariant",
  guard: "guard",
  pre: "pre",
  post: "post",
  name: "name",
  behavior: "behavior",
  smd: "smd",
  newline: "newline",
  eof: "eof",
} as const;

export type TokenType = (typeof TOKEN_TYPES)[keyof typeof TOKEN_TYPES];

export interface Token {
  type: TokenType;
  lexeme: string;
  span: SourceSpan;
}

export interface LexResult {
  tokens: Token[];
  diagnostics: Diagnostic[];
}
