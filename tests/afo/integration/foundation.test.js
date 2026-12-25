import { expect, it } from "vitest";
import { uses, endpoint } from "../../../fixtures/afo/uses.js";
import { project, registerFeature, edit, point, resolve, newId } from "../../../src/sequence/contracts/foundation.js";
import { computeInitialLayout as layout } from "../../../src/sequence/layout/layoutEngine.js";
import { saveLayout, loadLayout, parseImportedJson, serializeLayout } from "../../../src/sequence/persistence/storage.js";
import { renderModelToSvgString } from "../../../src/sequence/renderer/sequenceSvgRenderer.js";
import { validateSequenceDocument } from "../../../src/shared/hierarchy/adapters/sequence/rules";
import { prettyToRaw } from "../../../src/sequence/pretty/adapter.js";
import fragments from "../../../src/sequence/pretty/fragments.json";
import workflow from "../../../src/sequence/pretty/workflow.json";
import messages from "../../../src/sequence/pretty/messages.json";

it("keeps both ends after inserting a use and recomputing layout", () => {
  const raw = uses();
  const changed = edit(raw, m => m.messages.unshift({ ...m.messages[0], id: newId("usage") }));
  const model = layout(changed);
  const [send, receive] = model.meta.afo.records[2].targets;
  expect(resolve(model, receive).record).toBe(model.messages[3]);
  expect(point(model, send).y).toBe(model.messages[2].y);
  expect(point(model, receive).x).not.toBe(point(model, endpoint("last", "send")).x);
});
it("keeps ordered and ref-only operands and per-use actuals across storage", () => {
  const data = new Map();
  const store = { setItem: data.set.bind(data), getItem: data.get.bind(data) };
  const model = edit(layout(uses()), m => { m.references[0].arguments[0] = "changed"; });
  saveLayout(model, store);
  const loaded = loadLayout("orders", store);
  expect(loaded.meta.afo).toEqual(uses().meta.afo);
  expect(loaded.references.map(r => r.arguments[0])).toEqual(["changed", "right"]);
  expect(loaded.references.map(r => r.participantBindings.buyer)).toEqual(["a", "b"]);
  expect(layout(project(loaded, {})).meta.afo).toEqual(model.meta.afo);
});
it("rejects dangling, duplicate and cyclic links without changing the original", () => {
  const raw = uses();
  expect(() => edit(raw, m => m.messages.pop())).toThrow(/target/);
  expect(() => edit(raw, m => m.messages.push(m.messages[0]))).toThrow(/duplicate/);
  expect(() => edit(raw, m => m.meta.afo.records[0].contents.push({kind:"frame",id:"choice"}))).toThrow(/cyclic/);
  expect(raw.messages).toHaveLength(3);
});
it("shares projection and SVG export hooks", () => {
  const raw = uses();
  const undo = registerFeature("probe", {
    project(m, context) { m.meta.afo.records.push(context.record); },
    render(m, { svg, doc, createSvgElement, point }) {
      const { x, y } = point(m.meta.afo.records.at(-1).targets[0]);
      svg.appendChild(createSvgElement(doc, "circle", { id: "probe", cx: x, cy: y, r: 2 }));
    }
  });
  try {
    const model = project(raw, { record: { kind: "time", id: "t", targets: [endpoint("last","send")] } });
    expect(renderModelToSvgString(layout(model))).toContain('id="probe"');
  } finally { undo(); }
});
it("round trips legacy Pretty presets and checks the current operator inventory", () => {
  const models = [fragments, workflow, messages].map(input => layout(prettyToRaw(input)));
  for (const model of models) {
    const reopened = parseImportedJson(serializeLayout(model), layout).model;
    expect(reopened.messages).toEqual(model.messages);
    expect(renderModelToSvgString(reopened)).toContain("<svg");
  }
  expect(new Set(models.flatMap(m => m.fragments.map(f => f.type))).size).toBe(12);
  expect(models.map(m => m.activations?.length ?? 0).slice(1)).toEqual([4, 3]);
  expect(models[2].notes).toHaveLength(2);
});
it("keeps operand.members synchronized with operand.contents on edit", () => {
  const model = layout(uses());
  const refOp = model.fragments[0].operands[1];
  expect(Array.isArray(refOp.members)).toBe(true);
  const edited = edit(model, m => {
    const opRecord = m.meta.afo.records.find(r => r.kind === "operand" && r.id === refOp.id);
    const refChild = opRecord.contents.find(c => c.kind === "ref");
    opRecord.contents = opRecord.contents.filter(c => c !== refChild);
    const ref = m.references.find(r => r.id === refChild.id);
    delete ref.parentFragmentId;
    delete ref.parentOperandIndex;
  });
  const updatedOp = edited.fragments[0].operands[1];
  expect(updatedOp.members).toEqual([]);
  expect(validateSequenceDocument(edited).ok).toBe(true);
});
