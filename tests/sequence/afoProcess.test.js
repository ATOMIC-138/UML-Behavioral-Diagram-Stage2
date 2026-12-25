import { expect, it } from "vitest";
import { prettyToRaw } from "../../src/sequence/pretty/adapter.js";
import { computeInitialLayout } from "../../src/sequence/layout/layoutEngine.js";
import { updateFragment } from "../../src/sequence/editor/editorState.js";
import { parseImportedJson, serializeLayout } from "../../src/sequence/persistence/storage.js";

function generate(algebra) {
  const interactions = Object.fromEntries(["i1", "i2", "i3"].map(label =>
    [label, { label, from: "a", to: "b", type: "sync", guard: "msg" }]));
  return prettyToRaw({ algebra, model: { participants: [{ id: "a" }, { id: "b" }], interactions } });
}

it("keeps the complete parallel operand inside weak sequencing", () => {
  const diagram = generate("i1 seq (i2 par i3)");
  expect(diagram.fragments.map(f => f.type)).toEqual(["seq", "par"]);
  const [outer, inner] = diagram.fragments;
  expect(outer.operands[1].members).toEqual([{kind:"fragment", id:inner.id}]);
  expect(inner.operands.map(o => o.messageIds)).toEqual([["occ2"], ["occ3"]]);
});

it.each([">>", "strict", "."])("keeps strict %s order with a grouped operand", op => {
  const diagram = generate("(i1 seq i2) " + op + " i3");
  expect(diagram.fragments.map(f => f.type)).toEqual(["strict", "seq"]);
  expect(diagram.fragments[0].operands.map(o => o.messageIds)).toEqual([["occ1","occ2"], ["occ3"]]);
});

it("keeps separate repeated uses in strict chains", () => {
  const diagram = generate("i1 >> i2 >> i1");
  expect(diagram.fragments[0].operands.map(o => o.messageIds)).toEqual([["occ1"],["occ2"],["occ3"]]);
  expect(diagram.messages.map(m => m.interaction)).toEqual(["i1","i2","i1"]);
});

it("changes only the third guard across layout and file reopen", () => {
  const diagram = computeInitialLayout(generate("i1 alt[g1,g2] i2 alt[g3] i3"));
  const guards = diagram.fragments[0].operands.map(o => o.guard);
  expect(guards).toEqual(["g1","g2","g3"]);
  guards[2] = "edited";
  const edited = updateFragment(diagram, diagram.fragments[0].id, { operandGuards: guards });
  const reopened = parseImportedJson(serializeLayout(edited), computeInitialLayout).model;
  expect(reopened.fragments[0].operands.map(o => o.guard)).toEqual(guards);
  expect(reopened.messages.map(m => m.guard)).toEqual(["msg","msg","msg"]);
});

it("retains omitted guards", () => {
  expect(generate("i1 alt[-,g2] i2 alt i3").fragments[0].operands.map(o => o.guard)).toEqual(["","g2",""]);
});
