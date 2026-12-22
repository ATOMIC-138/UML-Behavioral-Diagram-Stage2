import { geometryKey, markTarget, point, registerFeature } from "../../contracts/foundation.js";
import { drawActivation } from "../../renderer/umlPrimitives.js";
import { occurrences, spans, projectExecutions } from "./model.js";
export * from "./model.js";
export { bindControls } from "./controls.js";

const boundary = (id, end) => ({ kind: "execution", id, end });
const visibility = (view, event) => view.presentation(view.hierarchy.messageChain(event.id));

export function measure(model, geometry, view) {
  for (const event of occurrences(model)) {
    const display = visibility(view, event);
    const p = point(model, event, geometry);
    if (!display || !p) continue;
    const absolute = display.transforms.reduceRight(({ x, y }, t) =>
      ({ x: t.x + x * t.scale, y: t.y + y * t.scale }), p);
    geometry.set(geometryKey(event), absolute);
  }

  const intervals = [];
  for (const { id, targets: [, start, finish] } of spans(model)) {
    const display = visibility(view, start);
    if (!display || display.transform !== visibility(view, finish)?.transform) continue;
    const a = point(model, start, geometry), b = point(model, finish, geometry);
    if (!a || !b || b.y <= a.y || a.x !== b.x) continue;
    const act = model.activations.find(item => item.id === id);
    intervals.push({ act, a, b, scale: display.transforms.reduce((s, t) => s * t.scale, 1) });
  }

  // Place enclosing executions first. Reuse a lane only after its last finish.
  const lanes = new Map();
  intervals.sort((u, v) => u.a.y - v.a.y || v.b.y - u.b.y);
  for (const { act, a, b, scale } of intervals) {
    const ends = lanes.get(act.lifeline) ?? new Map();
    let level = act.level ?? 0;
    while (ends.get(level) >= a.y) level++;
    ends.set(level, b.y);
    lanes.set(act.lifeline, ends);
    const x = a.x + level * 6 * scale;
    geometry.set(geometryKey(boundary(act.id, "start")), { x, y: a.y });
    geometry.set(geometryKey(boundary(act.id, "finish")), { x, y: b.y });
  }
}

function render(model, view) {
  function handle(target, p, offset = 0) {
    if (!view.interactive || !p) return;
    const node = view.createSvgElement(view.doc, "circle", {
      cx: p.x + offset, cy: p.y, r: 3, fill: offset ? "#fff" : "#2563eb",
      stroke: "#1e40af", cursor: "pointer", "aria-label": target.id + " " + target.end,
    });
    markTarget(node, model, target);
    view.svg.appendChild(node);
  }
  for (const { id, targets: [owner, start, finish] } of spans(model)) {
    const a = view.point(boundary(id, "start")), b = view.point(boundary(id, "finish"));
    if (!a || !b) continue;
    const display = visibility(view, start);
    const scale = display.transforms.reduce((s, t) => s * t.scale, 1);
    const level = Math.round((a.x - view.point(start).x) / (6 * scale));
    const layer = display.transform ? view.compactActivationLayer : view.activationLayer;
    const rect = drawActivation(layer, model.activations.find(act => act.id === id), {
      x: a.x, startY: a.y, endY: b.y, width: 12 * scale,
    });
    rect.setAttribute("height", b.y - a.y);
    rect.setAttribute("data-level", level);
    rect.setAttribute("opacity", Math.min(display.opacity, visibility(view, finish).opacity));
    if (view.interactive) markTarget(rect, model, owner);
    handle(boundary(id, "start"), a, 6 * scale);
    handle(boundary(id, "finish"), b, 6 * scale);
  }
  if (view.interactive) {
    for (const event of occurrences(model)) {
      if (visibility(view, event)) handle(event, view.point(event));
    }
  }
}

export function install() {
  return registerFeature("occurrences", { project: projectExecutions, measure, render });
}
