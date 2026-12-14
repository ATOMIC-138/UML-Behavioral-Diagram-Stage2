import { createBrowserDocumentStore } from "../../shared/documentStorage.ts";
import { prettyToRaw } from "../pretty/adapter.js";

/**
 * Persistence manager for saving, restoring, exporting, and importing
 * sequence diagram layouts without overwriting user edits with auto-layout.
 * Delegates browser storage operations to the shared Task 6 document storage engine.
 */

export const STORAGE_PREFIX = "dsd:layout:";

const sequenceStore = createBrowserDocumentStore({
  prefix: STORAGE_PREFIX,
  defaultName: "sequence-diagram",
  sanitizeKey: (key) => String(key),
  serialize: (model, _key, savedAt) =>
    JSON.stringify({
      ...JSON.parse(JSON.stringify(model)),
      savedAt,
    }),
  parse: (raw) => {
    const parsed = JSON.parse(raw);
    return isValidLayoutModel(parsed) ? parsed : null;
  },
});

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
  if (!isValidLayoutModel(model)) {
    throw new Error("Cannot save invalid LayoutModel.");
  }
  const entry = sequenceStore.save(model.diagramId, model, storage);
  return {
    ...JSON.parse(JSON.stringify(model)),
    savedAt: entry.savedAt,
  };
}

/**
 * Loads a saved LayoutModel by diagramId, or null if not found/corrupt.
 * @param {string} diagramId
 * @param {Storage} [storage]
 * @returns {object | null}
 */
export function loadLayout(diagramId, storage) {
  if (!diagramId) return null;
  return sequenceStore.load(diagramId, storage);
}

/**
 * Deletes a saved LayoutModel from storage.
 * @param {string} diagramId
 * @param {Storage} [storage]
 */
export function deleteSavedLayout(diagramId, storage) {
  if (!diagramId) return;
  sequenceStore.remove(diagramId, storage);
}

/**
 * Lists all diagram IDs currently stored in storage.
 * @param {Storage} [storage]
 * @returns {string[]}
 */
export function listSavedDiagramIds(storage) {
  return sequenceStore.list(storage).map((entry) => entry.name);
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
  if (saved) {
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
    return { model: parsed, source: "imported-layout" };
  }

  if (typeof parsed?.algebra === "string" && parsed.model) {
    return { model: computeFn(prettyToRaw(parsed)), source: "imported-pretty" };
  }

  if (isRawDiagram(parsed)) {
    return { model: computeFn(parsed), source: "imported-raw" };
  }

  throw new Error("Imported JSON does not match LayoutModel or RawDiagram schema.");
}
// Child-window layouts use a different namespace so they cannot overwrite a root view.
const sequenceViewStore = createBrowserDocumentStore({
  prefix: "dsd:view:",
  defaultName: "sequence-view",
  sanitizeKey: (key) => String(key),
  serialize: (model, _key, savedAt) =>
    JSON.stringify({
      ...JSON.parse(JSON.stringify(model)),
      savedAt,
    }),
  parse: (raw) => {
    const parsed = JSON.parse(raw);
    return isValidLayoutModel(parsed) ? parsed : null;
  },
});

export function saveWindowView(key, model, storage) {
  if (!isValidLayoutModel(model)) throw new Error('Cannot save invalid child layout.');
  const entry = sequenceViewStore.save(key, model, storage);
  return { ...JSON.parse(JSON.stringify(model)), savedAt: entry.savedAt };
}
export function loadWindowView(key, storage) {
  return sequenceViewStore.load(key, storage);
}
export function deleteWindowView(key, storage) {
  sequenceViewStore.remove(key, storage);
}
