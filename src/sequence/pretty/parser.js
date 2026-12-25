import { parseProcess } from "../../conversion/processLanguage";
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

// Project revised PA expressions that the legacy standalone dialect cannot read.
// Keep parentheses as subtree boundaries and never flatten a nested operand.
function projectProcess(node, source) {
  const result = projectNode(node, source);
  if (result.kind === "fragment" && node.kind !== "group") {
    result.span = [node.span.start.offset, node.span.end.offset];
  }
  return result;
}

function projectNode(node, source) {
  const children = node.children.map(child => projectProcess(child, source));
  const details = (node.details ?? []).map(item => item.text);
  const guard = value => value === "-" ? "" : value;
  switch (node.kind) {
    case "group": return children[0];
    case "marker": return { kind: "terminal", value: node.operator.text };
    case "ref": return { kind: "ref", name: node.reference.text, span: [node.reference.span.start.offset, node.reference.span.end.offset] };
    case "interaction":
      if (details.length) break;
      return { ...message(node.operator.text), span: [node.operator.span.start.offset, node.operator.span.end.offset] };
    case "region": {
      const attrs = node.attributes ?? [];
      if (attrs.length === 1 && attrs[0].text.startsWith('"'))
        return fragment("strict", children, { headerNote: JSON.parse(attrs[0].text) });
      break;
    }
    case "seq": case "par": case "strict": case "alt":
      return fragment(node.kind, children, { guards: (node.guards ?? []).map(g => guard(g.text)) });
    case "ignore": case "consider":
      return fragment(node.kind, children, { filter: details });
    case "opt": case "neg": case "assert": case "break": case "critical":
      return fragment(node.kind, children, { guards: details.map(guard) });
    case "loop": {
      const header = source.slice(node.span.start.offset, node.children[0].span.start.offset);
      const bounds = header.includes("[") ? details.slice(0, -1) : details;
      const condition = details.slice(bounds.length);
      return fragment("loop", children, {
        guards: condition.map(guard),
        ...(bounds.length ? { loopBounds: { ...(bounds.length === 2 ? { min: bounds[0] } : {}), max: bounds.at(-1) } } : {}),
      });
    }
  }
  throw new Error("Unsupported Sequence process node: " + node.kind);
}

export function parse(source, { revisedPA = false, officialProcess = false } = {}) {
  if (officialProcess) {
    const parsed = parseProcess(source);
    if (!parsed.ast) throw new Error(parsed.diagnostics.map(d => d.message).join("\n"));
    return projectProcess(parsed.ast, source);
  }
  const { ast, diagnostics } = parseExpression(source, "sequence");
  if (ast) return toSequenceAst(ast);
  if (revisedPA) {
    const revised = parseProcess(source);
    if (revised.ast) return projectProcess(revised.ast, source);
  }
  const { message, span } = diagnostics[0];
  throw new Error(`${message} at character ${(span?.start.offset ?? source.length) + 1}`);
}
