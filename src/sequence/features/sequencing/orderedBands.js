// A message-only bounding box cannot reserve space for empty or ref-only
// branches. Reflow only complete trees, leaving legacy partial inputs alone.
export function orderedBands(frames, refs, messages, start, spacing, labelExtra) {
  if (!frames.length || !frames.every(f => f.operands?.length &&
      f.operands.every(op => Array.isArray(op.members)))) return;
  if (!refs.length && !frames.some(f => f.operands.some(op => !op.members.length))) return;
  const roots = frames.filter(f => !f.parentId);
  const items = new Map();
  for (const [kind, list] of [["fragment", frames], ["message", messages], ["ref", refs]]) {
    for (const item of list) items.set(kind + ":" + item.id, item);
  }
  const visited = new Set();
  function complete(frame) {
    if (visited.has(frame)) return false;
    visited.add(frame);
    return frame.operands.every(op => op.members.every(({ kind, id }) => {
      const item = items.get(kind + ":" + id);
      if (!item || visited.has(item)) return false;
      if (kind === "fragment") return complete(item);
      visited.add(item);
      return true;
    }));
  }
  if (!roots.every(complete) || visited.size !== items.size) return;

  let y = start;
  function layout(frame) {
    frame.y = y;
    frame.dividers = [];
    let left = frame.x, right = frame.x + frame.width;
    y += 38;
    for (const [index, op] of frame.operands.entries()) {
      if (index) frame.dividers.push(y);
      y += op.guard ? 36 : 14;
      if (!op.members.length) y += 36;
      for (const { kind, id } of op.members) {
        const child = items.get(kind + ":" + id);
        if (kind === "message") {
          child.y = y + 24 + labelExtra(child);
          y = child.y + Math.max(24, spacing - 24) + (child.sender === child.receiver ? 28 : 0);
          continue;
        }
        if (kind === "fragment") layout(child);
        else {
          child.y = y;
          y += child.height + 16;
        }
        left = Math.min(left, child.x - 12);
        right = Math.max(right, child.x + child.width + 12);
      }
      y += 10;
    }
    frame.x = Math.max(4, left);
    frame.width = Math.max(160, right - frame.x);
    frame.height = y - frame.y;
    y += 20;
  }
  roots.forEach(layout);
  return y;
}
