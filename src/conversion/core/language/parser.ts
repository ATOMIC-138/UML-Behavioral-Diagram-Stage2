import { splitArguments } from "../../../shared/interaction/signature";
import type { Diagnostic } from "../shared/types";
import type {
  AugmentedInteractionNode,
  CommonExpressionNode,
  EquationNode,
  ExpressionNode,
  InterruptRegionNode,
  ProgramNode,
  PseudostateNode,
  StateBehaviorNode,
  RegionAttribute,
  RegionNode,
} from "./ast";
import { ExpressionParser, mergeSpans } from "./expression-parser";
import { TOKEN_TYPES, type Token } from "./token-types";

export interface ParseResult {
  ast: ProgramNode | null;
  diagnostics: Diagnostic[];
}

class ProgramParser extends ExpressionParser<ExpressionNode> {
  constructor(source: string) {
    super(source, "program");
  }

  protected common(node: CommonExpressionNode<ExpressionNode>): ExpressionNode {
    return node;
  }

  protected parseSpecialPrimary(): ExpressionNode | null | undefined {
    if (this.match(TOKEN_TYPES.pseudo)) return this.parsePseudostate(this.previous());
    if (this.match(TOKEN_TYPES.entry)) return this.parseStateBehavior(this.previous(), "entry");
    if (this.match(TOKEN_TYPES.do)) return this.parseStateBehavior(this.previous(), "do");
    if (this.match(TOKEN_TYPES.exit)) return this.parseStateBehavior(this.previous(), "exit");
  }

  private parseStateBehavior(token: Token, behaviorKind: StateBehaviorNode["behaviorKind"]): StateBehaviorNode | null {
    if (!this.match(TOKEN_TYPES.leftParen)) {
      this.report("PARSE_STATE_BEHAVIOR_LEFT_PAREN", `Expected '(' after '${behaviorKind}'.`, this.peek());
      return null;
    }
    const behavior = this.parseExpression();
    if (!behavior) return null;
    if (!this.match(TOKEN_TYPES.colon)) {
      this.report("PARSE_STATE_BEHAVIOR_COLON", `Expected ':' after the ${behaviorKind} expression.`, this.peek());
      return null;
    }
    const owner = this.parseExpression();
    if (!owner) return null;
    const end = this.closeParen(`Expected ')' after the ${behaviorKind} state behavior.`, owner.span);
    return { kind: "StateBehavior", behaviorKind, behavior, owner, span: mergeSpans(token.span, end) };
  }

  protected parseSpecialGroup(open: Token): ExpressionNode | null | undefined {
    if (this.isAugmentedInteractionStart(this.peek())) return this.parseAugmentedInteraction(open);
    if (this.match(TOKEN_TYPES.leftBracket)) return this.parseRegion(open);
    if (this.match(TOKEN_TYPES.neg)) return this.parseFragment(open, "neg");
    if (this.match(TOKEN_TYPES.assert)) return this.parseFragment(open, "assert");
    if (this.match(TOKEN_TYPES.interrupt)) return this.parseInterruptRegion(open);
  }

  protected guardBranches(branches: ExpressionNode[], guards: string[], operator: Token): ExpressionNode[] | null {
    // Conversion consumes entry guards as augmented interactions.
    const guarded: ExpressionNode[] = [];
    for (const [index, branch] of branches.entries()) {
      const guard = guards[index];
      const entry = guard && guard !== "-" ? this.withEntryGuard(branch, guard) : branch;
      if (!entry) {
        return this.report("PARSE_UNSUPPORTED_GUARDED_BRANCH", "Each guarded branch must start with an interaction.", operator);
      }
      guarded.push(entry);
    }
    return guarded;
  }

  parse(): ParseResult {
    const equations: EquationNode[] = [];
    this.skipNewlines();

    while (!this.check(TOKEN_TYPES.eof)) {
      const equation = this.parseEquation();
      if (equation) {
        equations.push(equation);
      }

      if (!this.check(TOKEN_TYPES.newline) && !this.check(TOKEN_TYPES.eof)) {
        this.report(
          "PARSE_UNEXPECTED_TOKEN_AFTER_EXPRESSION",
          `Unexpected token ${JSON.stringify(this.peek().lexeme)} after the equation expression. Expected a new line or end of input.`,
          this.peek(),
        );
        this.synchronizeToNextLine();
      }
      this.skipNewlines();
      this.currentEquationName = undefined;
    }

    const eofSpan = this.peek().span;
    const program: ProgramNode = {
      kind: "Program",
      equations,
      span:
        equations.length > 0
          ? mergeSpans(equations[0].span, equations[equations.length - 1].span)
          : eofSpan,
    };

    return {
      ast: this.diagnostics.length === 0 ? program : null,
      diagnostics: this.diagnostics,
    };
  }

  private parseEquation(): EquationNode | null {
    if (!this.check(TOKEN_TYPES.identifier)) {
      this.report(
        "PARSE_EXPECTED_EQUATION_NAME",
        `Expected an equation name, but found ${this.describe(this.peek())}.`,
        this.peek(),
      );
      this.synchronizeToNextLine();
      return null;
    }

    const nameToken = this.advance();
    this.currentEquationName = nameToken.lexeme;

    if (!this.match(TOKEN_TYPES.equals)) {
      this.report(
        "PARSE_EXPECTED_EQUALS",
        `Equation ${JSON.stringify(nameToken.lexeme)} is missing '=' after its name.`,
        this.peek(),
      );
      this.synchronizeToNextLine();
      return null;
    }

    if (!this.canStartPrimary()) {
      this.report(
        "PARSE_EXPECTED_EXPRESSION",
        `Equation ${JSON.stringify(nameToken.lexeme)} requires a process expression after '='.`,
        this.peek(),
      );
      this.synchronizeToNextLine();
      return null;
    }

    const expression = this.parseExpression();
    if (!expression) {
      this.synchronizeToNextLine();
      return null;
    }

    return {
      kind: "Equation",
      name: nameToken.lexeme,
      nameSpan: nameToken.span,
      expression,
      span: mergeSpans(nameToken.span, expression.span),
    };
  }

  private withEntryGuard(node: ExpressionNode, guard: string): ExpressionNode | null {
    switch (node.kind) {
      case "Interaction":
        return {
          ...node,
          kind: "AugmentedInteraction",
          metadata: { condition: { guard }, wrapper: null, behavior: { specification: node.name } },
        };
      case "AugmentedInteraction": {
        const previous = node.metadata.condition?.guard;
        return {
          ...node,
          metadata: {
            ...node.metadata,
            condition: { guard: previous ? `(${guard}) && (${previous})` : guard },
          },
        };
      }
      case "Parenthesized":
      case "Region": {
        const expression = this.withEntryGuard(node.expression, guard);
        return expression && { ...node, expression };
      }
      case "Sequence":
      case "ContinuationChain": {
        const [first, ...rest] = node.elements;
        const entry = this.withEntryGuard(first, guard);
        return entry && { ...node, elements: [entry, ...rest] };
      }
      default:
        return null;
    }
  }

  private parseAugmentedInteraction(
    leftParen: Token,
  ): AugmentedInteractionNode | null {
    let condition: AugmentedInteractionNode["metadata"]["condition"] = null;
    if (this.matchLexeme("-")) {
      // Explicitly absent condition.
    } else if (this.matchLexeme("on")) {
      const start = this.peek().span.end.offset;
      const parts = this.readConditions("on", "list");
      if (!parts) return null;
      // Preserve trigger spelling (quoted event names, nested arguments).
      const end = this.previous().span.start.offset;
      condition = { triggers: splitArguments(this.source.slice(start, end), true) };
      if (this.match(TOKEN_TYPES.guard)) {
        const guard = this.parseBracketText("guard");
        if (guard === null) return null;
        condition.guard = guard;
      }
    } else if (this.match(TOKEN_TYPES.guard)) {
      const guard = this.parseBracketText("guard");
      if (guard === null) return null;
      condition = { guard };
    } else {
      this.report(
        "PARSE_EXPECTED_INTERACTION_CONDITION",
        "Expected '-', on[triggers] or guard[condition] as the augmented-interaction condition.",
        this.peek(),
      );
      return null;
    }

    if (!this.match(TOKEN_TYPES.comma)) {
      this.report(
        "PARSE_EXPECTED_INTERACTION_SEPARATOR",
        "Expected ',' after the augmented-interaction condition.",
        this.peek(),
      );
      return null;
    }

    let wrapper: AugmentedInteractionNode["metadata"]["wrapper"] = null;
    if (this.matchLexeme("-")) {
      // Explicitly absent wrapper.
    } else {
      const parsedWrapper: NonNullable<
        AugmentedInteractionNode["metadata"]["wrapper"]
      > = {};
      if (this.match(TOKEN_TYPES.pre)) {
        const pre = this.parseCodeString("pre");
        if (pre === null) return null;
        parsedWrapper.pre = pre;
      }
      if (this.match(TOKEN_TYPES.post)) {
        const post = this.parseCodeString("post");
        if (post === null) return null;
        parsedWrapper.post = post;
      }
      if (parsedWrapper.pre === undefined && parsedWrapper.post === undefined) {
        this.report(
          "PARSE_EXPECTED_INTERACTION_WRAPPER",
          "Expected '-', pre[code], post[code], or both wrapper fields.",
          this.peek(),
        );
        return null;
      }
      wrapper = parsedWrapper;
    }

    if (!this.match(TOKEN_TYPES.comma)) {
      this.report(
        "PARSE_EXPECTED_INTERACTION_SEPARATOR",
        "Expected ',' after the augmented-interaction wrapper.",
        this.peek(),
      );
      return null;
    }

    const behavior: AugmentedInteractionNode["metadata"]["behavior"] = {};
    if (this.match(TOKEN_TYPES.name)) {
      if (!this.match(TOKEN_TYPES.leftBracket)) {
        this.report(
          "PARSE_EXPECTED_LEFT_BRACKET",
          "Expected '[' after 'name'.",
          this.peek(),
        );
        return null;
      }
      if (
        !this.match(TOKEN_TYPES.identifier) &&
        !this.match(TOKEN_TYPES.stringLiteral)
      ) {
        this.report(
          "PARSE_EXPECTED_INTERACTION_NAME",
          "Expected an interaction name in name[...].",
          this.peek(),
        );
        return null;
      }
      behavior.name = this.tokenText(this.previous());
      if (this.match(TOKEN_TYPES.comma)) {
        if (!this.match(TOKEN_TYPES.smd) || !this.match(TOKEN_TYPES.colon)) {
          this.report(
            "PARSE_EXPECTED_SMD_NAME",
            "Expected 'smd: name' after the interaction name.",
            this.peek(),
          );
          return null;
        }
        if (
          !this.match(TOKEN_TYPES.identifier) &&
          !this.match(TOKEN_TYPES.stringLiteral)
        ) {
          this.report(
            "PARSE_EXPECTED_SMD_NAME",
            "Expected a state-machine display name after 'smd:'.",
            this.peek(),
          );
          return null;
        }
        behavior.smdName = this.tokenText(this.previous());
      }
      if (!this.match(TOKEN_TYPES.rightBracket)) {
        this.report(
          "PARSE_EXPECTED_RIGHT_BRACKET",
          "Expected ']' after the interaction name.",
          this.peek(),
        );
        return null;
      }
      if (this.match(TOKEN_TYPES.comma)) {
        if (!this.match(TOKEN_TYPES.behavior)) {
          this.report(
            "PARSE_EXPECTED_BEHAVIOR",
            "Expected behavior[...] after the name field.",
            this.peek(),
          );
          return null;
        }
        const specification = this.parseBracketText("behavior");
        if (specification === null) return null;
        behavior.specification = specification;
        const reference = /^ref\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(
          specification,
        );
        if (reference) behavior.reference = reference[1];
      }
    } else if (this.match(TOKEN_TYPES.behavior)) {
      const specification = this.parseBracketText("behavior");
      if (specification === null) return null;
      behavior.specification = specification;
      const reference = /^ref\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(
        specification,
      );
      if (reference) behavior.reference = reference[1];
    } else {
      this.report(
        "PARSE_EXPECTED_BEHAVIOR",
        "Expected name[...] or behavior[...] in the augmented-interaction behavior field.",
        this.peek(),
      );
      return null;
    }

    const end = this.closeParen(
      "Expected ')' to close the augmented interaction.",
      this.previous().span,
    );
    const displayName =
      behavior.name ?? behavior.smdName ?? behavior.specification ?? "interaction";
    return {
      kind: "AugmentedInteraction",
      name: displayName,
      metadata: { condition, wrapper, behavior },
      span: mergeSpans(leftParen.span, end),
    };
  }

  private parseCodeString(owner: "pre" | "post"): string | null {
    if (!this.match(TOKEN_TYPES.leftBracket)) {
      this.report(
        "PARSE_EXPECTED_LEFT_BRACKET",
        `Expected '[' after '${owner}'.`,
        this.peek(),
      );
      return null;
    }
    if (!this.match(TOKEN_TYPES.stringLiteral)) {
      this.report(
        "PARSE_EXPECTED_CODE_STRING",
        `Expected a quoted code string in ${owner}[...].`,
        this.peek(),
      );
      return null;
    }
    const value = this.tokenText(this.previous());
    if (!this.match(TOKEN_TYPES.rightBracket)) {
      this.report(
        "PARSE_EXPECTED_RIGHT_BRACKET",
        `Expected ']' after the ${owner} code string.`,
        this.peek(),
      );
      return null;
    }
    return value;
  }

  private tokenText(token: Token): string {
    if (token.type !== TOKEN_TYPES.stringLiteral) return token.lexeme;
    try {
      return JSON.parse(token.lexeme) as string;
    } catch {
      return token.lexeme.slice(1, -1);
    }
  }

  private isAugmentedInteractionStart(token: Token): boolean {
    return token.type === TOKEN_TYPES.guard || token.lexeme === "-" || (token.lexeme === "on" && this.peek(1).lexeme === "[");
  }

  private parsePseudostate(pseudoToken: Token): PseudostateNode | null {
    if (!this.match(TOKEN_TYPES.leftParen)) {
      this.report("PARSE_EXPECTED_LEFT_PAREN", "Expected '(' after 'pseudo'.", this.peek());
      return null;
    }
    if (
      !this.match(TOKEN_TYPES.identifier) &&
      !this.match(TOKEN_TYPES.fork) &&
      !this.match(TOKEN_TYPES.join)
    ) {
      this.report(
        "PARSE_EXPECTED_PSEUDOSTATE_TYPE",
        "Expected a pseudostate type after 'pseudo('.",
        this.peek(),
      );
      return null;
    }
    const typeToken = this.previous();
    if (!this.match(TOKEN_TYPES.colon)) {
      if (typeToken.lexeme === "terminate" && this.match(TOKEN_TYPES.rightParen)) {
        const end = this.previous().span;
        return {
          kind: "Pseudostate",
          pseudostateType: typeToken.lexeme,
          branches: [],
          span: mergeSpans(pseudoToken.span, end),
        };
      }
      this.report("PARSE_EXPECTED_COLON", "Expected ':' after the pseudostate type.", this.peek());
      return null;
    }

    const branches: ExpressionNode[] = [];
    do {
      if (!this.canStartPrimary()) {
        this.report("PARSE_EXPECTED_EXPRESSION", "Expected a pseudostate branch expression.", this.peek());
        return null;
      }
      const branch = this.parseExpression();
      if (!branch) return null;
      branches.push(branch);
    } while (this.match(TOKEN_TYPES.comma));

    const end = this.closeParen("Expected ')' to close the pseudostate.", branches[branches.length - 1].span);
    return {
      kind: "Pseudostate",
      pseudostateType: typeToken.lexeme,
      branches,
      span: mergeSpans(pseudoToken.span, end),
    };
  }

  private parseRegion(leftParen: Token): RegionNode | null {
    const attributes: RegionAttribute[] = [];
    if (!this.check(TOKEN_TYPES.rightBracket)) {
      do {
        const attribute = this.parseRegionAttribute();
        if (!attribute) return null;
        attributes.push(attribute);
      } while (this.match(TOKEN_TYPES.comma));
    }
    if (!this.match(TOKEN_TYPES.rightBracket)) {
      this.report("PARSE_EXPECTED_RIGHT_BRACKET", "Expected ']' after region attributes.", this.peek());
      return null;
    }
    if (!this.match(TOKEN_TYPES.colon)) {
      this.report("PARSE_EXPECTED_COLON", "Expected ':' after the region attribute list.", this.peek());
      return null;
    }
    const expression = this.parseExpression();
    if (!expression) return null;
    const end = this.closeParen("Expected ')' to close the region.", expression.span);
    return {
      kind: "Region",
      attributes,
      expression,
      span: mergeSpans(leftParen.span, end),
    };
  }

  private parseRegionAttribute(): RegionAttribute | null {
    if (this.match(TOKEN_TYPES.stringLiteral)) {
      const token = this.previous();
      let value = token.lexeme.slice(1, -1);
      try {
        value = JSON.parse(token.lexeme) as string;
      } catch {
        // The lexer already guarantees closing quotes; retain the literal body.
      }
      return { kind: "name", value, span: token.span };
    }
    if (this.match(TOKEN_TYPES.defer)) {
      const start = this.previous();
      if (!this.match(TOKEN_TYPES.leftBracket)) {
        this.report("PARSE_EXPECTED_LEFT_BRACKET", "Expected '[' after 'defer'.", this.peek());
        return null;
      }
      const events: string[] = [];
      do {
        if (!this.match(TOKEN_TYPES.identifier)) {
          this.report("PARSE_EXPECTED_EVENT", "Expected an event name in defer[...].", this.peek());
          return null;
        }
        events.push(this.previous().lexeme);
      } while (this.match(TOKEN_TYPES.comma));
      if (!this.match(TOKEN_TYPES.rightBracket)) {
        this.report("PARSE_EXPECTED_RIGHT_BRACKET", "Expected ']' after deferred events.", this.peek());
        return null;
      }
      return { kind: "defer", events, span: mergeSpans(start.span, this.previous().span) };
    }
    if (this.match(TOKEN_TYPES.invariant)) {
      const start = this.previous();
      const condition = this.parseBracketText("invariant");
      if (condition === null) return null;
      return { kind: "invariant", condition, span: mergeSpans(start.span, this.previous().span) };
    }
    this.report("PARSE_EXPECTED_REGION_ATTRIBUTE", "Expected a quoted region name, defer[...], or invariant[...].", this.peek());
    return null;
  }

  private parseInterruptRegion(leftParen: Token): InterruptRegionNode | null {
    if (!this.match(TOKEN_TYPES.leftBracket)) {
      this.report("PARSE_EXPECTED_LEFT_BRACKET", "Expected '[' after 'interrupt'.", this.peek());
      return null;
    }
    const handlers: InterruptRegionNode["handlers"] = [];
    do {
      if (!this.match(TOKEN_TYPES.identifier)) {
        this.report("PARSE_EXPECTED_EVENT", "Expected an interrupt trigger name.", this.peek());
        return null;
      }
      const trigger = this.previous();
      if (!this.match(TOKEN_TYPES.colon)) {
        this.report("PARSE_EXPECTED_COLON", "Expected ':' after the interrupt trigger.", this.peek());
        return null;
      }
      const expression = this.parseExpression();
      if (!expression) return null;
      handlers.push({
        trigger: trigger.lexeme,
        expression,
        span: mergeSpans(trigger.span, expression.span),
      });
    } while (this.match(TOKEN_TYPES.comma));
    if (!this.match(TOKEN_TYPES.rightBracket)) {
      this.report("PARSE_EXPECTED_RIGHT_BRACKET", "Expected ']' after interrupt handlers.", this.peek());
      return null;
    }
    if (!this.match(TOKEN_TYPES.colon)) {
      this.report("PARSE_EXPECTED_COLON", "Expected ':' before the interruptible body.", this.peek());
      return null;
    }
    const body = this.parseExpression();
    if (!body) return null;
    const end = this.closeParen("Expected ')' to close the interruptible region.", body.span);
    return {
      kind: "InterruptRegion",
      handlers,
      body,
      span: mergeSpans(leftParen.span, end),
    };
  }

  private parseBracketText(owner: string): string | null {
    return this.readConditions(owner, "text")?.[0] ?? null;
  }

  private synchronizeToNextLine(): void {
    while (!this.check(TOKEN_TYPES.newline) && !this.check(TOKEN_TYPES.eof)) this.advance();
  }

  private skipNewlines(): void {
    while (this.match(TOKEN_TYPES.newline)) {
      // Empty lines separate equations and carry no syntax meaning.
    }
  }
}

export function parseProgram(source: string): ParseResult {
  return new ProgramParser(source).parse();
}
