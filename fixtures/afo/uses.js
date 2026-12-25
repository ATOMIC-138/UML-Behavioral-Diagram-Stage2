import { project } from "../../src/sequence/contracts/foundation.js";

export const endpoint = (id, end) => ({ kind: "message", id, end });
export function uses() {
  const messages = ["first", "middle", "last"].map(id => ({
    id, interaction: id === "middle" ? "i2" : "i1", sender: "a", receiver: "b", type: "synchronous"
  }));
  return project({
    diagramId: "orders", lifelines: [{ id: "a" }, { id: "b" }], messages,
    fragments: [{ id: "choice", type: "alt", messageIds: ["first"], operands: [
      { messageIds: ["first"] }, { messageIds: [] }
    ] }],
    references: ["left", "right"].map((id, parentOperandIndex) => ({
      id, targetDiagramId: "Pay", label: "Pay", lifelineIds: ["a", "b"],
      parentFragmentId: "choice", parentOperandIndex,
      participantBindings: { buyer: id === "left" ? "a" : "b" },
      arguments: [id], returns: { amount: id }
    }))
  }, {}, [
    { kind: "operand", id: "yes", frameId: "choice", contents: [
      { kind: "message", id: "first" }, { kind: "ref", id: "left" }
    ] },
    { kind: "operand", id: "no", frameId: "choice", contents: [{ kind: "ref", id: "right" }] },
    { kind: "ordering", id: "relation", targets: [endpoint("middle", "send"), endpoint("last", "receive")] }
  ]);
}
