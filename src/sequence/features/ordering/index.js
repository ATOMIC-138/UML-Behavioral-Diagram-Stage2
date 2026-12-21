import { geometryKey, newId, project, registerFeature, resolve, validate } from "../../contracts/foundation.js";
import { measure, render } from "./render.js";

export const owned = item => ["ordering", "gate"].includes(item.kind);
const requireRule = (ok, message) => {
  if (!ok) throw new Error("O1: " + message);
};

// The caller supplies the current source with the same durable use IDs.
// Replace the entire O1 subset so a deleted relation cannot reappear.
export function regenerate(raw, edited) {
  requireRule(raw.diagramId === edited.diagramId, "diagram mismatch");
  const records = edited.meta.afo.records.filter(owned);
  const retained = (raw.meta?.afo?.records ?? []).filter(r => !owned(r));
  const next = project(raw, {}, [...retained, ...records]);
  checkOrdering(next);
  return next;
}

export function checkOrdering(model) {
  validate(model);
  const edges = new Map();
  const connected = new Set();
  function edge(from, to) {
    const key = geometryKey(from);
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push(geometryKey(to));
  }
  for (const { id } of model.messages) {
    edge({ kind: "message", id, end: "send" }, { kind: "message", id, end: "receive" });
  }
  for (const item of model.meta.afo.records.filter(owned)) {
    const { kind, role, scope, targets = [] } = item;
    requireRule(!scope || (!scope.end && ["frame", "operand", ...(kind === "gate" ? ["ref"] : [])].includes(scope.kind)), "invalid scope");
    if (kind === "ordering") {
      requireRule(targets.length === 2 && targets.every(t =>
        (["message", "execution"].includes(t.kind) && t.end) || t.kind === "occurrence"), "two event ends required");
      edge(...targets);
      continue;
    }
    const [event, pair] = targets;
    requireRule(event?.kind === "message" && event.end && targets.length <= 2, "gate requires a message end");
    requireRule(item.name === undefined || typeof item.name === "string", "invalid gate name");
    requireRule(!connected.has(geometryKey(event)), "message end already connected");
    connected.add(geometryKey(event));
    requireRule(["left", "right", "top", "bottom"].includes(item.side), "invalid side");
    requireRule(role === "formal" || (role === "actual" && scope), "actual gate requires a boundary");
    if (!pair && !item.formal) continue;
    let owner = model;
    let target = pair;
    if (item.formal) {
      const { diagramId, id } = item.formal;
      requireRule(!pair && scope?.kind === "ref" && resolve(model, scope).record.targetDiagramId === diagramId,
        "formal gate must belong to the referenced diagram");
      owner = model.interactionDefinitions?.[diagramId];
      requireRule(owner && owner.diagramId === diagramId, "missing interaction definition");
      target = { kind: "gate", id };
    }
    const formal = resolve(owner, target)?.record;
    requireRule(role === "actual" && target.kind === "gate" && formal?.role === "formal", "expected formal gate");
    const other = formal.targets?.[0];
    const message = resolve(model, event).record;
    const peer = other && resolve(owner, other)?.record;
    requireRule(peer && event.end !== other.end && message.interaction === peer.interaction &&
      message.type === peer.type && (item.name ?? "") === (formal.name ?? ""), "incompatible gate pair");
  }
  const visiting = new Set(), done = new Set();
  function visit(key) {
    if (done.has(key)) return;
    requireRule(!visiting.has(key), "cyclic ordering");
    visiting.add(key);
    for (const next of edges.get(key) ?? []) visit(next);
    visiting.delete(key);
    done.add(key);
  }
  for (const key of edges.keys()) visit(key);
}

function upsert(model, input) {
  requireRule(owned(input) && input.id, "expected an identified ordering or gate");
  const records = model.meta.afo.records;
  const index = records.findIndex(r => r.kind === input.kind && r.id === input.id);
  const copy = structuredClone(input);
  if (index < 0) records.push(copy);
  else records[index] = copy;
}

// Pass the returned transaction to either foundation.edit or editor.editFeature.
export function put(record) {
  const input = { ...record, id: record.id ?? newId(record.kind) };
  return model => {
    model.meta ??= {};
    model.meta.afo ??= { version: 1, records: [] };
    upsert(model, input);
    checkOrdering(model);
  };
}

export function remove(target) {
  return model => {
    requireRule(owned(target) && resolve(model, target), "unknown relation");
    const matches = t => t?.kind === target.kind && t.id === target.id;
    const data = model.meta.afo;
    data.records = data.records.filter(r => !matches(r));
    for (const r of data.records) {
      if (r.kind === "gate" && matches(r.targets?.[1])) r.targets.pop();
      if (r.kind === "operand") r.contents = r.contents.filter(t => !matches(t));
    }
    checkOrdering(model);
  };
}

let clients = 0;
let unregister;
export function install() {
  if (!clients) unregister = registerFeature("ordering", {
    project(model, context) {
      const seen = new Set();
      for (const record of context?.orderingRecords ?? []) {
        const key = geometryKey(record);
        requireRule(!seen.has(key), "duplicate input");
        seen.add(key);
        upsert(model, record);
      }
      checkOrdering(model);
    },
    measure, render
  });
  clients++;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (--clients === 0) unregister();
  };
}
