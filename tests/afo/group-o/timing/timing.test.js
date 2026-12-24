import { it, expect, beforeEach } from "vitest";
import { uses, endpoint } from "../../../../fixtures/afo/uses.js";
import { records, nativeInput } from "../../../../fixtures/afo/timing/input.js";
import { edit, project, point } from "../../../../src/sequence/contracts/foundation.js";
import { computeInitialLayout as layout } from "../../../../src/sequence/layout/layoutEngine.js";
import { renderModelToSvgString as svg } from "../../../../src/sequence/renderer/sequenceSvgRenderer.js";
import { saveLayout, loadLayout, serializeLayout, parseImportedJson } from "../../../../src/sequence/persistence/storage.js";
import { install, timings, saveTiming, deleteTiming } from "../../../../src/sequence/features/timing/index.js";

beforeEach(() => {
  const uninstall = install();
  return () => { uninstall(); };
});

function session(model) {
  return {
    getModel: () => model,
    editFeature(change) {
      try { model = edit(model, change); return true; }
      catch { return false; }
    }
  };
}

it("projects native PA, compares manual construction, edits and regenerates all four kinds", () => {
  const raw = nativeInput();
  const timing = records(raw.messages[0].id, raw.messages[2].id);
  const generated = layout(project(raw, { timing }));
  const manual = session(layout(project(raw, {})));
  for (const r of timing) expect(saveTiming(manual, r)).toBe(r.id);
  expect(timings(manual.getModel())).toEqual(timings(generated));
  const editor = session(generated);
  const changed = structuredClone(timing);
  changed[0].name = "t<2";
  changed[1].expression = "t + 9";
  changed[2].targets[0] = endpoint(raw.messages[1].id, "receive");
  Object.assign(changed[3], { lower: 1, upper: 4, unit: "s", targets: changed[2].targets });
  for (const r of changed) expect(saveTiming(editor, r)).toBe(r.id);
  const data = new Map();
  const store = { setItem: data.set.bind(data), getItem: data.get.bind(data) };
  saveLayout(editor.getModel(), store);
  const loaded = loadLayout(raw.diagramId, store);
  const imported = parseImportedJson(serializeLayout(loaded), layout).model;
  const regenerated = layout(project(raw, {}, imported.meta.afo.records));
  expect(timings(regenerated)).toEqual(changed);
  expect(timings(generated)).toEqual(timing);
  expect(svg(regenerated)).toContain("t&lt;2");
  expect(svg(regenerated)).toContain("[1 … 4] s");
  expect(timings(project(regenerated, { timing }))).toEqual(timing);
});

it("keeps scoped events across insertion, reversal of lifelines, removal and self receive", () => {
  const raw = uses();
  const timing = records();
  timing[0].scope = { kind: "operand", id: "yes" };
  const original = project(raw, { timing });
  const moved = edit(original, m => {
    m.messages.unshift({ ...m.messages[0], id: "inserted" });
    m.lifelines.reverse();
    m.messages.at(-1).receiver = "a";
  });
  const view = layout(project(moved, {}));
  const end = point(view, endpoint("last", "receive"));
  expect(end.y).toBe(view.messages.at(-1).y + 28);
  expect(svg(view)).toContain(`cx="${end.x}" cy="${end.y}"`);
  expect(timings(view)).toEqual(timing);
  expect(timings(edit(moved, m => m.messages.shift()))).toEqual(timing);
  expect(() => edit(moved, m => {
    m.meta.afo.records[0].contents.shift();
    m.messages.splice(1, 1);
  })).toThrow(/target/);
});

it("hides nested endpoints with their outer frame and restores them on expansion", () => {
  const raw = uses();
  raw.fragments.push({ id: "outer", type: "loop", messageIds: ["first"] });
  raw.meta.afo.records.push({ kind: "operand", id: "body", frameId: "outer",
    contents: [{ kind: "frame", id: "choice" }] });
  const model = layout(project(raw, { timing: records() }));
  const path = JSON.stringify([["diagram", "orders"], ["fragment", "outer"]]);
  model.navigation = { frames: { [path]: "collapsed" } };
  expect(svg(model)).not.toContain('data-timing="timeObservation"');
  expect(svg(model)).toContain('data-timing="timeConstraint"');
  model.navigation.frames[path] = "compact";
  expect(svg(model)).toContain('data-timing="durationObservation"');
  model.navigation.frames[path] = "expanded";
  expect(svg(model)).toContain('data-timing="timeObservation"');
});

it("protects references, creates stable IDs, and removes dependents before observations", () => {
  const editor = session(layout(project(uses(), { timing: records() })));
  const [time, tc, duration, dc] = records();
  expect(deleteTiming(editor, time)).toBe(false);
  expect(deleteTiming(editor, duration)).toBe(false);
  for (const r of [tc, time, dc, duration]) expect(deleteTiming(editor, r)).toBe(true);
  expect(timings(editor.getModel())).toEqual([]);
  const id = saveTiming(editor, { ...time, id: undefined });
  expect(id).toMatch(/^timeObservation-/);
  expect(timings(project(editor.getModel(), {}))[0].id).toBe(id);
});

it.each([
  [0, { name: " " }], [0, { targets: [endpoint("missing", "send")] }],
  [0, { targets: [endpoint("first", "start")] }], [1, { unit: "" }],
  [1, { expression: undefined }], [1, { observation: { kind: "durationObservation", id: "d" } }],
  [2, { targets: [] }], [2, { targets: Array(2).fill(endpoint("first", "send")) }],
  [3, { lower: -1 }], [3, { lower: "20", upper: "9" }], [3, { upper: Infinity }]
])("rejects invalid record %i with %j", (index, patch) => {
  const timing = records();
  Object.assign(timing[index], patch);
  expect(() => project(uses(), { timing })).toThrow(/timing/);
});
