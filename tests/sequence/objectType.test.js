import { it, expect } from "vitest";
import { prettyToRaw } from "../../src/sequence/pretty/adapter.js";
import { computeInitialLayout } from "../../src/sequence/layout/layoutEngine.js";
import { addLifeline, updateLifeline, deleteLifeline } from "../../src/sequence/editor/editorState.js";
import { serializeLayout, parseImportedJson } from "../../src/sequence/persistence/storage.js";

const binding = { instanceId: "obj", typeId: "class" };
const structure = [{id:"obj", name:"cart", typeId:"class"}, {id:"class", name:"Basket"}];
const input = {
  participants: [{id:"a"}, {id:"b"}],
  interactions: {send:{from:"a", to:"b", type:"sync", label:"send"}},
};
const generate = model => computeInitialLayout(prettyToRaw({algebra:"send", model}));

it("resolves names by structure ID on fresh projection", () => {
  const model = {...input, library:{structure}, participants:[{id:"a", ...binding}, {id:"b"}]};
  const diagram = generate(model);
  expect(diagram.lifelines[0]).toMatchObject({...binding, label:"cart : Basket"});
  const context = structuredClone(diagram.meta.context);
  context.structure[1].name = "Order";
  expect(generate(context).lifelines[0].label).toBe("cart : Order");
  expect(diagram.lifelines[0].label).toBe("cart : Basket");
});

it("creates and edits a typed participant, reopens and regenerates from PA", () => {
  const original = generate(input);
  const {model} = addLifeline(original, {id:"c", ...binding, instanceName:"x", typeName:"X"});
  const edited = updateLifeline(model, "c", {instanceName:"y", typeName:"Y"});
  const saved = parseImportedJson(serializeLayout(edited), computeInitialLayout).model;
  for (const diagram of [saved, generate(saved.meta.context)]) {
    expect(diagram.lifelines.find(l => l.id === "c")).toMatchObject({...binding, label:"y : Y"});
  }
  expect(original.meta.context.participants).toHaveLength(2);
  expect(deleteLifeline(saved, "c").meta.context.participants).toHaveLength(2);
});

it("rejects unresolved bindings without guessing from display labels", () => {
  const diagram = generate({...input, structure});
  expect(() => updateLifeline(diagram, "a", {...binding, typeId:"missing"})).toThrow(/Unknown structure/);
  expect(updateLifeline(diagram, "a", {label:"x : Y"}).lifelines[0].typeId).toBeUndefined();
});

it("allows manual typed lifelines when structure list is empty", () => {
  const diagram = generate({...input, structure: []});
  const {model} = addLifeline(diagram, {id:"c", ...binding, instanceName:"cart", typeName:"Basket"});
  expect(model.lifelines.find(l => l.id === "c")).toMatchObject({...binding, label:"cart : Basket"});
  const updated = updateLifeline(model, "c", {instanceName:"order", typeName:"Order"});
  expect(updated.lifelines.find(l => l.id === "c")).toMatchObject({...binding, label:"order : Order"});
});
