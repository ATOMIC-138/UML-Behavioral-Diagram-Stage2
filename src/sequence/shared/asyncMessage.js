export function asyncMessage(m) {
  if (m.type === "signal" || m.asyncKind === "signal") {
    return { asyncKind: "signal", signalRefId: m.signalRefId, payload: structuredClone(m.payload ?? m.arguments ?? []) };
  }
  if (m.type === "async" || m.asyncKind === "call") {
    return { asyncKind: "call", operationRefId: m.operationRefId, arguments: structuredClone(m.arguments ?? []) };
  }
  return {};
}
