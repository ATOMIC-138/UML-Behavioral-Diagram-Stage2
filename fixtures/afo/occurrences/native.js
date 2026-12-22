import { prettyToRaw } from "../../../src/sequence/pretty/adapter.js";

export function native() {
  return prettyToRaw({
    diagramId: "f3-demo",
    algebra: "i1 . i2 . i3 . i4 . C",
    model: {
      participants: [{ id: "Client" }, { id: "Server" }],
      interactions: {
        i1: { from: "Client", to: "Server", type: "sync", label: "request" },
        i2: { from: "Server", to: "Server", type: "sync", label: "check" },
        i3: { from: "Server", to: "Server", type: "sync", label: "save" },
        i4: { from: "Server", to: "Client", type: "reply", label: "result" },
      },
    },
  });
}

export function inputs(raw) {
  const event = (message, end) => ({ kind: "message", id: message.id, end });
  const [request, check, save, result] = raw.messages;
  return { executions: [
    { id: "outer", start: event(request, "receive"), finish: event(result, "send") },
    { id: "inner", start: event(check, "send"), finish: event(save, "receive") },
  ] };
}
