import { project } from "../../src/sequence/contracts/foundation.js";
import { uses } from "./uses.js";
import { gates, nativeInput } from "./ordering/demo.js";
import { records } from "./timing/input.js";
import { example } from "./annotations/input.js";

// Run with Group O registered, just like the production workspace.
export function combined() {
  const raw = uses();
  raw.diagramId = "group-o-dense";
  // The legacy layout starts successive unscheduled refs 70px apart.
  raw.references[0].height = 66;
  raw.references[1].height = 180;
  raw.interactionDefinitions = { Pay: { ...nativeInput(), diagramId: "Pay" } };
  // The actual child definition uses lifeline a, not the generic fixture name buyer.
  for (const ref of raw.references) ref.participantBindings = { a: ref.participantBindings.buyer };
  raw.activations = [0, 1].map(level => ({
    id: "e" + level, level, lifeline: "a",
    startMessageId: "first", endMessageId: level ? "middle" : "last"
  }));
  const { raw: source, annotations } = example();
  const ids = new Map(source.messages.map((m, i) => [m.id, raw.messages[i].id]));
  for (const item of annotations) {
    for (const t of item.targets) if (t.kind === "message") t.id = ids.get(t.id);
  }
  return project(raw, {
    orderingRecords: gates("first", "last", { kind: "ref", id: "left" }),
    timing: records(), annotations
  });
}
