import { resolve, geometryKey } from "../../contracts/foundation.js";
import { estimateTextWidth, wrapTextLines } from "../../renderer/umlPrimitives.js";
import { records, identity, isAnnotation } from "./model.js";

export function branch(model, scope) {
  if (!scope) return {};
  const owner = resolve(model, scope)?.record;
  if (scope.kind === "frame") return { frame: owner };
  const frame = model.fragments.find(f => f.id === owner?.frameId);
  const index = records(model).filter(r => r.kind === "operand" && r.frameId === frame?.id).indexOf(owner);
  return { frame, index };
}

const inline = item => ["stateInvariant", "continuation"].includes(item.kind);
const eventOf = item => item.targets.find(t => t.kind === "message");
function origin(model, item) {
  const event = eventOf(item);
  if (event) {
    const m = resolve(model, event).record;
    return item.position === "before" ? m.y - 52 : m.y + (m.sender === m.receiver ? 54 : 26);
  }
  const { frame, index } = branch(model, item.scope);
  if (!frame) return 104;
  return index > 0 ? frame.dividers[index - 1] + 38 : frame.y + 58;
}

// Insert a band in the shared layout. Enclosing frames grow, siblings move
// together and semantic IDs and message order stay untouched.
export function reserveRow(model, item) {
  if (!inline(item)) return;
  const event = eventOf(item);
  const y = origin(model, item);
  const cut = event && item.position === "before" ? y + 20 : y - 16;
  const shift = value => value >= cut ? value + 38 : value;
  for (const row of [...model.messages, ...model.references ?? []]) row.y = shift(row.y);
  for (const f of model.fragments) {
    const bottom = shift(f.y + f.height);
    f.y = shift(f.y);
    f.height = bottom - f.y;
    if (f.dividers) f.dividers = f.dividers.map(shift);
  }
  for (const act of model.activations ?? []) {
    for (const k of ["startY", "endY"]) if (Number.isFinite(act[k])) act[k] = shift(act[k]);
  }
}

export function arrange(model, rawNotes = []) {
  const items = records(model).filter(isAnnotation);
  if (!items.length) return model;
  for (const item of items) reserveRow(model, item);
  for (const item of items.filter(r => r.kind === "noteAttachment")) {
    const note = resolve(model, identity(item))?.record;
    if (note && !Number.isFinite(rawNotes?.find(n => n.id === item.id)?.x)) {
      delete note.x;
      delete note.y;
    }
  }
  const boxes = annotationBoxes(model);
  for (const note of model.notes ?? []) {
    const box = boxes.get(geometryKey({ kind: "annotation", id: note.id }));
    if (box) Object.assign(note, box);
  }
  return model;
}

export function annotationBoxes(model) {
  const boxes = new Map();
  const items = records(model).filter(isAnnotation);
  if (!items.length) return boxes;
  const lanes = new Map();
  let side = Math.max(160, ...model.lifelines.map(l => l.x + 160),
    ...[...model.fragments, ...model.references ?? []].map(f => f.x + f.width + 28));
  for (const item of items.filter(inline)) {
    const xs = item.targets.filter(t => t.kind === "lifeline").map(t => resolve(model, t).record.x);
    const label = item.kind === "continuation" ? item.name : "{" + item.condition + "}";
    const width = Math.max(76, estimateTextWidth(label, 13) + 32, Math.max(...xs) - Math.min(...xs) + 40);
    const x = Math.max(14, (Math.max(...xs) + Math.min(...xs) - width) / 2);
    const base = origin(model, item);
    const lane = lanes.get(base) ?? 0;
    lanes.set(base, lane + 1);
    const direction = eventOf(item) && item.position === "before" ? -1 : 1;
    boxes.set(geometryKey(item), { x, y: base - 13 + direction * lane * 38, width, height: 26, label });
    side = Math.max(side, x + width + 24);
  }
  let bottom = 92;
  for (const item of items.filter(i => !inline(i))) {
    const note = item.kind === "noteAttachment" && resolve(model, identity(item))?.record;
    const label = note ? item.text : "{" + (item.text || item.expression) + "}";
    const lines = wrapTextLines(label, 24);
    const width = Math.max(188, ...lines.map(l => estimateTextWidth(l, 12) + 28));
    const height = Math.max(40, lines.length * 15 + 20);
    const x = note && Number.isFinite(note.x) ? note.x : side;
    const y = note && Number.isFinite(note.y) ? note.y : bottom;
    boxes.set(geometryKey(identity(item)), { x, y, width, height });
    bottom = Math.max(bottom, y + height + 14);
  }
  return boxes;
}
