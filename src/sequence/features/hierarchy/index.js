import { newId, project, registerFeature, resolve } from "../../contracts/foundation.js";

function validateUse(model, ref) {
  const child = model.interactionDefinitions?.[ref.targetDiagramId];
  for (const field of ["participantBindings", "returns", "arguments"]) {
    const value = ref[field];
    if (value === undefined) continue;
    if (!value || typeof value !== "object" || (field !== "arguments" && Array.isArray(value))) {
      throw new Error("Invalid " + field);
    }
    for (const [name, actual] of Object.entries(value)) {
      if (!name.trim() || (field !== "arguments" && (typeof actual !== "string" || !actual.trim()))) {
        throw new Error("Invalid " + field);
      }
      if (field === "participantBindings" && (!resolve(model, { kind: "lifeline", id: actual }) ||
          (child?.lifelines && !child.lifelines.some(line => (typeof line === "string" ? line : line.id) === name)))) {
        throw new Error("Unknown lifeline in binding " + name);
      }
    }
  }
}

export let hierarchyInstalled = false;
export function install() {
  const unregister = registerFeature("hierarchy", {
    project(model) {
      for (const ref of model.references ?? []) validateUse(model, ref);
    },
  });
  hierarchyInstalled = true;
  return () => {
    if (unregister()) hierarchyInstalled = false;
  };
}

// Collect direct children during the existing Pretty traversal, including empty branches.
export function collectUses() {
  const records = [];
  const root = { kind: "interactionOrder", id: newId("order"), contents: [] };
  const branches = new Map();
  return {
    operand(frameId, index, guard) {
      const branch = { kind: "operand", id: newId("operand"), frameId, guard, contents: [] };
      records.push(branch);
      branches.set(JSON.stringify([frameId, index]), branch);
    },
    child(kind, item, parent, index, definition, stableId) {
      item.id = stableId ?? newId(kind);
      if (kind === "ref") {
        item.targetDiagramId ??= definition;
        item.height ??= 56;
        delete item.afterMessageId;
        if (item.participantBindings) item.participantBindings = structuredClone(item.participantBindings);
      }
      const scope = parent ? branches.get(JSON.stringify([parent, index])) : root;
      scope.contents.push({ kind, id: item.id });
    },
    finish(raw, projectDiagram = project) {
      const meta = { ...raw.meta, afo: { version: 1, records: [root, ...records] } };
      return projectDiagram({ ...raw, meta }, {});
    },
  };
}

export function patchUse(model, ref, patch) {
  if (patch.targetDiagramId !== undefined) {
    if (typeof patch.targetDiagramId !== "string") throw new Error("Invalid target");
    if (patch.targetDiagramId.trim()) ref.targetDiagramId = patch.targetDiagramId.trim();
    else delete ref.targetDiagramId;
  }
  for (const field of ["participantBindings", "arguments", "returns"]) {
    if (patch[field] !== undefined) ref[field] = structuredClone(patch[field]);
  }
  validateUse(model, ref);
}

export function detach(model, id) {
  for (const item of model.meta?.afo?.records ?? []) {
    if (["operand", "interactionOrder"].includes(item.kind)) {
      item.contents = item.contents.filter(child => child.kind !== "ref" || child.id !== id);
    }
  }
}

// Pass the returned transaction to mountEditor(...).editFeature or foundation.edit.
export function placeUse(id, operandId, index) {
  return model => {
    const ref = resolve(model, { kind: "ref", id })?.record;
    const scope = operandId ? resolve(model, { kind: "operand", id: operandId })?.record :
      model.meta?.afo?.records.find(item => item.kind === "interactionOrder");
    if (!ref || (operandId && !scope)) throw new Error("Unknown ref or operand");
    detach(model, id);
    delete ref.parentFragmentId;
    delete ref.parentOperandIndex;
    delete ref.afterMessageId;
    delete ref.beforeMessageId;
    if (!scope) return;
    const at = index ?? scope.contents.length;
    if (!Number.isInteger(at) || at < 0 || at > scope.contents.length) throw new Error("Invalid insertion index");
    scope.contents.splice(at, 0, { kind: "ref", id });
    if (operandId) {
      ref.parentFragmentId = scope.frameId;
      ref.parentOperandIndex = model.meta.afo.records.filter(r => r.kind === "operand" && r.frameId === scope.frameId).indexOf(scope);
    }
  };
}
