import { parseExpression } from "../../conversion/core/language/standalone-parser";

const fragment = (op, operands, extra) => ({ kind: "fragment", op, operands, ...extra });
const message = id => ({ kind: "message", id });

function toSequenceAst(node) {
  switch (node.kind) {
    case "Interaction": return message(node.name);
    case "Continuation":
    case "Terminal": return { kind: "terminal", value: node.marker };
    case "Reference": return { kind: "ref", name: node.target };
    case "Parenthesized": return toSequenceAst(node.expression);
    case "WeakSequence": return fragment("seq", node.interactions.map(item => message(item.name)));
    case "Sequence": {
      let rest = toSequenceAst(node.elements.at(-1));
      // The Pretty adapter consumes prefixes as right-associated pairs.
      for (let i = node.connectors.length - 1; i >= 0; i--) {
        rest = {
          kind: "sequence",
          connector: node.connectors[i],
          items: [toSequenceAst(node.elements[i]), rest],
        };
      }
      return rest;
    }
    // Pretty Sequence treats a continuation chain as a strict fragment.
    case "ContinuationChain": return fragment("strict", node.elements.map(toSequenceAst), { guards: [] });
    case "Alternative": return fragment("alt", node.branches.map(toSequenceAst), { guards: node.guards ?? [] });
    case "Parallel": return fragment("par", node.branches.map(toSequenceAst), { guards: [] });
    case "CombinedFragment":
      return fragment(node.operator, [toSequenceAst(node.expression)], {
        guards: node.guard === undefined ? [] : [node.guard],
        filter: node.interactions ?? [],
        bounds: node.bounds ? `${node.bounds.min ?? "0"},${node.bounds.max}` : "",
        ...(node.bounds ? { loopBounds: { ...node.bounds } } : {}),
      });
    default: throw new Error(`Unexpected Sequence syntax node '${node.kind}'.`);
  }
}

export function parse(source) {
  const { ast, diagnostics } = parseExpression(source, "sequence");
  if (ast) return toSequenceAst(ast);
  const { message, span } = diagnostics[0];
  throw new Error(`${message} at character ${(span?.start.offset ?? source.length) + 1}`);
}
