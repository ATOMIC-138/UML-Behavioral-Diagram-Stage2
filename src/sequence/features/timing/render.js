import { point, geometryKey, markTarget, resolve } from "../../contracts/foundation.js";
import { isConstraint } from "./kinds.js";

function label(model, r) {
  if (!isConstraint(r.kind)) return r.name;
  const ref = r.observation && resolve(model, r.observation)?.record.name;
  const range = r.lower !== undefined || r.upper !== undefined
    ? "[" + (r.lower ?? "−∞") + " … " + (r.upper ?? "∞") + "]" : "";
  const limit = [r.expression, range, r.unit].filter(Boolean).join(" ");
  return (ref ? ref + "  " : "") + "{" + limit + "}";
}

// Presentation emits outer-to-inner translate/scale pairs. Apply innermost first.
function locate(target, view) {
  const p = view.point(target);
  const style = view.presentation(view.hierarchy.messageChain(target.id));
  if (!p || !style) return;
  return { ...style.mapPoint(p), opacity: style.opacity };
}

export function measure(model, geometry, view, records) {
  const local = { ...view, point: t => point(model, t, geometry) };
  const rows = [];
  for (const record of records) {
    const points = record.targets.map(t => locate(t, local));
    if (points.some(p => !p)) continue;
    const mid = (points[0].y + points.at(-1).y) / 2;
    rows.push({ record, points, mid });
  }

  rows.sort((a, b) => a.mid - b.mid);
  const left = view.elements.canvas.width;
  const textX = left + 22 + rows.length * 12;
  let bottom = 20;
  for (const [i, row] of rows.entries()) {
    bottom = Math.max(row.mid, bottom + 26);
    row.x = left + i * 12;
    row.y = bottom;
    geometry.set(geometryKey(row.record), { x: textX - 6, y: bottom });
  }
  view.elements.timing = { rows, textX, bottom };
}

export function render(model, view) {
  const { svg, elements: { canvas, timing }, doc, createSvgElement, interactive } = view;
  const { rows, textX, bottom } = timing;
  if (!rows.length) return;
  for (const { record, points, mid, x, y } of rows) {
    const color = isConstraint(record.kind) ? "#99440b" : "#006865";
    const group = createSvgElement(doc, "g", {
      "data-timing": record.kind, opacity: Math.min(...points.map(p => p.opacity)),
      cursor: interactive ? "pointer" : "default"
    });
    if (interactive) markTarget(group, model, { kind: record.kind, id: record.id });
    svg.appendChild(group);
    const add = (tag, attrs) => group.appendChild(createSvgElement(doc, tag, attrs));
    for (const [j, p] of points.entries()) {
      add("line", { x1: p.x, y1: p.y, x2: x, y2: p.y, stroke: color,
        "stroke-dasharray": "3 5", "pointer-events": "none" });
      add("circle", { cx: p.x, cy: p.y, r: 4, stroke: color, fill: j ? color : "white" });
    }
    if (points.length === 2) {
      const [a, b] = points;
      const dy = Math.sign(b.y - a.y) * 6;
      const d = dy ? `M${x} ${a.y} V${b.y} m-4 ${-dy} l4 ${dy} l4 ${-dy}`
        : `M${x - 4} ${a.y} h8 m-4 -4 v8`;
      add("path", { d,
        stroke: color, fill: "none", "stroke-width": 1.6 });
    }
    add("path", { d: `M${x} ${mid} L${textX - 6} ${y}`, stroke: color, fill: "none" });
    const value = label(model, record);
    const text = createSvgElement(doc, "text", { x: textX, y: y + 5, fill: color,
      "font-family": "sans-serif", "font-size": 14 });
    text.textContent = value;
    group.appendChild(text);
    canvas.width = Math.max(canvas.width, textX + value.length * 14 + 20);
  }
  canvas.height = Math.max(canvas.height, bottom + 24);
  svg.setAttribute("width", canvas.width);
  svg.setAttribute("height", canvas.height);
  svg.setAttribute("viewBox", `0 0 ${canvas.width} ${canvas.height}`);
}
