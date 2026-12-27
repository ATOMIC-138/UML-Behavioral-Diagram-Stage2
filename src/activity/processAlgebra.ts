import { checkProcessDocument } from '../conversion/processDocument';
import type { CheckOptions } from '../conversion/processCompatibility';
import type { ProcessNode } from '../conversion/processLanguage';
import { importPartitions } from './semanticPartitions';
import { lex } from "../conversion/core/language/lexer";
import { parseExpression, type StandaloneExpression } from "../conversion/core/language/standalone-parser";
import { TOKEN_TYPES } from "../conversion/core/language/token-types";

type ActivityAst =
  | { type: "prefix"; id: string; next: ActivityAst }
  | { type: "sequence" | "alt" | "par"; branches: ActivityAst[]; guards: string[] }
  | { type: "fork"; branches: ActivityAst[] }
  | { type: "join"; cond: string }
  | { type: "loop"; min: number | null; max: number | null; cond: string; body: ActivityAst }
  | { type: "ref" | "raise"; name: string }
  | { type: "group"; attrs: ActivityAstAttribute[]; body: ActivityAst }
  | { type: "continue" | "terminate"; symbol: string };

type ActivityAstAttribute =
  | { kind: "activityFinal" }
  | { kind: "swimlanes" | "inlane" | "notinlane"; group: string; names: string[]; object?: true }
  | { kind: "interrupt" | "accept" | "catch"; handlers: Array<{ event: string; body: ActivityAst }> };

function toActivityAst(node: StandaloneExpression): ActivityAst {
  switch (node.kind) {
    case "Continuation": return { type: "continue", symbol: node.marker ?? "C" };
    case "Terminal": return { type: "terminate", symbol: node.marker };
    case "Reference": return { type: "ref", name: node.target };
    case "Raise": return { type: "raise", name: node.name };
    case "Parenthesized": return toActivityAst(node.expression);
    case "Sequence": {
      let next = toActivityAst(node.elements[node.elements.length - 1]);
      for (let i = node.elements.length - 2; i >= 0; i--) {
        const head = node.elements[i];
        if (head.kind !== "Interaction") throw new Error("Expected an Activity prefix interaction.");
        // Retain the accepted source binding locally without changing the public AST.
        next = { type: "prefix", id: head.name, next };
        Object.defineProperty(next, "strictSource", { value: {
          offset: head.span.start.offset, operator: node.connectors?.[i] ?? "."
        } });
      }
      return next;
    }
    case "ContinuationChain":
      return Object.defineProperty({ type: "sequence" as const, branches: node.elements.map(toActivityAst), guards: [] },
        "strictSource", { value: { offset: node.span.start.offset, operator: ">>" } });
    case "Alternative":
      return { type: "alt", branches: node.branches.map(toActivityAst), guards: node.guards ?? [] };
    case "Parallel":
      return { type: "par", branches: node.branches.map(toActivityAst), guards: [] };
    case "Fork": return { type: "fork", branches: node.branches.map(toActivityAst) };
    case "Join": return { type: "join", cond: node.condition ?? "" };
    case "CombinedFragment":
      return {
        type: "loop",
        min: node.bounds?.min === undefined ? null : Number(node.bounds.min),
        max: node.bounds ? Number(node.bounds.max) : null,
        cond: node.guard ?? "",
        body: toActivityAst(node.expression),
      };
    case "ActivityGroup":
      return {
        type: "group",
        attrs: node.attrs.map(attr => "handlers" in attr
          ? { kind: attr.kind, handlers: attr.handlers.map(({ event, body }) => ({ event, body: toActivityAst(body) })) }
          : attr),
        body: toActivityAst(node.body),
      };
    default: throw new Error(`Unexpected Activity syntax node '${node.kind}'.`);
  }
}

// Adapt compatible revised chains when the standalone prefix grammar fails.
function revisedChain(source: string, context: Record<string, unknown> = {}): ActivityAst | null {
  const checked = checkProcessDocument(source, 'AD', { definitions: context.definitions as CheckOptions['definitions'] });
  if (!checked.compatible || !checked.ast) return null;
  let supportedChain = checked.ast.kind === 'interaction';
  function lower(node: ProcessNode): ActivityAst | null {
    const children = node.children.map(lower);
    if (children.some(child => !child)) return null;
    const branches = children as ActivityAst[];
    switch (node.kind) {
      case 'group': return branches[0];
      case 'ref': return node.reference ? {type:'ref', name:node.reference.text} : null;
      case 'interaction': return node.details?.length || branches.length ? null :
        {type:'prefix', id:node.operator.text, next:{type:'continue', symbol:'C'}};
      case 'marker': return {type:['C','©'].includes(node.operator.text) ? 'continue' : 'terminate', symbol:node.operator.text};
      case 'strict': {
        const operators = node.operators?.map(op=>({operator:op.text, offset:op.span.start.offset}));
        if (!operators || operators.length !== branches.length-1) return null;
        supportedChain = true;
        return Object.defineProperty({type:'sequence' as const, branches, guards:[]}, 'strictSource',
          {value:{...operators[0], operators}});
      }
      case 'loop': {
        const bounds: number[] = [];
        let cond = '';
        for (const detail of node.details ?? []) {
          if (source.slice(0, detail.span.start.offset).trimEnd().endsWith('[')) cond = detail.text;
          else bounds.push(Number(detail.text));
        }
        supportedChain = true;
        return { type:'loop', min:bounds.length === 2 ? bounds[0] : null,
          max:bounds.at(-1) ?? null, cond, body:branches[0] };
      }
      case 'alt': {
        const guards = node.guards?.map(g => g.text === '-' ? '' : g.text) ?? [];
        supportedChain = true;
        return { type: 'alt', branches, guards };
      }
      case 'par':
        supportedChain = true;
        return { type: 'par', branches, guards: [] };
      case 'fork': supportedChain = true; return {type:'fork',branches};
      case 'join': return {type:'join',cond:node.details?.[0]?.text ?? ''};
      case 'region': {
        if (!node.attributes?.length || branches.length!==1) return null;
        const attrs:ActivityAstAttribute[]=[];
        for (const attr of node.attributes) {
          const kind=attr.text;
          if (kind==='activityFinal') { attrs.push({kind}); continue; }
          if (kind!=='interrupt' && kind!=='accept' && kind!=='catch') return null;
          if (!attr.bodies.length || attr.bodies.length!==attr.values.length) return null;
          const handlers: {event:string;body:ActivityAst}[]=[];
          for (const [i,child] of attr.bodies.entries()) {
            const body=lower(child);
            if (!body) return null;
            const raw=attr.values[i].text;
            const event=kind==='catch' && raw.startsWith('"') ? JSON.parse(raw) : raw;
            handlers.push({event,body});
          }
          attrs.push({kind,handlers});
          supportedChain=true;
        }
        return {type:'group',attrs,body:branches[0]};
      }
      default: return null;
    }
  }
  const result = lower(checked.ast);
  return supportedChain ? result : null;
}

const processAlgebraSyntax = {
  revisedChain,
  parse(source: string) {
    const { ast, diagnostics } = parseExpression(source, "activity");
    return { ast: ast && toActivityAst(ast), diagnostics };
  },
  tokenize(source: string) {
    return lex(source, "activity").tokens
      .filter(token => token.type !== TOKEN_TYPES.eof)
      .map(token => ({ value: token.lexeme, pos: token.span.start.offset }));
  },
};

interface ActivityParserHost {
  PrettyAD?: { importPartitions?: typeof importPartitions; processAlgebraSyntax?: typeof processAlgebraSyntax };
}

// Register the Vite module before the classic PrettyAD script exposes its API.
export function installActivityParser(host: ActivityParserHost): void {
  Object.assign(host.PrettyAD ??= {}, { processAlgebraSyntax, importPartitions });
}
