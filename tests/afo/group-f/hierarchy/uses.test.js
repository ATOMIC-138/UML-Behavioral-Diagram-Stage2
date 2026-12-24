import { makeWindowSpec, resolveWindowModel } from "../../../../src/sequence/editor/windowView.js";
import { it, expect, beforeEach } from "vitest";
import { uses } from "../../../../fixtures/afo/uses.js";
import { install, placeUse } from "../../../../src/sequence/features/hierarchy/index.js";
import { edit, project, point } from "../../../../src/sequence/contracts/foundation.js";
import { prettyToRaw } from "../../../../src/sequence/pretty/adapter.js";
import { computeInitialLayout as layout } from "../../../../src/sequence/layout/layoutEngine.js";
import { addReference, updateReference, deleteReference } from "../../../../src/sequence/editor/editorState.js";
import { prepareNavigation, changeMode, effectiveMode, framePath, rootPath, targetLayout } from "../../../../src/sequence/editor/hierarchyState.js";
import { serializeLayout, parseImportedJson } from "../../../../src/sequence/persistence/storage.js";
import { renderModelToSvgString } from "../../../../src/sequence/renderer/sequenceSvgRenderer.js";

beforeEach(() => install());
const reopen = model => parseImportedJson(serializeLayout(model), layout).model;
const pay = { diagramId: "Pay", lifelines: [{ id: "buyer" }], messages: [] };
const generate = algebra => prettyToRaw({ diagramId: "orders", algebra, model: {
  participants: [{ id: "a" }, { id: "b" }],
  interactions: { i1: { from: "a", to: "b", label: "Start", type: "sync" } },
  references: { Pay: { participants: ["a", "b"] } },
  interactionDefinitions: { Pay: pay },
} });

it("generates nested PA uses, preserves each call through edits and regeneration", () => {
  const raw = generate("(i1 . C) >> ((ref Pay) par (ref Pay))");
  let model = layout(raw);
  const [a, b] = model.references;
  expect(a.id).not.toBe(b.id);
  expect(model.messages[0].y).toBeLessThan(a.y);
  expect(a.y + a.height).toBeLessThan(b.y);
  expect(a.parentFragmentId).toBe(b.parentFragmentId);
  expect([a.parentOperandIndex, b.parentOperandIndex]).toEqual([0, 1]);
  const manual = uses();
  for (const [i, ref] of model.references.entries()) {
    const { participantBindings, arguments: args, returns } = manual.references[i];
    model = updateReference(model, ref.id, { label: "Payment " + i, participantBindings, arguments: args, returns });
  }
  const next = layout(project(reopen(model), {}));
  for (const [i, ref] of next.references.entries()) {
    const { participantBindings, arguments: args, returns } = manual.references[i];
    expect(ref).toMatchObject({ id: raw.references[i].id, targetDiagramId: "Pay", participantBindings, arguments: args, returns });
  }
  expect(renderModelToSvgString(next)).toContain("Payment 0");
});

it("inserts, reconnects, moves and removes a use without changing siblings", () => {
  const model = layout(uses());
  const { model: added, reference } = addReference(model, { x1: 10, x2: 220, y1: 130, y2: 190 });
  const changed = updateReference(added, reference.id, { targetDiagramId: "Pay", arguments: { price: 20 }, position: { operand: "yes", index: 0 } });
  const next = layout(project(reopen(changed), {}));
  expect(next.references[2].y).toBeLessThan(next.messages[0].y);
  expect(next.messages[0].y).toBeLessThan(next.references[0].y);
  expect(point(next, { kind: "ref", id: reference.id })).toBeDefined();
  const moved = edit(next, placeUse(reference.id, "no", 1));
  expect(moved.references[2].parentOperandIndex).toBe(1);
  const root = edit(moved, placeUse(reference.id));
  expect(root.references[2].parentFragmentId).toBeUndefined();
  expect(deleteReference(moved, reference.id).meta.afo).toEqual(model.meta.afo);
});

it("rejects unknown bindings, invalid placements and dangling dependencies atomically", () => {
  const model = uses();
  expect(() => updateReference(model, "left", { participantBindings: { buyer: "x" } })).toThrow();
  expect(() => edit(model, placeUse("right", "yes", -1))).toThrow();
  expect(() => edit(model, placeUse("right", "missing"))).toThrow();
  model.meta.afo.records.push({ kind: "noteLink", id: "n", targets: [{ kind: "ref", id: "left" }] });
  expect(() => deleteReference(model, "left")).toThrow();
  expect(model.references).toHaveLength(2);
});

it("shares the target while retaining distinct view paths and results", () => {
  const model = prepareNavigation(layout({ ...uses(), interactionDefinitions: { Pay: pay } }));
  const [a, b] = model.references;
  const path = ref => framePath(framePath(rootPath(model), "fragment", "choice"), "ref", ref.id);
  model.navigation = changeMode(model.navigation, path(a), "collapsed");
  const saved = prepareNavigation(reopen(model));
  expect(effectiveMode(saved.navigation, path(a), 2)).toBe("collapsed");
  expect(effectiveMode(saved.navigation, path(b), 2)).toBe("expanded");
  expect(targetLayout(saved, saved.navigation, a)?.diagramId).toBe("Pay");
  expect(targetLayout(saved, saved.navigation, a)).toBe(targetLayout(saved, saved.navigation, b));
  expect(saved.references.map(r => r.returns.amount)).toEqual(["left", "right"]);
  const changed = updateReference(saved, a.id, { targetDiagramId: "Refund" });
  expect(targetLayout(changed, changed.navigation, changed.references[0])).toBeNull();
  expect(changed.references[1].targetDiagramId).toBe("Pay");
});

it("opens distinct child windows without copying call data into the definition", () => {
  const source = prepareNavigation(layout(generate("ref Pay alt ref Pay")));
  const specs = source.references.map((ref, i) => {
    const frame = { ...ref, arguments: [i], returns: { amount: "result" + i } };
    return makeWindowSpec({ model: source, frame, kind: "ref", path: framePath(rootPath(source), "ref", ref.id),
      target: targetLayout(source, source.navigation, ref) }, source, "", {});
  });
  expect(specs[0].key).not.toBe(specs[1].key);
  expect(specs.map(s => s.context.use.returns.amount)).toEqual(["result0", "result1"]);
  for (const spec of specs) {
    expect(resolveWindowModel(spec).diagramId).toBe("Pay");
    expect(resolveWindowModel(spec).returns).toBeUndefined();
  }
});
