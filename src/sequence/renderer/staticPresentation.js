import { parseProcess } from "../../conversion/processLanguage";
import { readInteractionLibrary } from "../../shared/interaction/library";
import { INK } from "./umlPrimitives.js";

// The legacy parser's withEntryGuard projects an alt guard onto its first
// interaction. Only suppress a display copy for an exact, flat source match.
// Equality alone does not establish provenance (manual guards, IUTs, etc.).
export function projectedGuardIds(model) {
  const ids = new Set();
  const { meta, fragments, messages } = model;
  const context = meta?.context;
  if (typeof meta?.source !== "string" || !meta.source || meta.sourceStale || meta.afo || !context?.interactions ||
      context.sourceMap || context.libraryLink || context.iut || context.libraries ||
      fragments?.length !== 1 || fragments[0].type !== "alt") return ids;
  const operands = fragments[0].operands;
  if (!operands?.length || messages?.length !== operands.length) return ids;
  const { ast, diagnostics } = parseProcess(meta.source);
  if (diagnostics.length || ast?.kind !== "alt" || ast.guards?.length !== operands.length ||
      ast.children.length !== operands.length) return ids;
  const definitions = readInteractionLibrary(context);
  for (const [i, child] of ast.children.entries()) {
    const op = operands[i], msg = messages[i];
    if (child.kind !== "interaction" || child.operator.text !== msg.interaction ||
        op.messageIds?.length !== 1 || op.messageIds[0] !== msg.id ||
        ast.guards[i].text !== op.guard) return new Set();
    const def = context.interactions[msg.interaction];
    if (def && !definitions[msg.interaction]?.guard && !def.guard && !def.condition &&
        !def.conditionId && !def.conditionRefId && !msg.conditionId && !msg.conditionRefId &&
        !msg.condition && msg.guard && msg.guard === op.guard) ids.add(msg.id);
  }
  return ids;
}

// Read actual SVG bars, including executions added by occurrence extensions.
// Both the virtual SVG serializer and the browser expose these attributes.
export function activationEdges(...layers) {
  const byLine = new Map();
  for (const layer of layers) for (const rect of layer.children) {
    if (rect.localName !== "rect") continue;
    const id = rect.getAttribute("data-lifeline-id");
    const x = Number(rect.getAttribute("x")), y = Number(rect.getAttribute("y"));
    if (!byLine.has(id)) byLine.set(id, []);
    byLine.get(id).push({ x, y, right: x + Number(rect.getAttribute("width")),
      bottom: y + Number(rect.getAttribute("height")), transform: rect.getAttribute("transform") || "" });
  }
  return (id, center, y, side, transform) => {
    let edge = center;
    for (const bar of byLine.get(id) || []) {
      if (bar.transform !== transform || y < bar.y || y > bar.bottom) continue;
      edge = side > 0 ? Math.max(edge, bar.right) : Math.min(edge, bar.x);
    }
    return edge;
  };
}

// Feature layers may use accent colors in the editor. Keep white masks,
// transparent hit areas and unpainted paths intact in static output.
export function publicationInk(node) {
  for (const attr of ["stroke", "fill"]) {
    const value = node.getAttribute(attr);
    if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) && !/^#(?:fff|ffffff)$/i.test(value)) {
      node.setAttribute(attr, INK);
    }
  }
  for (const child of node.children) publicationInk(child);
}
