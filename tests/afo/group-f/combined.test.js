import { beforeEach, it, expect } from "vitest";
import { combined, case3 } from "../../../fixtures/afo/groupF.js";
import { installGroupF } from "../../../src/sequence/features/groupF.js";
import { prettyToRaw } from "../../../src/sequence/pretty/adapter.js";
import { edit, registerFeature, resolve } from "../../../src/sequence/contracts/foundation.js";
import { computeInitialLayout as layout } from "../../../src/sequence/layout/layoutEngine.js";
import { renderModelToSvgString as svg } from "../../../src/sequence/renderer/sequenceSvgRenderer.js";
import { saveLayout, loadLayout, serializeLayout, parseImportedJson } from "../../../src/sequence/persistence/storage.js";
import { addMessage, deleteMessage, moveLifeline, updateReference } from "../../../src/sequence/editor/editorState.js";
import { changeMode, prepareNavigation, effectiveMode, framePath, rootPath } from "../../../src/sequence/editor/hierarchyState.js";
import { regenerateInteractionLayout, saveMessageUse, interactionEditorDefinition } from "../../../src/sequence/features/interaction/editing";
import { storedInteractionDefinition, callBindings } from "../../../src/sequence/features/interaction/model";
import { spans, reconnect, occurrences } from "../../../src/sequence/features/occurrences/index.js";

beforeEach(() => installGroupF());
const records = m => m.meta.afo.records;
const path = (m, r) => framePath(framePath(rootPath(m), "fragment", r.parentFragmentId), "ref", r.id);
const links = m => m.references.map(({ id, targetDiagramId, parentOperandIndex, participantBindings, arguments: args, returns }) =>
  [id, targetDiagramId, parentOperandIndex, participantBindings, args, returns]);

function roundtrip(m) {
  const data = new Map();
  const store = { getItem: data.get.bind(data), setItem: data.set.bind(data) };
  saveLayout(m, store);
  const saved = loadLayout(m.diagramId, store);
  const opened = parseImportedJson(serializeLayout(saved), layout).model;
  const fresh = prepareNavigation(regenerateInteractionLayout(opened));
  for (const step of [saved, opened, fresh]) {
    expect(records(step)).toEqual(records(m));
    expect(links(step)).toEqual(links(m));
    expect(step.messages.map(r => r.id)).toEqual(m.messages.map(r => r.id));
  }
  return fresh;
}

it("Case 3 keeps two uses of Pay independent through collapse, reopen and projection", () => {
  let m = prepareNavigation(layout(prettyToRaw(case3())));
  const [a,b] = m.references;
  expect(a.id).not.toBe(b.id);
  const bind = (r, buyer) => { m = updateReference(m, r.id, { participantBindings: { buyer } }); };
  bind(a, "Client");
  bind(b, "Server");
  m.navigation = changeMode(m.navigation, path(m, a), "expanded");
  bind(a, "Backup");
  m.navigation = changeMode(m.navigation, path(m, a), "collapsed");
  const n = roundtrip(m);
  expect(n.references.map(r => [r.targetDiagramId, r.participantBindings.buyer])).toEqual([["Pay","Backup"],["Pay","Server"]]);
  expect(records(n).filter(r => r.kind === "operand").map(r => r.contents[0].id)).toEqual([a.id,b.id]);
  expect(effectiveMode(n.navigation, path(n,a), 2)).toBe("collapsed");
  expect(svg(n).match(/dsd-nested-interaction/g)).toHaveLength(1);
  n.navigation = changeMode(n.navigation, path(n,a), "expanded");
  expect(svg(n).match(/dsd-nested-interaction/g)).toHaveLength(2);
});

it("Case 6 projects a typed frame, bound calls, ordered refs and overlapping intervals", () => {
  const release = installGroupF();
  release();
  const m = roundtrip(layout(combined()));
  expect(storedInteractionDefinition(m).parameters.map(p => p.type)).toEqual(["Money", "Receipt"]);
  expect(occurrences(m)).toHaveLength(8);
  const out = svg(m);
  for (const text of ["Checkout", "Money", "charge", "amount", "receipt", "valid"]) expect(out).toContain(text);
  expect(out.match(/activation-bar/g)).toHaveLength(3);
  expect(out.match(/dsd-nested-interaction/g)).toHaveLength(2);
  expect(out).not.toMatch(/NaN|undefined|data-afo-target/);
  const [a,b] = m.references;
  expect(a.y + a.height).toBeLessThan(b.y);
});

it("edits use, ref and execution independently then remeasures after lifeline reorder", () => {
  let m = layout(combined());
  const [first,,save] = m.messages;
  const original = structuredClone(spans(m));
  m = saveMessageUse(m, first.id, { ...interactionEditorDefinition(m, first, "use"), arguments: ["discount"] });
  m = updateReference(m, m.references[0].id, { returns: { receipt: "changed" } });
  expect(spans(m)).toEqual(original);
  m = edit(m, d => reconnect(d, "inner", "finish", { kind: "message", id: save.id, end: "send" }));
  const bars = n => svg(n).match(/<rect[^>]+activation-bar[^>]+>/g);
  const before = bars(m);
  m = moveLifeline(m, "Server", Math.max(...m.lifelines.map(l => l.x)) + 120);
  expect(bars(m)).not.toEqual(before);
  const fresh = roundtrip(m);
  expect(callBindings(fresh, fresh.messages[0]).arguments).toEqual(["discount"]);
  expect(fresh.references.map(r => r.returns.receipt)).toEqual(["changed", "second"]);
  expect(spans(fresh)[1].targets[2].end).toBe("send");
});

it("keeps stable targets on insertion and rejects a removed or rebound execution endpoint", () => {
  const m = layout(combined());
  const added = addMessage(m, { sender: "Server", receiver: "Client", interaction: "i4", y: 98 });
  const next = added.model;
  next.messages.unshift(next.messages.pop());
  const root = records(next).find(r => r.kind === "interactionOrder");
  root.contents.unshift(root.contents.pop());
  const fresh = roundtrip(next);
  expect(resolve(fresh, spans(fresh)[0].targets[1]).record.id).toBe(m.messages[0].id);
  expect(records(roundtrip(deleteMessage(fresh, added.message.id)))).toEqual(records(m));
  expect(() => serializeLayout(deleteMessage(m, m.messages[0].id))).toThrow();
  const bad = structuredClone(m);
  bad.messages[0].receiver = "Client";
  expect(() => serializeLayout(bad)).toThrow();
});

it("runs the shared projection once and releases only the last workspace registration", () => {
  let calls = 0;
  const release = installGroupF();
  const stop = registerFeature("projection-counter", { project() { calls++; } });
  try {
    release();
    release();
    const model = prettyToRaw(case3());
    expect(calls).toBe(1);
    expect(records(model).filter(r => r.kind === "operand")).toHaveLength(2);
  } finally {
    stop();
  }
});
