import { beforeEach, expect, it } from "vitest";
import { combined } from "../../../fixtures/afo/combined.js";
import { endpoint } from "../../../fixtures/afo/uses.js";
import { edit, resolve } from "../../../src/sequence/contracts/foundation.js";
import { installGroupO } from "../../../src/sequence/features/groupO.js";
import { put, remove } from "../../../src/sequence/features/ordering/index.js";
import { saveTiming, deleteTiming } from "../../../src/sequence/features/timing/index.js";
import { records, regenerate, setAnnotation, removeAnnotation } from "../../../src/sequence/features/annotations/model.js";
import { prepareNavigation, framePath, rootPath, changeMode } from "../../../src/sequence/editor/hierarchyState.js";
import { computeInitialLayout as layout } from "../../../src/sequence/layout/layoutEngine.js";
import { renderModelToSvgString as svg } from "../../../src/sequence/renderer/sequenceSvgRenderer.js";
import { saveLayout, loadLayout, serializeLayout, parseImportedJson } from "../../../src/sequence/persistence/storage.js";

beforeEach(() => installGroupO());
const find = (m, id) => records(m).find(r => r.id === id);
function roundtrip(model) {
  const map = new Map();
  const storage = { setItem: map.set.bind(map), getItem: map.get.bind(map) };
  saveLayout(layout(model), storage);
  const saved = loadLayout(model.diagramId, storage);
  const loaded = parseImportedJson(serializeLayout(saved), layout).model;
  const fresh = layout(regenerate(loaded));
  for (const m of [saved, loaded, fresh]) expect(records(m)).toEqual(records(model));
  return fresh;
}

it("exports all ten notations, two gates, nested uses and activation levels", () => {
  const detach = installGroupO();
  detach();
  const model = roundtrip(combined());
  const out = svg(prepareNavigation(model));
  expect(out.match(/class="dsd-gate"/g)).toHaveLength(2);
  expect(out).toContain('class="dsd-ordering"');
  expect(out.match(/dsd-nested-interaction/g)).toHaveLength(2);
  expect(out.match(/activation-bar/g)?.length).toBeGreaterThanOrEqual(2);
  expect(model.activations.map(a => a.level)).toEqual([0, 1]);
  for (const kind of ["stateInvariant", "continuation", "constraint", "noteAttachment"])
    expect(out).toContain('data-notation="' + kind + '"');
  for (const kind of ["timeObservation", "timeConstraint", "durationObservation", "durationConstraint"])
    expect(out).toContain('data-timing="' + kind + '"');
  expect(out).not.toMatch(/NaN|undefined/);
});

it("retains i1 use identity on insertion and rejects a dangling deletion atomically", () => {
  const raw = combined();
  const next = edit(raw, m => m.messages.unshift({ ...m.messages[0], id: "another" }));
  const model = roundtrip(next);
  expect(records(model)).toEqual(records(raw));
  for (const id of ["relation", "d", "dc"]) {
    expect(resolve(model, find(model, id).targets[1]).record).toBe(model.messages[3]);
  }
  expect(() => edit(model, m => m.messages.pop())).toThrow();
  expect(model.messages).toHaveLength(4);
  expect(records(edit(model, m => m.messages.shift()))).toEqual(records(raw));
});

it("edits and deletes each module independently without reviving deleted records", () => {
  let m = combined();
  const original = records(m);
  const editor = { editFeature(fn) { m = edit(m, fn); return true; } };
  editor.editFeature(put({ ...find(m, "relation"), targets: [endpoint("first", "send"), endpoint("last", "receive")] }));
  saveTiming(editor, { ...find(m, "t"), name: "sent" });
  editor.editFeature(d => setAnnotation(d, { ...find(d, "ready"), condition: "active" }));
  const other = list => list.filter(r => !["relation", "t", "ready"].includes(r.id));
  expect(other(records(roundtrip(m)))).toEqual(other(original));
  expect(() => deleteTiming(editor, find(m, "t"))).toThrow();
  deleteTiming(editor, find(m, "tc"));
  deleteTiming(editor, find(m, "t"));
  editor.editFeature(remove(find(m, "relation")));
  editor.editFeature(d => removeAnnotation(d, find(d, "ready")));
  expect(records(roundtrip(m))).toEqual(other(original).filter(r => r.id !== "tc"));
});

it("remeasures on reorder and ref collapse, maps compact endpoints exactly once", () => {
  const m = prepareNavigation(roundtrip(combined()));
  const parent = framePath(rootPath(m), "fragment", "choice");
  const ref = framePath(parent, "ref", "left");
  const clock = s => s.split('data-timing="timeObservation"')[1].split("</g>")[0];
  const gate = s => s.split('class="dsd-gate"').at(-1).split("</g>")[0];
  expect(m.references[0].y + m.references[0].height).toBeLessThan(m.references[1].y);
  const before = svg(m);
  const [a,b] = m.lifelines;
  [a.x,b.x] = [b.x,a.x];
  const reordered = svg(m);
  expect(clock(reordered)).not.toEqual(clock(before));
  m.navigation = changeMode(m.navigation, ref, "collapsed");
  expect(gate(svg(m))).not.toEqual(gate(reordered));
  m.navigation = changeMode(m.navigation, ref, "expanded");
  expect(svg(m).match(/dsd-nested-interaction/g)).toHaveLength(2);
  m.navigation = changeMode(m.navigation, parent, "compact");
  const compact = svg(m);
  const [, x, y] = clock(compact).match(/cx="([^"]+)" cy="([^"]+)"/);
  expect(compact.match(/<line [^>]*data-attachment="[^"]*first[^"]*send[^>]*>/)?.[0]).toContain('x1="' + x + '" y1="' + y + '" x2=');
  expect(clock(compact)).not.toEqual(clock(reordered));
  m.navigation = changeMode(m.navigation, parent, "collapsed");
  expect(svg(m)).not.toContain('data-timing="timeObservation"');
});

it("links a note to real timing and gate geometry and protects both targets", () => {
  const targets = [{ kind: "timeObservation", id: "t" }, { kind: "gate", id: "out" }];
  const m = edit(combined(), d => setAnnotation(d, { ...find(d, "help"), targets }));
  const out = svg(roundtrip(m));
  for (const t of targets) {
    expect(out).toMatch(new RegExp('data-attachment="[^"]*' + t.kind));
    expect(() => edit(m, d => { d.meta.afo.records = records(d).filter(r => r.id !== t.id); })).toThrow();
  }
});
