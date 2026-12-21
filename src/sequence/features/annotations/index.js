import { geometryKey, markTarget, registerFeature, resolve } from "../../contracts/foundation.js";
import { drawNote } from "../../renderer/umlPrimitives.js";
import { annotationBoxes, branch } from "./layout.js";
import { identity, isAnnotation, projectAnnotations, records } from "./model.js";

function measure(model, geometry) {
  for (const [key, box] of annotationBoxes(model)) {
    geometry.set(key, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
}

// Respect earlier O1/F3 measurements. Supply fallbacks for legacy layouts.
function anchor(model, target, view) {
  const hit = resolve(model, target);
  if (!hit) return;
  const row = hit.record;
  const { hierarchy, presentation } = view;
  let chain = hierarchy.chain(row.parentFragmentId ?? row.parentId);
  if (target.kind === "message") chain = hierarchy.messageChain(target.id);
  if (target.kind === "ref") chain = hierarchy.referenceChain(target.id);
  if (row.scope || target.kind === "operand") {
    chain = hierarchy.chain(branch(model, row.scope ?? target).frame?.id);
  }
  const style = presentation(chain);
  if (!style) return;
  if (["execution", "gate"].includes(target.kind) && view.point(target)) return view.point(target);
  const p = localPoint(model, view, row, target);
  return p && style.mapPoint(p);
}

function localPoint(model, view, row, target) {
  const point = view.point(target);
  if (point) return point;
  const xOf = id => model.lifelines.find(l => l.id === id)?.x;
  switch (target.kind) {
    case "lifeline": return { x: row.x, y: 80 };
    case "message": {
      const xs = [xOf(row.sender), xOf(row.receiver)].filter(Number.isFinite);
      if (xs.length) return { x: (xs[0] + xs.at(-1)) / 2, y: row.y };
      break;
    }
    case "execution": {
      const msgY = id => model.messages.find(m => m.id === id)?.y;
      const start = msgY(row.startMessageId) ?? row.startY;
      const last = model.messages.find(m => m.id === row.endMessageId);
      const loop = last && last.id === row.startMessageId && last.sender === last.receiver;
      const finish = Math.max(start + 16, (last?.y ?? row.endY) + (loop ? 28 : 0));
      const y = target.end === "start" ? start : target.end === "finish" ? finish : (start + finish) / 2;
      return { x: xOf(row.lifeline) + (row.level ?? 0) * 6, y };
    }
    case "operand": {
      const { frame, index } = branch(model, target);
      return { x: frame.x, y: index ? frame.dividers[index - 1] : frame.y + 24 };
    }
  }
}

function render(model, view) {
  const { svg, createSvgElement, doc, interactive, hierarchy, presentation, elements } = view;
  const boxes = annotationBoxes(model);
  if (!boxes.size) return;
  const make = (tag, attrs) => createSvgElement(doc, tag, attrs);
  const links = elements.annotationLinks;
  for (const item of records(model).filter(isAnnotation)) {
    const key = identity(item);
    const box = boxes.get(geometryKey(key));
    const { x, y, width, height, label } = box;
    const scope = branch(model, item.scope).frame;
    const event = item.targets.find(t => t.kind === "message");
    const chain = scope ? hierarchy.chain(scope.id) : event && label ? hierarchy.messageChain(event.id) : [];
    const style = presentation(chain);
    if (!style) continue;
    let group;
    if (label) {
      group = make("g", {});
      svg.appendChild(group);
      group.appendChild(make("rect", { x, y, width, height, rx: item.kind === "continuation" ? 13 : 5,
        fill: "white", stroke: "#222" }));
      const text = make("text", { x: x + width / 2, y: y + 17, "text-anchor": "middle",
        "font-size": 13, "font-family": "Arial, sans-serif" });
      text.textContent = label;
      group.appendChild(text);
    } else {
      const text = item.kind === "constraint" ? "{" + (item.text || item.expression) + "}" : item.text;
      group = drawNote(svg, { id: key.id, text }, box);
      if (interactive && key.kind === "annotation" && !style.transform) elements.notes.set(key.id, group);
      for (const target of item.targets) {
        const p = anchor(model, target, view);
        if (!Number.isFinite(p?.x) || !Number.isFinite(p.y)) continue;
        const center = style.mapPoint({ x: x + width / 2, y: y + height / 2 });
        const line = make("line", { x1: p.x, y1: p.y, x2: center.x, y2: center.y,
          stroke: "#444", "stroke-dasharray": "5 4", "data-attachment": geometryKey(target) });
        line.setAttribute("opacity", style.opacity);
        links.appendChild(line);
      }
    }
    group.setAttribute("data-notation", item.kind);
    group.setAttribute("opacity", style.opacity);
    if (style.transform) group.setAttribute("transform", style.transform);
    if (interactive && !style.transform) {
      markTarget(group, model, key);
      group.setAttribute("cursor", "pointer");
    }
  }
}

export function install() {
  return registerFeature("annotations", { project: projectAnnotations, measure, render });
}
