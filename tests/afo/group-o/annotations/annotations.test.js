import { afterAll, beforeAll, expect, it } from "vitest";
import { example, line } from "../../../../fixtures/afo/annotations/input.js";
import { uses, endpoint } from "../../../../fixtures/afo/uses.js";
import { edit, geometryKey, project, registerFeature, resolve } from "../../../../src/sequence/contracts/foundation.js";
import { install } from "../../../../src/sequence/features/annotations/index.js";
import { records, identity, setAnnotation, removeAnnotation, regenerate } from "../../../../src/sequence/features/annotations/model.js";
import { annotationBoxes } from "../../../../src/sequence/features/annotations/layout.js";
import { computeInitialLayout as layout } from "../../../../src/sequence/layout/layoutEngine.js";
import { moveNote, deleteMessage } from "../../../../src/sequence/editor/editorState.js";
import { changeMode, rootPath, framePath, prepareNavigation } from "../../../../src/sequence/editor/hierarchyState.js";
import { renderModelToSvgString as svg } from "../../../../src/sequence/renderer/sequenceSvgRenderer.js";
import { loadLayout, saveLayout, serializeLayout, parseImportedJson } from "../../../../src/sequence/persistence/storage.js";

let uninstall;
beforeAll(() => { uninstall = install(); });
afterAll(() => uninstall());
const generate = () => {
  const { raw, annotations } = example();
  return project(raw, { annotations });
};
const box = (model, item) => annotationBoxes(model).get(geometryKey(identity(item)));

it.each(example().annotations)("generates, edits, saves, regenerates and directly creates $kind", original => {
  const { raw } = example();
  const projected = project(raw, { annotations: [original] });
  expect(project(projected, { annotations: [original] })).toEqual(projected);
  expect(raw.meta.afo).toBeUndefined();
  const view = layout(projected);
  expect(svg(view)).toContain('data-notation="' + original.kind + '"');
  const updated = {
    stateInvariant: { condition: "active", targets: [line("b"), endpoint("occ1", "receive")] },
    continuation: { name: "repeat", targets: [line("b"), endpoint("occ3", "receive")] },
    constraint: { expression: "amount <= 20", text: "allowed", targets: [line("a")] },
    noteAttachment: { text: "New <note>", targets: [endpoint("occ3", "send")] },
  }[original.kind];
  const item = { ...original, ...updated };
  const changed = edit(view, draft => setAnnotation(draft, item));
  const data = new Map();
  const store = { getItem: data.get.bind(data), setItem: data.set.bind(data) };
  saveLayout(changed, store);
  const loaded = loadLayout(view.diagramId, store);
  const reopened = parseImportedJson(serializeLayout(loaded), layout).model;
  const next = layout(regenerate(reopened));
  const manual = edit(raw, draft => setAnnotation(draft, item));
  expect(records(next)).toEqual([item]);
  expect(records(next)).toEqual(records(manual));
  expect(svg(next)).toContain(({ stateInvariant: "active", continuation: "repeat", constraint: "allowed",
    noteAttachment: "New &lt;note&gt;" })[item.kind]);
  const removed = edit(next, draft => removeAnnotation(draft, item));
  expect(records(regenerate(removed))).toEqual([]);
  expect(resolve(removed, identity(item))).toBeUndefined();
});

it("reserves a row before the first message and spans both reordered lifelines", () => {
  const model = layout(generate());
  const [inv, cont] = records(model);
  const first = box(model, inv);
  expect(first.y).toBeGreaterThan(70);
  expect(first.y + first.height).toBeLessThan(model.messages[0].y - 20);
  const [a,b] = model.lifelines;
  [a.x, b.x] = [b.x, a.x];
  const wide = box(model, cont);
  expect(wide.x).toBeLessThan(Math.min(a.x, b.x));
  expect(wide.x + wide.width).toBeGreaterThan(Math.max(a.x, b.x));
  expect(box(model, inv).x + first.width / 2).toBeCloseTo(model.lifelines.find(l => l.id === "a").x);
  expect(svg(model)).not.toMatch(/NaN|undefined/);
});

it("keeps repeated uses independent across insertion, movement and deletion", () => {
  const note = { kind: "noteAttachment", text: "receipt", targets: [endpoint("last", "receive")] };
  const raw = edit(uses(), m => setAnnotation(m, note));
  const id = records(raw).at(-1).id;
  expect(id).toMatch(/^annotation-/);
  const added = edit(raw, m => m.messages.unshift({ ...m.messages[0], id: "extra" }));
  const model = layout(added);
  const moved = moveNote(model, id, 32, 16);
  expect(moved.notes[0].x).toBe(model.notes[0].x + 32);
  expect(records(moved)).toEqual(records(raw));
  expect(layout(regenerate(moved)).notes[0].x).toBe(moved.notes[0].x);
  expect(svg(moved)).toContain('y1="' + moved.messages[3].y + '"');
  expect(records(deleteMessage(moved, "extra")).at(-1).targets).toEqual(note.targets);
  expect(() => edit(raw, m => m.messages.pop())).toThrow(/target/);
});

it("retains operand order, unpairs deleted peers and moves membership on rescope", () => {
  const base = { kind: "continuation", name: "join", targets: [line("a"), line("b")], position: "before" };
  const one = { ...base, id: "one", scope: { kind: "operand", id: "yes" } };
  const two = { ...base, id: "two", scope: { kind: "operand", id: "no" }, pairId: "one" };
  const model = edit(uses(), m => {
    setAnnotation(m, one, { kind: "ref", id: "left" });
    setAnnotation(m, two);
    setAnnotation(m, { ...two, name: "next" });
  });
  expect(records(model)[0].contents.map(t => t.id)).toEqual(["first", "one", "left"]);
  expect(records(model).at(-2)).toMatchObject({ pairId: "two", name: "next" });
  const changed = edit(model, m => {
    removeAnnotation(m, two);
    setAnnotation(m, { ...one, scope: two.scope });
  });
  expect(records(changed).at(-1).pairId).toBeUndefined();
  expect(records(changed)[1].contents).toEqual([identity(one), { kind: "ref", id: "right" }]);
  expect(records(changed)[0].contents).toHaveLength(2);
});

it("keeps nested attachments local through ref collapse, expansion and hiding", () => {
  const raw = uses();
  const child = generate();
  child.diagramId = "Pay";
  raw.interactionDefinitions = { Pay: child };
  const note = { kind: "noteAttachment", id: "ref-note", text: "only left",
    scope: { kind: "operand", id: "yes" }, targets: [{ kind: "ref", id: "left" }] };
  const model = prepareNavigation(layout(project(raw, { annotations: [note] })));
  const frame = framePath(rootPath(model), "fragment", "choice");
  const ref = framePath(frame, "ref", "left");
  const show = (path, mode) => {
    model.navigation = changeMode(model.navigation, path, mode);
    return svg(model);
  };
  expect(show(ref, "collapsed").match(/Check response/g)).toHaveLength(1);
  const expanded = show(ref, "expanded");
  expect(expanded.match(/Check response/g)).toHaveLength(2);
  expect(expanded).toContain('x1="' + model.references[0].x + '" y1="' + model.references[0].y + '"');
  expect(show(frame, "hidden")).not.toContain("only left");
  expect(show(frame, "compact")).toContain("only left");
  expect(show(frame, "expanded")).toEqual(expanded);
});

it("uses distinct self receive and execution finish coordinates", () => {
  const raw = uses();
  raw.messages[1].receiver = "a";
  raw.activations = [{ id: "exec", lifeline: "a", startMessageId: "middle", endMessageId: "middle", level: 1 }];
  const model = layout(project(raw, { annotations: [{ kind: "constraint", id: "c", expression: "x", text: "",
    targets: [endpoint("middle", "receive"), {kind: "execution", id: "exec", end: "finish"}] }] }));
  expect(svg(model).split('y1="' + (model.messages[1].y + 28) + '"').length).toBeGreaterThanOrEqual(3);
});

it("blocks deletion of a referenced note until reconnected", () => {
  const model = generate();
  const note = records(model).at(-1);
  const linked = edit(model, m => setAnnotation(m, { ...records(m)[2], targets: [identity(note)] }));
  expect(() => edit(linked, m => removeAnnotation(m, note))).toThrow(/reconnect/);
  const changed = edit(linked, m => {
    setAnnotation(m, records(model)[2]);
    removeAnnotation(m, note);
  });
  expect(changed.notes).toEqual([]);
});

it("orders scoped events and rejects an event on another branch", () => {
  const item = { kind: "stateInvariant", id: "inv", condition: "ready", position: "before",
    scope: { kind: "operand", id: "yes" }, targets: [line("a"), endpoint("first", "send")] };
  const raw = project(uses(), { annotations: [item] });
  expect(records(raw)[0].contents.map(t => t.id)).toEqual(["inv", "first", "left"]);
  const after = edit(raw, m => setAnnotation(m, { ...item, position: "after" }));
  expect(records(after)[0].contents.map(t => t.id)).toEqual(["first", "inv", "left"]);
  expect(() => edit(after, m => setAnnotation(m, { ...item, scope: {kind: "operand", id: "no"} }))).toThrow();
});

it("rejects malformed imported layout, duplicate projection IDs and stored coordinates", () => {
  const model = layout(generate());
  const note = records(model).at(-1);
  expect(() => project(model, { annotations: [note, note] })).toThrow(/duplicate/);
  note.x = 123;
  expect(() => serializeLayout(model)).toThrow(/geometry/);
  delete note.x;
  note.text = "mismatched";
  expect(() => parseImportedJson(JSON.stringify(model), layout)).toThrow(/invalid note/);
});

it("keeps legacy notes editable without duplicating them", () => {
  const raw = example().raw;
  raw.notes = [{ id: "old", text: "old", x: 550, y: 300 }];
  const model = layout(raw);
  const updated = edit(model, m => setAnnotation(m, { kind: "noteAttachment", id: "old",
    text: "edited", targets: [line("b")] }));
  expect(updated.notes).toHaveLength(1);
  expect(svg(updated).match(/edited/g)).toHaveLength(1);
  expect(updated.notes[0].x).toBe(550);
});

it("renders a note linked to externally measured geometry in a dense model", () => {
  const raw = uses();
  raw.activations = [0, 1].map(level => ({ id: "exec" + level, lifeline: "b", level,
    startMessageId: level ? "middle" : "first", endMessageId: "last" }));
  const gate = { kind: "gate", id: "exit" };
  const time = { kind: "durationConstraint", id: "delay" };
  records(raw).push(gate, { ...time, targets: [endpoint("first", "send"), endpoint("last", "receive")] });
  const undo = registerFeature("o3-test-geometry", {
    measure(m, geometry) {
      geometry.set(geometryKey(gate), { x: 441, y: 122 });
      geometry.set(geometryKey(time), { x: 457, y: 244 });
    },
    render() {},
  });
  try {
    const model = layout(project(raw, { annotations: [example().annotations[0],
      { kind: "noteAttachment", id: "n", text: "review", targets: [gate, time] }] }));
    const output = svg(model);
    expect(output).toContain('x1="441" y1="122"');
    expect(output).toContain('x1="457" y1="244"');
    expect(output.match(/activation-bar/g)).toHaveLength(2);
    expect(output).toContain("{ready}");
  } finally { undo(); }
});

it.each([
  [0, { condition: " " }], [0, { targets: [line("a"), endpoint("occ1", "receive")] }],
  [0, { targets: [line("missing")] }], [0, { position: "after" }],
  [1, { pairId: "retry" }], [1, { targets: [line("a"), line("a")] }],
  [2, { targets: [] }], [2, { expression: "" }], [3, { text: "" }],
  [3, { scope: line("a") }], [3, { targets: [{ kind: "annotation", id: "help" }] }],
])("rejects invalid row %i %j atomically", (i, patch) => {
  const model = generate();
  const copy = structuredClone(model);
  expect(() => edit(model, m => setAnnotation(m, { ...records(m)[i], ...patch }))).toThrow();
  expect(model).toEqual(copy);
});
