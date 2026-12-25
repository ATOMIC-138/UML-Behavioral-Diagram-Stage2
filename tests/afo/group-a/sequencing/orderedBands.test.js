import { it, expect } from "vitest";
import { uses } from "../../../../fixtures/afo/uses.js";
import { project } from "../../../../src/sequence/contracts/foundation.js";
import { prettyToRaw } from "../../../../src/sequence/pretty/adapter.js";
import { computeInitialLayout as layout } from "../../../../src/sequence/layout/layoutEngine.js";
import { updateFragment, deleteReference } from "../../../../src/sequence/editor/editorState.js";
import { serializeLayout, parseImportedJson } from "../../../../src/sequence/persistence/storage.js";
import { renderModelToSvgString } from "../../../../src/sequence/renderer/sequenceSvgRenderer.js";

const reopen = model => parseImportedJson(serializeLayout(model), layout).model;

it("separates nested ref, message and empty operands without changing direct membership", () => {
  const raw = prettyToRaw({ algebra: "(ref Pay alt ref Pay) >> (i1 . C)", model: {
    participants: [{id:"a"}, {id:"b"}], references: { Pay:{participants:["a","b"]} },
    interactions: { i1:{from:"a",to:"b",label:"done",type:"sync"} },
  } });
  const initial = layout(raw);
  const [outer, inner] = initial.fragments;
  const [first, second] = initial.references;
  expect(inner.y).toBeGreaterThan(outer.y);
  expect(first.y + first.height).toBeLessThan(inner.dividers[0]);
  expect(second.y).toBeGreaterThan(inner.dividers[0]);
  expect(second.y + second.height).toBeLessThan(inner.y + inner.height);
  expect(inner.y + inner.height).toBeLessThan(outer.dividers[0]);
  expect(initial.messages[0].y).toBeGreaterThan(outer.dividers[0]);
  const edited = reopen(deleteReference(initial, first.id));
  const regenerated = layout(edited);
  expect(regenerated.fragments[1].operands[0].members).toEqual([]);
  expect(regenerated.fragments[1].dividers[0]).toBeGreaterThan(regenerated.fragments[1].y + 45);
  expect(regenerated.references[0].y).toBeGreaterThan(regenerated.fragments[1].dividers[0]);
  expect(renderModelToSvgString(regenerated)).toContain("Pay");
});

it("keeps Foundation operand order, guard edits and ordering endpoints through insertion and reprojection", () => {
  const source = uses();
  const edited = updateFragment(layout(source), "choice", {operandGuards:["accepted",""]});
  const saved = reopen(edited);
  saved.messages.unshift({...saved.messages[0], id:"inserted"});
  const fresh = layout(project(saved, {}));
  expect(fresh.fragments[0].operands[0]).toMatchObject({
    id:"yes", guard:"accepted", members:[{kind:"message",id:"first"},{kind:"ref",id:"left"}],
  });
  expect(fresh.meta.afo.records.find(r => r.id === "relation").targets)
    .toEqual([{kind:"message",id:"middle",end:"send"},{kind:"message",id:"last",end:"receive"}]);
  expect(source.meta.afo.records[0].guard).toBeUndefined();
});
