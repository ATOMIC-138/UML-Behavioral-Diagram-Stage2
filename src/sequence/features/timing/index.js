import { newId, registerFeature, resolve, geometryKey } from "../../contracts/foundation.js";
import { measure, render } from "./render.js";

import { kinds, isDuration, isConstraint } from "./kinds.js";
export { kinds, isDuration, isConstraint };
export const timings = model => (model.meta?.afo?.records ?? []).filter(r => kinds.includes(r.kind));
const filled = value => typeof value === "string" && !!value.trim();
const bound = value => filled(value) || Number.isFinite(value);

function requireTiming(valid, field) {
  if (!valid) throw new Error("Invalid timing " + field);
}

function validateTiming(model) {
  for (const r of timings(model)) {
    const { kind, targets, scope, observation, lower, upper, expression, unit } = r;
    requireTiming(Array.isArray(targets) && targets.length === (isDuration(kind) ? 2 : 1), "arity");
    for (const t of targets) {
      requireTiming(t?.kind === "message" && t.end && resolve(model, t), "event");
    }
    requireTiming(new Set(targets.map(geometryKey)).size === targets.length, "duplicate event");
    if (scope) requireTiming(["frame", "operand"].includes(scope.kind) && resolve(model, scope), "scope");
    if (!isConstraint(kind)) {
      requireTiming(filled(r.name), "name");
      continue;
    }
    requireTiming(filled(unit), "unit");
    requireTiming(expression === undefined || filled(expression), "expression");
    requireTiming(expression || lower !== undefined || upper !== undefined, "limit");
    for (const value of [lower, upper]) {
      if (value === undefined) continue;
      requireTiming(bound(value) && (!isDuration(kind) || !(Number(value) < 0)), "bound");
    }
    requireTiming(!(Number(lower) > Number(upper)), "range");
    if (observation !== undefined) {
      requireTiming(observation?.kind === kind.replace("Constraint", "Observation") &&
        resolve(model, observation), "observation");
    }
  }
}

// Apply to a project draft or a single editFeature transaction.
function put(model, record) {
  requireTiming(kinds.includes(record.kind) && filled(record.id), "identity");
  model.meta ??= {};
  model.meta.afo ??= { version: 1, records: [] };
  const records = model.meta.afo.records;
  const i = records.findIndex(r => r.kind === record.kind && r.id === record.id);
  records[i < 0 ? records.length : i] = structuredClone(record);
}

export function saveTiming(editor, record) {
  const id = record.id ?? newId(record.kind);
  return editor.editFeature(model => {
    put(model, { ...record, id });
    validateTiming(model);
  }) && id;
}

export function deleteTiming(editor, { kind, id }) {
  return editor.editFeature(model => {
    const record = timings(model).find(r => r.kind === kind && r.id === id);
    requireTiming(record, "selection");
    const records = model.meta.afo.records;
    records.splice(records.indexOf(record), 1);
    validateTiming(model);
  });
}

export function install() {
  return registerFeature("timing", {
    project(model, context) {
      const seen = new Set();
      for (const record of context?.timing ?? []) {
        const key = geometryKey({ kind: record.kind, id: record.id });
        requireTiming(!seen.has(key), "duplicate identity");
        seen.add(key);
        put(model, record);
      }
      validateTiming(model);
    },
    measure(model, geometry, view) {
      measure(model, geometry, view, timings(model));
    },
    render
  });
}
