import { endpoint, uses } from "../uses.js";
import { prettyToRaw } from "../../../src/sequence/pretty/adapter.js";
import { project } from "../../../src/sequence/contracts/foundation.js";

export function nativeInput(algebra = "i1 . i2 . i1 . C") {
  return prettyToRaw({
    diagramId: "native-order",
    algebra,
    model: {
      participants: [{ id: "a" }, { id: "b" }],
      interactions: {
        i1: { from: "a", to: "b", type: "sync", label: "submit()" },
        i2: { from: "b", to: "a", type: "async", label: "ack()" }
      }
    }
  });
}

export function gates(first, last, scope) {
  return [
    { kind: "gate", role: "formal", id: "in", name: "submit", side: "left",
      targets: [endpoint(first, "send")] },
    { kind: "gate", role: "actual", id: "out", name: "submit", side: "right", scope,
      targets: [endpoint(last, "receive"), { kind: "gate", id: "in" }] }
  ];
}

export function example() {
  return project(uses(), { orderingRecords: gates("first", "last", { kind: "ref", id: "left" }) });
}
