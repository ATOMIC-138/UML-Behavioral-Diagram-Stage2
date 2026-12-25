// Only semantic extensions live here. Existing SD arrays own drawable objects.
export const newId = kind => kind + "-" + globalThis.crypto.randomUUID();

const collections = { message: "messages", lifeline: "lifelines", frame: "fragments",
  ref: "references", annotation: "notes", execution: "activations" };
const key = ({ kind, id }) => JSON.stringify([kind, id]);
const check = (ok, detail) => {
  if (!ok) throw new Error("Invalid SD contract: " + detail);
};

// A send or receive is identified by (diagram, usage, end), never a row number.
export function resolve(model, target) {
  const { kind, id, end } = target;
  if (!id || typeof id !== "string") return;
  const field = Object.hasOwn(collections, kind) && collections[kind];
  const record = (field && model[field]?.find(item => item.id === id)) ||
    model.meta?.afo?.records.find(item => key(item) === key(target));
  if (!record) return;
  if (end !== undefined) {
    if (kind === "message") {
      const line = end === "send" ? record.sender : end === "receive" ? record.receiver : null;
      if (!line) return;
      const lifeline = model.lifelines.find(item => item.id === line);
      if (!lifeline) return;
      return { record, end, lifeline };
    }
    if (kind !== "execution" || !["start", "finish"].includes(end)) return;
  }
  return { record, end };
}

// Supplemental geometry (gates, execution ends, transformed hierarchy) is view-local.
export function point(model, target, geometry = new Map()) {
  const hit = resolve(model, target);
  if (!hit) return;
  const override = geometry.get(geometryKey(target));
  if (override) return override;
  const { record, lifeline } = hit;
  const x = lifeline?.x ?? record.x ?? record.x1;
  // Match the default loopHeight in umlPrimitives.
  const selfReceive = lifeline && hit.end === "receive" && record.sender === record.receiver;
  const y = selfReceive ? record.y + 28 : record.y ?? record.y1;
  if (!hit.end || lifeline) {
    if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
  }
}
export const geometryKey = ({ kind, id, end }) => JSON.stringify([kind, id, end]);

export function markTarget(element, model, target) {
  check(resolve(model, target), "selection");
  element.setAttribute("data-afo-target", geometryKey(target));
}

export function selectedTarget(element, model) {
  const value = element?.closest?.("[data-afo-target]")?.getAttribute("data-afo-target");
  if (!value) return;
  const [kind, id, end] = JSON.parse(value);
  const target = end == null ? { kind, id } : { kind, id, end };
  if (resolve(model, target)) return target;
}

// records extend the model with operands and feature-specific relations.
// Each operand has one frame parent. Its contents give direct membership in order.
export function validate(model) {
  const data = model.meta?.afo;
  if (data === undefined) return model;
  check(data?.version === 1 && Array.isArray(data.records), "schema");
  const seen = new Set();
  function register(item) {
    check(typeof item.kind === "string" && item.kind && typeof item.id === "string" &&
      item.id.trim() && !seen.has(key(item)), "duplicate or missing identity " + key(item));
    seen.add(key(item));
  }
  for (const [kind, field] of Object.entries(collections)) {
    for (const { id } of model[field] ?? []) {
      if (id === undefined && ["execution", "annotation"].includes(kind)) continue;
      register({ kind, id });
    }
  }
  for (const item of data.records) {
    check(!Object.hasOwn(collections, item.kind), "reserved kind");
    register(item);
  }
  const parents = new Map();
  for (const item of data.records) {
    check(item.targets === undefined || Array.isArray(item.targets), "targets");
    for (const target of item.targets ?? []) check(resolve(model, target), "target " + key(target));
    if (item.scope) check(resolve(model, item.scope), "scope");
    if (item.kind !== "operand") continue;
    check(resolve(model, { kind: "frame", id: item.frameId }) && Array.isArray(item.contents), "operand");
    for (const child of item.contents) {
      check(child.kind !== "operand" && child.end === undefined && resolve(model, child) &&
        !parents.has(key(child)), "membership " + key(child));
      parents.set(key(child), key({ kind: "frame", id: item.frameId }));
    }
  }
  for (const child of parents.keys()) {
    const path = new Set();
    for (let node = child; node; node = parents.get(node)) {
      check(!path.has(node), "cyclic nesting");
      path.add(node);
    }
  }
  return model;
}

// Apply a semantic transaction to a copy. Reject dangling references atomically.
export function edit(model, change) {
  const next = structuredClone(model);
  change(next);
  if (model.meta?.afo && !next.meta?.afo) throw new Error("Cannot drop SD contract during edit");
  if (next.meta?.afo && JSON.stringify(next.meta.afo) !== JSON.stringify(model.meta?.afo)) {
    return syncOperands(next);
  }
  return validate(next);
}

// Keep legacy frame fields usable by the current layout engine.
export function syncOperands(model) {
  validate(model);
  const byFrame = new Map();
  for (const record of model.meta.afo.records) {
    if (record.kind !== "operand") continue;
    if (!byFrame.has(record.frameId)) byFrame.set(record.frameId, []);
    byFrame.get(record.frameId).push(record);
  }
  function update(frame) {
    const operands = byFrame.get(frame.id);
    if (!operands) return frame.messageIds ?? [];
    frame.operands = operands.map(({ id, guard, contents }, index) => {
      const messageIds = contents.flatMap(child => {
        const { record } = resolve(model, child);
        if (child.kind === "message") return [child.id];
        if (child.kind === "frame" || child.kind === "ref") {
          record.parentOperandIndex = index;
          record.parentFragmentId = frame.id;
          if (child.kind === "frame") {
            record.parentId = frame.id;
            return update(record);
          }
        }
        return [];
      });
      const previous = frame.operands?.find(op => op.id === id);
      const members = contents
        .filter(c => ["message", "ref", "frame"].includes(c.kind))
        .map(({ kind, id: childId }) => ({ kind: kind === "frame" ? "fragment" : kind, id: childId }));
      return {
        ...previous,
        id,
        guard: guard ?? "",
        messageIds,
        ...(previous?.members !== undefined ? { members } : {}),
      };
    });
    frame.messageIds = frame.operands.flatMap(op => op.messageIds);
    return frame.messageIds;
  }
  for (const frame of model.fragments) update(frame);
  return model;
}

const modules = new Map();
export function registerFeature(name, feature) {
  check(name && !modules.has(name) && (feature.project || feature.render), "feature " + name);
  modules.set(name, feature);
  return () => modules.get(name) === feature && modules.delete(name);
}

// Caller supplies existing raw SD data with durable use IDs and resolved inputs.
export function project(raw, context, records = raw.meta?.afo?.records ?? []) {
  const next = structuredClone(raw);
  next.meta ??= {};
  if (next.meta.afo) validate(next);
  next.meta.afo = { ...next.meta.afo, version: 1, records: structuredClone(records) };
  for (const feature of modules.values()) feature.project?.(next, context);
  return syncOperands(next);
}

export function renderFeatures(model, view) {
  if (!model.meta?.afo) return;
  const geometry = new Map();
  for (const feature of modules.values()) feature.measure?.(model, geometry, view);
  for (const feature of modules.values()) {
    feature.render?.(model, { ...view, point: target => point(model, target, geometry) });
  }
}
