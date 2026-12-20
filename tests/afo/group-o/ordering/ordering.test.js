import { beforeEach, expect, it } from "vitest";
import { uses, endpoint } from "../../../../fixtures/afo/uses.js";
import { example, gates, nativeInput } from "../../../../fixtures/afo/ordering/demo.js";
import { edit, project, resolve, newId } from "../../../../src/sequence/contracts/foundation.js";
import { install, put, remove, regenerate } from "../../../../src/sequence/features/ordering/index.js";
import { prepareNavigation, framePath, rootPath, changeMode } from "../../../../src/sequence/editor/hierarchyState.js";
import { computeInitialLayout as layout } from "../../../../src/sequence/layout/layoutEngine.js";
import { renderModelToSvgString as svg } from "../../../../src/sequence/renderer/sequenceSvgRenderer.js";
import { saveLayout, loadLayout, serializeLayout, parseImportedJson } from "../../../../src/sequence/persistence/storage.js";

beforeEach(() => install());

const records = m => m.meta.afo.records;
const relation = m => records(m).find(r => r.kind === "ordering");
const actual = m => records(m).find(r => r.role === "actual");
function reopen(raw) {
  const map = new Map();
  const storage = { setItem: map.set.bind(map), getItem: map.get.bind(map) };
  saveLayout(layout(raw), storage);
  const saved = loadLayout(raw.diagramId, storage);
  const imported = parseImportedJson(serializeLayout(saved), layout).model;
  const regenerated = layout(regenerate(raw, imported));
  expect(records(regenerated)).toEqual(records(raw));
  return regenerated;
}

it("projects accepted native PA with explicit records and compares manual creation", () => {
  const raw = nativeInput();
  expect(raw.messages.map(m => m.interaction)).toEqual(["i1", "i2", "i1"]);
  const orderingRecords = [
    { kind: "ordering", id: "order", targets: [endpoint("occ2", "send"), endpoint("occ3", "receive")] },
    { kind: "gate", id: "g", role: "formal", side: "right", targets: [endpoint("occ1", "receive")] }
  ];
  const generated = project(raw, { orderingRecords });
  expect(records(project(generated, { orderingRecords }))).toEqual(orderingRecords);
  const manual = orderingRecords.reduce((m, item) => edit(m, put(item)), raw);
  expect(records(reopen(manual))).toEqual(records(generated));
  expect(svg(reopen(generated))).toContain('class="dsd-gate"');
  expect(raw.meta.afo).toBeUndefined();
});

it("generates a matched gate pair at a native strict fragment without saved layout", () => {
  const raw = nativeInput("i1 strict i2 . i1 . C");
  expect(raw.fragments[0].type).toBe("strict");
  const orderingRecords = gates("occ1", "occ3", { kind: "frame", id: raw.fragments[0].id });
  const generated = project(raw, { orderingRecords });
  const manual = orderingRecords.reduce((m, record) => edit(m, put(record)), raw);
  expect(records(reopen(manual))).toEqual(records(generated));
  expect(svg(reopen(generated)).match(/class="dsd-gate"/g)).toHaveLength(2);
});

it("retains both use IDs on insertion and deletion then reconnects both ends", () => {
  const original = uses();
  const inserted = edit(original, m => m.messages.unshift({ ...m.messages[0], id: newId("message") }));
  const model = reopen(inserted);
  expect(relation(model).targets).toEqual([endpoint("middle", "send"), endpoint("last", "receive")]);
  expect(resolve(model, relation(model).targets[1]).record).toBe(model.messages[3]);
  const changed = edit(inserted, put({ ...relation(inserted),
    targets: [endpoint("first", "receive"), endpoint("middle", "receive")] }));
  const final = reopen(edit(changed, m => m.messages.shift()));
  expect(final.messages).toHaveLength(3);
  expect(svg(final)).toContain('stroke-dasharray="3 4"');
  expect(relation(edit(final, remove(relation(final))))).toBeUndefined();
});

it("matches gates per ref use, reconnects, and unpairs on formal deletion", () => {
  const m = example();
  const manual = gates("first", "last", { kind: "ref", id: "left" })
    .reduce((raw, r) => edit(raw, put(r)), uses());
  expect(records(m)).toEqual(records(manual));
  const changed = edit(m, put({ ...actual(m), side: "bottom", scope: { kind: "ref", id: "right" },
    targets: [endpoint("first", "receive"), actual(m).targets[1]] }));
  expect(actual(reopen(changed)).scope.id).toBe("right");
  const unpaired = edit(changed, remove({ kind: "gate", id: "in" }));
  expect(actual(reopen(unpaired)).targets).toEqual([endpoint("first", "receive")]);
  expect(actual(m).targets).toHaveLength(2);
  expect(records(regenerate(m, unpaired))).toEqual(records(unpaired));
  expect(() => regenerate(nativeInput(), unpaired)).toThrow(/diagram mismatch/);
});

it("resolves formal gates on a shared definition and remeasures a nested ref", () => {
  const raw = uses();
  const child = nativeInput();
  child.diagramId = "Pay";
  raw.interactionDefinitions = { Pay: edit(child, put(gates("occ1", "occ3")[0])) };
  raw.notes = [{ id: "n", text: "Audit", targetLifeline: "b" }];
  const [event] = gates("first", "last", { kind: "ref", id: "left" })[1].targets;
  const gate = { kind: "gate", id: "payment", role: "actual", side: "right", name: "submit",
    scope: { kind: "ref", id: "left" }, targets: [event], formal: { diagramId: "Pay", id: "in" } };
  const model = prepareNavigation(reopen(edit(raw, put(gate))));
  expect(() => edit(model, put({ ...gate, formal: { diagramId: "Pay", id: "absent" } }))).toThrow(/formal/);
  const parent = framePath(rootPath(model), "fragment", "choice");
  const path = framePath(parent, "ref", "left");
  const expanded = svg(model);
  expect(expanded.match(/dsd-nested-interaction/g)).toHaveLength(2);
  model.navigation = changeMode(model.navigation, path, "collapsed");
  const collapsed = svg(model);
  expect(collapsed.match(/dsd-nested-interaction/g)).toHaveLength(1);
  expect(collapsed.split('class="dsd-gate"').at(-1)).not.toEqual(expanded.split('class="dsd-gate"').at(-1));
  model.navigation = changeMode(model.navigation, parent, "compact");
  expect(svg(model)).not.toMatch(/NaN|undefined/);
  model.navigation = changeMode(model.navigation, parent, "collapsed");
  expect(svg(model)).not.toContain('class="dsd-gate"');
  const moved = edit(model, put({ ...gate, scope: { kind: "ref", id: "right" } }));
  expect(moved.interactionDefinitions).toEqual(raw.interactionDefinitions);
  expect(moved.references.map(r => r.arguments)).toEqual([["left"], ["right"]]);
});

it("renders scoped gates and execution ends after lifeline reorder", () => {
  const raw = example();
  raw.activations = [0, 1].map(level => ({ id: "e" + level, level, lifeline: "a",
    startMessageId: "first", endMessageId: level ? "middle" : "last" }));
  const scoped = edit(raw, put({ kind: "ordering", scope: { kind: "operand", id: "yes" },
    targets: [{kind: "execution", id: "e1", end: "start"}, endpoint("first", "receive")] }));
  const frame = edit(scoped, put({ ...actual(scoped), scope: { kind: "frame", id: "choice" } }));
  const m = reopen(frame);
  const before = svg(m);
  expect(before.match(/class="dsd-ordering"/g)).toHaveLength(2);
  expect(before.match(/class="dsd-gate"/g)).toHaveLength(2);
  const [a,b] = m.lifelines;
  [a.x, b.x] = [b.x, a.x];
  expect(svg(m).split('class="dsd-gate"').at(-1)).not.toEqual(before.split('class="dsd-gate"').at(-1));
  expect(svg(m)).not.toMatch(/NaN|undefined/);
});

it("rejects cycles, absent ends, dangling references and invalid pairs atomically", () => {
  const m = example();
  const snapshot = structuredClone(m);
  const a = actual(m);
  for (const bad of [
    { ...a, side: "other" }, { ...a, name: "mismatch" }, { ...a, scope: undefined },
    { ...a, targets: [endpoint("middle", "receive"), a.targets[1]] },
    { ...a, targets: [endpoint("first", "send")] },
    { ...a, targets: [a.targets[0], a] },
    { kind: "ordering", targets: [...relation(m).targets].reverse() },
    { kind: "ordering", targets: [endpoint("last", "receive"), endpoint("last", "send")] },
    { ...relation(m), targets: [{kind: "message", id: "first"}, endpoint("last", "send")] }
  ]) expect(() => edit(m, put(bad))).toThrow();
  expect(() => edit(m, d => d.messages.pop())).toThrow(/target/);
  expect(() => project(m, { orderingRecords: [a, a] })).toThrow(/duplicate/);
  expect(m).toEqual(snapshot);
});
