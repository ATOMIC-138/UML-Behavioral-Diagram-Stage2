import { geometryKey, newId, project, resolve } from "../../contracts/foundation.js";

export const kinds = ["stateInvariant", "continuation", "constraint", "noteAttachment"];
export const isAnnotation = item => kinds.includes(item.kind);
export const identity = ({ kind, id }) => ({ kind: kind === "noteAttachment" ? "annotation" : kind, id });
export const records = model => model.meta?.afo?.records ?? [];
const same = (a, b) => a.kind === b.kind && a.id === b.id;
const nonempty = value => typeof value === "string" && value.trim();
function check(ok, message) {
  if (!ok) throw new Error("Annotation: " + message);
}

export function validateAnnotations(model) {
  const all = records(model);
  for (const item of all.filter(isAnnotation)) {
    const { kind, targets, scope, pairId } = item;
    check(!["x", "y", "width", "height"].some(k => k in item), "geometry belongs in layout");
    check(nonempty(item.id) && Array.isArray(targets), "missing identity or targets");
    check(new Set(targets.map(geometryKey)).size === targets.length, "duplicate target");
    for (const t of targets) {
      check(Object.keys(t).every(k => ["kind", "id", "end"].includes(k)), "invalid target fields");
      check(resolve(model, t) && !same(t, identity(item)) && t.kind !== "noteAttachment", "invalid target");
    }
    if (scope) check(["frame", "operand"].includes(scope.kind) && resolve(model, scope), "invalid scope");
    const owners = all.filter(r => r.kind === "operand" && r.contents.some(t => same(t, identity(item))));
    check(scope?.kind === "operand" ? owners.length === 1 && owners[0].id === scope.id : !owners.length,
      "scope and operand disagree");
    if (kind === "stateInvariant" || kind === "continuation") {
      const lines = targets.filter(t => t.kind === "lifeline");
      check(lines.length && (kind === "continuation" || lines.length === 1), "invalid lifeline coverage");
      const event = targets[lines.length];
      check(targets.slice(0, lines.length).every(t => t.kind === "lifeline") &&
        (!event || (targets.length === lines.length + 1 && event.kind === "message" && event.end &&
          lines.some(t => t.id === resolve(model, event).lifeline.id))), "event must be on a covered lifeline");
      if (event && owners.length) {
        check(owners[0].contents.some(t => same(t, event)), "event outside operand");
      }
      check(["before", "after"].includes(item.position) && (event || item.position === "before"), "invalid position");
      if (kind === "stateInvariant") check(nonempty(item.condition), "missing condition");
      else {
        check(nonempty(item.name), "missing continuation name");
        if (pairId !== undefined) {
          const mate = all.find(r => r.kind === kind && r.id === pairId);
          check(mate && mate !== item && mate.pairId === item.id && mate.name === item.name, "invalid continuation pair");
        }
      }
    } else if (kind === "constraint") {
      check(targets.length && nonempty(item.expression) && typeof item.text === "string", "invalid constraint");
    } else {
      check(nonempty(item.text) && resolve(model, identity(item))?.record.text === item.text, "invalid note");
    }
  }
  return model;
}

// Update membership without reordering existing siblings on a property edit.
function put(model, input, before) {
  const item = structuredClone(input);
  check(isAnnotation(item) && nonempty(item.id), "expected stable annotation ID");
  const all = records(model);
  const index = all.findIndex(r => same(item, r));
  const key = identity(item);
  const previous = all[index];
  if (item.kind === "noteAttachment") {
    model.notes ??= [];
    let note = model.notes.find(n => n.id === item.id);
    if (!note) model.notes.push(note = { id: item.id });
    note.text = item.text;
  }
  const inline = ["stateInvariant", "continuation"].includes(item.kind);
  const anchor = inline && item.targets?.find(t => t.kind === "message");
  const moved = inline && previous && (previous.position !== item.position ||
    previous.targets.find(t => t.kind === "message")?.id !== anchor?.id);
  if (index < 0) all.push(item);
  else all[index] = item;
  for (const op of all.filter(r => r.kind === "operand")) {
    const pos = op.contents.findIndex(t => same(t, key));
    const belongs = item.scope?.kind === "operand" && item.scope.id === op.id;
    if (belongs && pos >= 0 && !before && !moved) continue;
    if (pos >= 0) op.contents.splice(pos, 1);
    if (belongs) {
      const at = before ? op.contents.findIndex(t => same(t, before))
        : anchor ? op.contents.findIndex(t => same(t, anchor)) + Number(item.position === "after")
        : inline ? 0 : op.contents.length;
      check(at >= 0, "unknown sibling");
      op.contents.splice(at, 0, key);
    }
  }
}

export function projectAnnotations(model, context) {
  const seen = new Set();
  for (const entry of context?.annotations ?? []) {
    const key = geometryKey(identity(entry));
    check(!seen.has(key), "duplicate identity");
    seen.add(key);
    put(model, entry);
  }
  validateAnnotations(model);
}

// Call inside editFeature/edit. Pair changes are one symmetric transaction.
export function setAnnotation(model, input, before) {
  model.meta ??= {};
  model.meta.afo ??= { version: 1, records: [] };
  const item = { ...input, id: input.id ?? newId(identity(input).kind) };
  if (item.kind === "continuation") {
    for (const peer of records(model).filter(r => r.kind === "continuation")) {
      if (peer.pairId === item.id) delete peer.pairId;
      if (peer.id === item.pairId) {
        check(!peer.pairId && peer.id !== item.id, "pair already in use");
        peer.pairId = item.id;
        peer.name = item.name;
      }
    }
  }
  put(model, item, before);
  validateAnnotations(model);
  return identity(item);
}

export function removeAnnotation(model, item) {
  check(isAnnotation(item), "unknown kind");
  const key = identity(item);
  const all = records(model);
  check(!all.some(r => r.targets?.some(t => same(t, key))), "reconnect dependent links first");
  for (const r of all) {
    if (r.kind === "operand") r.contents = r.contents.filter(t => !same(t, key));
    if (item.kind === "continuation" && r.kind === item.kind && r.pairId === item.id) delete r.pairId;
  }
  if (item.kind === "noteAttachment") model.notes = model.notes.filter(n => n.id !== item.id);
  if (model.meta?.afo) model.meta.afo.records = all.filter(r => !same(r, item));
  validateAnnotations(model);
}

// Preserve the current use IDs and updated operand contents. External Process/IUT
// synchronization is deliberately left to the host.
export function regenerate(model) {
  const raw = structuredClone(model);
  for (const field of ["layoutMeta", "navigation", "savedAt"]) delete raw[field];
  for (const row of [...raw.fragments, ...raw.references ?? []]) {
    for (const field of ["x", "y", "width", "dividers"]) delete row[field];
    if (row.operands) {
      delete row.height;
      for (const op of row.operands) delete op.dividerY;
    }
  }
  for (const line of raw.lifelines) delete line.x;
  for (const msg of raw.messages) delete msg.y;
  return project(raw, {});
}
