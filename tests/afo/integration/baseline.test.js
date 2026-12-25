import { it, expect } from "vitest";
import { prettyToRaw } from "../../../src/sequence/pretty/adapter.js";
import { parse } from "../../../src/sequence/pretty/parser.js";
import messages from "../../../src/sequence/pretty/messages.json";
import { uses, endpoint } from "../../../fixtures/afo/uses.js";
import { resolve, markTarget, selectedTarget, edit, project, geometryKey, point } from "../../../src/sequence/contracts/foundation.js";
import { computeInitialLayout } from "../../../src/sequence/layout/layoutEngine.js";
import { loadOrComputeLayout, saveLayout } from "../../../src/sequence/persistence/storage.js";

it("reports current native parser coverage without treating rejection as acceptance", () => {
  for (const input of ["i1", "i1 seq (i2 par i3)", "i1 seq i2 . 0", "i1 . i2 . C", "i1 strict i2 . C", "i1 >> i2 >> i1", "ref Pay alt ref Pay", "i1 alt[g1,g2] i2 alt[g3] i3"]) {
    try { console.info(input, JSON.stringify(parse(input))); }
    catch (error) { console.info(input, error.message); }
  }
  expect(parse("i1 strict i2 . C")).toBeDefined();
});
it("projects message lifetimes and absent ends", () => {
  const raw = prettyToRaw(messages);
  expect(raw.messages.map(m => m.type)).toEqual(["found","synchronous","synchronous","create",
    "asynchronous",expect.any(String),"destroy","reply","lost","asynchronous"]);
  expect(resolve(raw, endpoint(raw.messages[0].id, "send"))).toBeUndefined();
  expect(resolve(raw, endpoint(raw.messages[8].id, "receive"))).toBeUndefined();
});
it("supports independent execution boundaries and gate geometry without model coordinates", () => {
  const raw = uses();
  raw.activations = [{ id:"exec", lifeline:"a", startMessageId:"first", endMessageId:"last" }];
  const gate = {kind:"gate", id:"G"};
  const start = {kind:"execution", id:"exec", end:"start"};
  const model = computeInitialLayout(edit(raw, m => m.meta.afo.records.push({ ...gate, targets:[start] })));
  expect(resolve(model, start).end).toBe("start");
  expect(point(model, gate, new Map([[geometryKey(gate), {x:1,y:2}]]))).toEqual({x:1,y:2});
  const attributes = new Map();
  markTarget({setAttribute:attributes.set.bind(attributes)}, model, start);
  expect(selectedTarget({closest:()=>({getAttribute:attributes.get.bind(attributes)})},model)).toEqual(start);
});
it("projects nested and empty operands and invalidates incompatible saved extensions", () => {
  const raw = uses();
  const data = new Map();
  const store = {getItem:data.get.bind(data),setItem:data.set.bind(data)};
  saveLayout(computeInitialLayout(raw),store);
  raw.fragments.push({id:"inner",type:"opt"});
  raw.meta.afo.records[0].contents.push({kind:"frame",id:"inner"});
  raw.meta.afo.records.push({kind:"operand",id:"empty",frameId:"inner",contents:[]});
  const next = project(raw,{});
  next.meta.afo.revision = "updated";
  expect(next.fragments[1].parentOperandIndex).toBe(0);
  expect(next.fragments[1].operands[0].messageIds).toEqual([]);
  expect(loadOrComputeLayout(next,computeInitialLayout,store).source).toBe("computed");
});
