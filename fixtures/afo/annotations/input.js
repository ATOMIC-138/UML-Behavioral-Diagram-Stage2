import { prettyToRaw } from "../../../src/sequence/pretty/adapter.js";
import { endpoint } from "../uses.js";

export const line = id => ({ kind: "lifeline", id });
export const input = {
  diagramId: "o3-review",
  algebra: "i1 . i2 . i1 . C",
  model: {
    participants: [{ id: "a", label: "Client" }, { id: "b", label: "Server" }],
    interactions: {
      i1: { type: "sync", label: "submit()", from: "a", to: "b" },
      i2: { type: "reply", label: "accepted", from: "b", to: "a" },
    },
  },
};

export function example() {
  const raw = prettyToRaw(input);
  // Endpoints refer only to this parse. Subsequent edits retain the use IDs.
  const [first, middle, last] = raw.messages;
  const annotations = [
    { kind: "stateInvariant", id: "ready", condition: "ready", targets: [line("a")], position: "before" },
    { kind: "continuation", id: "retry", name: "retry", position: "after",
      targets: [line("a"), line("b"), endpoint(middle.id, "receive")] },
    { kind: "constraint", id: "limit", expression: "count < 3", text: "attempt limit",
      targets: [endpoint(first.id, "send"), endpoint(last.id, "receive")] },
    { kind: "noteAttachment", id: "help", text: "Check response", targets: [endpoint(middle.id, "send")] },
  ];
  return { raw, annotations };
}
