import { geometryKey, markTarget, point, resolve } from "../../contracts/foundation.js";
import { getGatePosition, INK, PAPER } from "../../renderer/umlPrimitives.js";

function visible(model, view, target) {
  const { hierarchy } = view;
  let chain = [];
  if (target.kind === "message") chain = hierarchy.messageChain(target.id);
  if (target.kind === "operand") chain = hierarchy.chain(resolve(model, target).record.frameId);
  if (target.kind === "frame") chain = hierarchy.chain(target.id);
  return view.presentation(chain);
}

export function measure(model, geometry, view) {
  const { boundaries, canvas } = view.elements;
  for (const [key, p] of view.elements.executionEnds) {
    if (!geometry.has(key)) geometry.set(key, p);
  }
  const groups = new Map();
  for (const gate of model.meta.afo.records.filter(r => r.kind === "gate")) {
    const { scope, side } = gate;
    const boundary = scope?.kind === "operand"
      ? { kind: "frame", id: resolve(model, scope).record.frameId } : scope;
    const box = boundary ? boundaries.get(geometryKey(boundary)) :
      { x: 10, y: 8, width: canvas.width - 20, height: canvas.height - 18 };
    if (!box || !["left", "right", "top", "bottom"].includes(side)) continue;
    const key = JSON.stringify([boundary?.kind, boundary?.id, side]);
    if (!groups.has(key)) groups.set(key, { box, gates: [] });
    groups.get(key).gates.push(gate);
  }
  for (const { box, gates } of groups.values()) {
    gates.forEach((gate, i) => {
      let offset = (i + 1) / (gates.length + 1);
      if (!gate.scope && gates.length === 1 && ["left", "right"].includes(gate.side)) {
        const event = gate.targets?.[0];
        const p = event && point(model, event, geometry);
        if (p) offset = Math.max(0.08, Math.min(0.96, (p.y - box.y) / box.height));
      }
      geometry.set(geometryKey(gate), getGatePosition(box, { side: gate.side, offset }));
    });
  }
  for (const event of model.messages) {
    const presentation = visible(model, view, { kind: "message", id: event.id });
    if (!presentation?.transform) continue;
    for (const end of ["send", "receive"]) {
      const t = { kind: "message", id: event.id, end };
      const p = point(model, t, geometry);
      if (p) geometry.set(geometryKey(t), presentation.mapPoint(p));
    }
  }
}

export function render(model, view) {
  const { svg, doc, createSvgElement, interactive } = view;
  for (const record of model.meta.afo.records) {
    const gate = record.kind === "gate";
    if (!gate && record.kind !== "ordering") continue;
    const [from, to] = record.targets ?? [];
    if (!from || (!gate && !to)) continue;
    const a = view.point(from), b = view.point(gate ? record : to);
    const presentations = [from, gate ? null : to, record.scope].filter(Boolean)
      .map(t => visible(model, view, t));
    if (!a || !b || presentations.includes(null)) continue;
    const group = createSvgElement(doc, "g", {
      class: "dsd-" + record.kind, opacity: Math.min(...presentations.map(p => p.opacity))
    });
    if (interactive) {
      markTarget(group, model, record);
      group.setAttribute("cursor", "pointer");
    }
    const add = (tag, attrs) => group.appendChild(createSvgElement(doc, tag, attrs));
    add("title").textContent = gate
      ? [record.role, record.name, from.id, from.end, to?.id, record.formal?.diagramId, record.formal?.id].filter(Boolean).join(" ")
      : from.id + "." + from.end + " → " + to.id + "." + to.end;
    const dx = b.x - a.x, dy = b.y - a.y;
    // Bend away from lifelines and labels, including vertically aligned events.
    const bend = Math.abs(dx) < 20 ? 44 : 0;
    const cx = (a.x + b.x) / 2 + bend;
    const cy = (a.y + b.y) / 2 + (bend ? 0 : 28);
    const start = `M ${a.x} ${a.y}`;
    let d = `${start} Q ${cx} ${cy} ${b.x} ${b.y}`;
    if (gate) {
      const horizontal = ["left", "right"].includes(record.side);
      const direction = ["left", "top"].includes(record.side) ? -1 : 1;
      const lane = direction * (record.scope ? 18 : -18);
      d = horizontal
        ? `${start} H ${b.x + lane} V ${b.y} H ${b.x}`
        : `${start} V ${b.y + lane} H ${b.x} V ${b.y}`;
    }
    if (interactive) add("path", { d, stroke: "transparent", "stroke-width": 10, fill: "none" });
    add("path", { d, stroke: INK, "stroke-width": 1.6, fill: "none",
      ...(gate ? {} : { "stroke-dasharray": "3 4" }) });
    if (gate) {
      add("rect", { x: b.x - 5, y: b.y - 5, width: 10, height: 10,
        stroke: INK, fill: record.role === "formal" ? PAPER : INK });
      const right = record.side === "right";
      const label = add("text", { x: b.x + (right ? -9 : 9), y: b.y + (record.side === "top" ? 16 : -7),
        "text-anchor": right ? "end" : "start", "font-size": 12,
        stroke: PAPER, "stroke-width": 3, "paint-order": "stroke", fill: INK });
      label.textContent = record.name || record.role;
    } else {
      const degrees = Math.atan2(b.y - cy, b.x - cx) * 180 / Math.PI;
      add("path", { d: "M -10 -5 L 0 0 L -10 5", stroke: INK, fill: "none", "stroke-width": 2,
        transform: "translate(" + b.x + " " + b.y + ") rotate(" + degrees + ")" });
    }
    svg.appendChild(group);
  }
}
