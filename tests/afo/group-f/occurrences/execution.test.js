import { afterEach, beforeEach, expect, it } from "vitest";
import { endpoint, uses } from "../../../../fixtures/afo/uses.js";
import { inputs, native } from "../../../../fixtures/afo/occurrences/native.js";
import { edit, project, registerFeature, resolve } from "../../../../src/sequence/contracts/foundation.js";
import { addExecution, install, occurrences, reconnect, removeExecution, spans }
  from "../../../../src/sequence/features/occurrences/index.js";
import { computeInitialLayout as layout } from "../../../../src/sequence/layout/layoutEngine.js";
import { renderModelToSvgString as svg } from "../../../../src/sequence/renderer/sequenceSvgRenderer.js";
import { saveLayout, loadLayout } from "../../../../src/sequence/persistence/storage.js";

let uninstall;
beforeEach(() => { uninstall = install(); });
afterEach(() => uninstall());

function points(model) {
  const result = {};
  const release = registerFeature("observer", {
    render(m, view) {
      for (const { id } of spans(m)) {
        result[id] = ["start", "finish"].map(end => view.point({ kind: "execution", id, end }));
      }
    },
  });
  try { svg(model); } finally { release(); }
  return result;
}

it("projects explicit PA data equivalently to hand creation and never guesses an interval", () => {
  const raw = native();
  const context = inputs(raw);
  const generated = project(raw, context);
  const manual = project(raw, {});
  expect(spans(manual)).toEqual([]);
  for (const { start, finish, id } of context.executions) addExecution(manual, start, finish, id);
  expect(project(generated, context)).toEqual(manual);
  expect(svg(layout(generated))).toEqual(svg(layout(manual)));
  expect(svg(layout(generated)).match(/activation-bar/g)).toHaveLength(2);
  expect(svg(layout(generated))).not.toContain("data-afo-target");
});

it("preserves nested links across insertion, deletion, storage and fresh projection", () => {
  const raw = native();
  const model = layout(project(raw, inputs(raw)));
  const [request, check, save] = model.messages;
  const next = edit(model, m => reconnect(m, "inner", "finish", endpoint(save.id, "send")));
  const map = new Map();
  const store = { setItem: map.set.bind(map), getItem: map.get.bind(map) };
  saveLayout(next, store);
  const { activations, meta } = loadLayout(raw.diagramId, store);
  const source = { ...raw, activations, meta };
  source.messages.splice(1, 0, { ...request, id: "inserted" });
  const inserted = layout(project(source, {}));
  const { outer, inner } = points(inserted);
  expect(inner[0].y).toBe(inserted.messages.find(m => m.id === check.id).y);
  expect(inner[1].y).toBe(inserted.messages.find(m => m.id === save.id).y);
  expect(inner[0].x).toBe(outer[0].x + 6);
  expect(inner[0].y).toBeGreaterThan(check.y);
  source.messages.splice(1, 1);
  expect(points(layout(project(source, {})))).toEqual(points(next));
  expect(points(model).inner[1].y).toBe(save.y + 28);
});

it("keeps self send and receive distinct and handles crossing executions", () => {
  const raw = native();
  const model = project(raw, inputs(raw));
  const [, check, save, result] = raw.messages;
  addExecution(model, endpoint(check.id, "receive"), endpoint(result.id, "send"), "cross");
  addExecution(model, endpoint(save.id, "send"), endpoint(save.id, "receive"), "self");
  const p = points(layout(model));
  expect(p.self[1].y - p.self[0].y).toBe(28);
  expect(new Set(Object.values(p).map(pair => pair[0].x)).size).toBe(4);
});

it("rejects missing ends, wrong lifelines, reversed ranges and duplicate identities", () => {
  const raw = uses();
  raw.messages.push({ id: "lost", sender: "a", type: "lost" },
    { id: "found", receiver: "b", type: "found" });
  expect(occurrences(raw)).toHaveLength(8);
  const send = id => endpoint(id, "send");
  for (const [start, finish] of [[send("found"), send("last")], [send("last"), send("middle")],
    [send("middle"), endpoint("last", "receive")], [send("first"), endpoint("lost", "receive")]]) {
    expect(() => addExecution(raw, start, finish)).toThrow();
  }
  addExecution(raw, send("first"), send("last"), "A");
  expect(() => addExecution(raw, send("first"), send("last"), "A")).toThrow();
  expect(() => edit(raw, m => m.messages.splice(0, 1))).toThrow();
});

it("protects execution attachments until explicitly detached in the same transaction", () => {
  const model = uses();
  const id = addExecution(model, endpoint("first", "send"), endpoint("last", "send"));
  const target = { kind: "execution", id, end: "start" };
  model.meta.afo.records.push({ kind: "duration", id: "D", targets: [target] });
  expect(() => edit(model, m => removeExecution(m, id))).toThrow(/target/);
  const changed = edit(model, m => reconnect(m, id, "start", endpoint("middle", "send")));
  expect(resolve(changed, target).record.id).toBe(id);
  const deleted = edit(changed, m => {
    m.meta.afo.records.pop();
    removeExecution(m, id);
  });
  expect(resolve(deleted, target)).toBeUndefined();
  expect(spans(deleted)).toEqual([]);
});

it("remeasures a compact self call and hides it with its frame", () => {
  const raw = native();
  const id = raw.messages[1].id;
  raw.fragments = [{ id: "loop", type: "loop", messageIds: [id] }];
  const model = project(raw, {});
  addExecution(model, endpoint(id, "send"), endpoint(id, "receive"), "self");
  const view = layout(model);
  const key = JSON.stringify([["diagram", raw.diagramId], ["fragment", "loop"]]);
  view.navigation = { frames: { [key]: "compact" } };
  const [a, b] = points(view).self;
  expect(b.y - a.y).toBeGreaterThan(0);
  expect(b.y - a.y).toBeLessThanOrEqual(14.001);
  view.navigation.frames[key] = "collapsed";
  expect(points(view).self).toEqual([undefined, undefined]);
  expect(svg(view)).not.toContain("activation-bar");
});

it("rejects duplicate source records and broken imported spans", () => {
  const raw = native();
  const { executions } = inputs(raw);
  expect(() => project(raw, { executions: [...executions, executions[0]] })).toThrow(/Duplicate/);
  const model = project(raw, { executions });
  model.activations[0].lifeline = "Client";
  expect(() => project(model, {})).toThrow(/span/);
});
