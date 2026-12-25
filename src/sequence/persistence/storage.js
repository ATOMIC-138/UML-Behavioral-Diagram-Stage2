import { validateExecutions } from "../features/occurrences/model.js";
import { prettyToRaw } from "../pretty/adapter.js";
import { hasInteractionDefinitionData, projectInteractionDiagram } from "../features/interaction/model";
import { validate as validateContract } from "../contracts/foundation.js";
import { validateAnnotations } from "../features/annotations/model.js";

const validate = model => validateAnnotations(validateContract(model));

/**
 * Persistence manager for saving, restoring, exporting, and importing
 * sequence diagram layouts without overwriting user edits with auto-layout.
 */

export const STORAGE_PREFIX = "dsd:layout:";

function getDefaultStorage(storage) {
  if (storage) return storage;
  return {
    getItem(key) { try { return globalThis.localStorage.getItem(key); } catch { return null; } },
    setItem(key, value) { globalThis.localStorage.setItem(key, value); },
    removeItem(key) { try { globalThis.localStorage.removeItem(key); } catch { /* unavailable */ } },
    get length() { try { return globalThis.localStorage.length; } catch { return 0; } },
    key(index) { try { return globalThis.localStorage.key(index); } catch { return null; } },
  };
}

/**
 * Checks whether `data` is a valid LayoutModel (already has visual coordinates).
 * @param {unknown} data
 * @returns {boolean}
 */
export function isValidLayoutModel(data) {
  if (!data || typeof data !== "object") return false;
  if (typeof data.diagramId !== "string" || !data.diagramId.trim()) return false;
  if (!Array.isArray(data.lifelines) || !Array.isArray(data.messages) || !Array.isArray(data.fragments)) {
    return false;
  }
  if (data.references !== undefined && !Array.isArray(data.references)) return false;
  if (data.notes !== undefined && !Array.isArray(data.notes)) return false;
  if (data.activations !== undefined && !Array.isArray(data.activations)) return false;
  const hasValidLifelines = data.lifelines.every(
    (l) => l && typeof l.id === "string" && Number.isFinite(l.x)
  );
  const hasValidMessages = data.messages.every(
    (m) =>
      m &&
      typeof m.id === "string" &&
      typeof m.interaction === "string" &&
      typeof m.sender === "string" &&
      typeof m.receiver === "string" &&
      Number.isFinite(m.y)
  );
  const hasValidFragments = data.fragments.every(
    (f) =>
      f &&
      typeof f.id === "string" &&
      typeof f.type === "string" &&
      Number.isFinite(f.x) &&
      Number.isFinite(f.y) &&
      Number.isFinite(f.width) &&
      f.width >= 0 &&
      Number.isFinite(f.height) &&
      f.height >= 0
  );
  return hasValidLifelines && hasValidMessages && hasValidFragments;
}

/**
 * Checks whether `data` is a RawDiagram (logical diagram without layout coordinates).
 * @param {unknown} data
 * @returns {boolean}
 */
export function isRawDiagram(data) {
  if (!data || typeof data !== "object") return false;
  if (typeof data.diagramId !== "string" || !data.diagramId.trim()) return false;
  if (!Array.isArray(data.lifelines) || !Array.isArray(data.messages)) return false;
  return !isValidLayoutModel(data);
}

/**
 * Saves a LayoutModel to storage.
 * @param {object} model
 * @param {Storage} [storage]
 * @returns {object}
 */
export function saveLayout(model, storage) {
  validateExecutions(validate(model));
  if (!isValidLayoutModel(model)) {
    throw new Error("Cannot save invalid LayoutModel.");
  }
  const store = getDefaultStorage(storage);
  const payload = {
    ...JSON.parse(JSON.stringify(model)),
    savedAt: new Date().toISOString(),
  };
  store.setItem(`${STORAGE_PREFIX}${model.diagramId}`, JSON.stringify(payload));
  return payload;
}

/**
 * Loads a saved LayoutModel by diagramId, or null if not found/corrupt.
 * @param {string} diagramId
 * @param {Storage} [storage]
 * @returns {object | null}
 */
export function loadLayout(diagramId, storage) {
  if (!diagramId) return null;
  const store = getDefaultStorage(storage);
  const raw = store.getItem(`${STORAGE_PREFIX}${diagramId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return isValidLayoutModel(parsed) ? validateExecutions(validate(parsed)) : null;
  } catch {
    return null;
  }
}

/**
 * Deletes a saved LayoutModel from storage.
 * @param {string} diagramId
 * @param {Storage} [storage]
 */
export function deleteSavedLayout(diagramId, storage) {
  if (!diagramId) return;
  const store = getDefaultStorage(storage);
  store.removeItem(`${STORAGE_PREFIX}${diagramId}`);
}

/**
 * Lists all diagram IDs currently stored in storage.
 * @param {Storage} [storage]
 * @returns {string[]}
 */
export function listSavedDiagramIds(storage) {
  const store = getDefaultStorage(storage);
  const ids = [];
  for (let i = 0; i < store.length; i += 1) {
    const key = store.key(i);
    if (key && key.startsWith(STORAGE_PREFIX)) {
      ids.push(key.slice(STORAGE_PREFIX.length));
    }
  }
  return ids;
}

/**
 * Restores saved layout if present WITHOUT calling `computeFn`;
 * otherwise computes initial layout from `rawDiagram`.
 *
 * @param {object} rawDiagram
 * @param {(raw: object) => object} computeFn
 * @param {Storage} [storage]
 * @returns {{ model: object, source: "saved" | "computed" }}
 */
export function loadOrComputeLayout(rawDiagram, computeFn, storage) {
  const saved = loadLayout(rawDiagram?.diagramId, storage);
  const revision = rawDiagram?.meta?.afo?.revision;
  if (saved && (revision === undefined || revision === saved.meta?.afo?.revision)) {
    return { model: saved, source: "saved" };
  }
  const computed = computeFn(rawDiagram);
  return { model: computed, source: "computed" };
}

/**
 * Serializes a LayoutModel as formatted JSON.
 * @param {object} model
 * @returns {string}
 */
export function serializeLayout(model) {
  validateExecutions(validate(model));
  return JSON.stringify(
    {
      format: "sequence-diagram",
      version: 1,
      ...model,
    },
    null,
    2
  );
}

/**
 * Parses imported JSON text. Supports both saved LayoutModel (restored verbatim)
 * and RawDiagram (laid out via `computeFn`).
 *
 * @param {string} jsonText
 * @param {(raw: object) => object} computeFn
 * @returns {{ model: object, source: "imported-layout" | "imported-raw" }}
 */
export function parseImportedJson(jsonText, computeFn) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Invalid JSON syntax in imported file.");
  }

  if (isValidLayoutModel(parsed)) {
    return { model: validateExecutions(validate(parsed)), source: "imported-layout" };
  }

  if (typeof parsed?.algebra === "string" && parsed.model) {
    return { model: computeFn(prettyToRaw(parsed)), source: "imported-pretty" };
  }

  if (isRawDiagram(parsed)) {
    const raw = hasInteractionDefinitionData(parsed) ? projectInteractionDiagram(parsed) : parsed;
    return { model: computeFn(raw), source: "imported-raw" };
  }

  throw new Error("Imported JSON does not match LayoutModel or RawDiagram schema.");
}
// Child-window layouts use a different namespace so they cannot overwrite a root view.
export function saveWindowView(key, model, storage) {
  if (!isValidLayoutModel(model)) throw new Error('Cannot save invalid child layout.');
  const payload = { ...JSON.parse(JSON.stringify(model)), savedAt: new Date().toISOString() };
  getDefaultStorage(storage).setItem(`dsd:view:${key}`, JSON.stringify(payload));
  return payload;
}
export function loadWindowView(key, storage) {
  try {
    const model = JSON.parse(getDefaultStorage(storage).getItem(`dsd:view:${key}`));
    return isValidLayoutModel(model) ? model : null;
  } catch { return null; }
}
export function deleteWindowView(key, storage) {
  getDefaultStorage(storage).removeItem(`dsd:view:${key}`);
}
