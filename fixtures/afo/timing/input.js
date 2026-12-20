import { endpoint } from "../uses.js";
import { prettyToRaw } from "../../../src/sequence/pretty/adapter.js";

export function nativeInput() {
  return prettyToRaw({
    diagramId: "clock",
    algebra: "i1 . i2 . i1 . C",
    model: {
      participants: [{ id: "a", label: "Client" }, { id: "b", label: "Server" }],
      interactions: {
        i1: { from: "a", to: "b", type: "sync", label: "request" },
        i2: { from: "b", to: "a", type: "sync", label: "response" }
      }
    }
  });
}

export function records(first = "first", last = "last") {
  const start = endpoint(first, "send");
  const finish = endpoint(last, "receive");
  const time = { kind: "timeObservation", id: "t" };
  const duration = { kind: "durationObservation", id: "d" };
  return [
    { ...time, targets: [start], name: "t0" },
    { kind: "timeConstraint", id: "tc", targets: [finish], observation: time,
      expression: "t0 + 5", unit: "s" },
    { ...duration, targets: [start, finish], name: "elapsed" },
    { kind: "durationConstraint", id: "dc", targets: [start, finish], observation: duration,
      lower: 0, upper: 12, unit: "ms" }
  ];
}
