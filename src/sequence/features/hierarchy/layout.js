import { resolve } from "../../contracts/foundation.js";

// Walk semantic order. Keep the engine's message clearances and reserve real ref heights.
export function layoutUses(model) {
  const records = model.meta?.afo?.records;
  if (!records || !model.references?.length) return model;
  const branches = records.filter(r => r.kind === "operand");
  const root = records.find(r => r.kind === "interactionOrder");
  if (!root && !branches.some(op => op.contents.some(c => c.kind === "ref"))) return model;

  const nested = new Set(branches.flatMap(op => op.contents.map(c => c.kind + ":" + c.id)));
  const roots = [];
  const add = (kind, id) => {
    if (!nested.has(kind + ":" + id) && !roots.some(c => c.kind === kind && c.id === id)) roots.push({ kind, id });
  };
  for (const c of root?.contents ?? []) add(c.kind, c.id);
  for (const msg of model.messages) {
    for (const frame of model.fragments) if (frame.messageIds.includes(msg.id)) add("frame", frame.id);
    add("message", msg.id);
  }
  for (const frame of model.fragments) add("frame", frame.id);
  for (const ref of model.references) add("ref", ref.id);

  let y = 96;
  const spacing = new Map();
  let previousY;
  for (const msg of model.messages) {
    spacing.set(msg.id, previousY === undefined ? 0 : msg.y - previousY);
    previousY = msg.y;
  }
  let lastMessageY = 0;
  function visit(target) {
    const item = resolve(model, target)?.record;
    if (!item) return;
    if (target.kind === "message") {
      item.y = Math.max(lastMessageY + Math.min(120, spacing.get(item.id)), y + 30);
      lastMessageY = item.y;
      y = item.y + (item.sender === item.receiver ? 58 : 30);
    } else if (target.kind === "ref") {
      item.y = y;
      y += item.height + 24;
      return item;
    } else if (target.kind === "frame") {
      const ops = branches.filter(op => op.frameId === item.id);
      if (!ops.length) return;
      item.y = y;
      item.dividers = [];
      y += 38;
      let right = item.x + item.width;
      for (const [i, op] of ops.entries()) {
        if (i) item.dividers.push(y);
        y += op.guard ? 34 : 12;
        for (const child of op.contents) {
          const box = visit(child);
          if (box) {
            item.x = Math.min(item.x, box.x - 16);
            right = Math.max(right, box.x + box.width + 16);
          }
        }
        y += 12;
      }
      item.width = right - item.x;
      item.height = y - item.y;
      y += 20;
      return item;
    }
  }
  roots.forEach(visit);
  return model;
}
