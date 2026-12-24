import { prettyToRaw } from "../../src/sequence/pretty/adapter.js";
import { project } from "../../src/sequence/contracts/foundation.js";
import { updateReference } from "../../src/sequence/editor/editorState.js";
import { native, inputs } from "./occurrences/native.js";

export function case3() {
  return {
    diagramId: "two-payments",
    algebra: "ref Pay alt ref Pay",
    model: {
      participants: [{ id: "Client" }, { id: "Server" }, { id: "Backup" }],
      interactions: {},
      references: { Pay: { participants: ["Client", "Server"], targetDiagramId: "Pay", height: 170 } },
      interactionDefinitions: { Pay: {
        diagramId: "Pay", lifelines: [{ id: "buyer" }, { id: "bank" }],
        messages: [{ id: "request", interaction: "pay", sender: "buyer", receiver: "bank", type: "synchronous" }]
      } }
    }
  };
}

// Project after registration, resolving each binding against its own use ID.
export function combined() {
  const input = case3();
  input.diagramId = "group-f-checkout";
  input.algebra = "(i1 . i2 . i3 . i4 . C) >> ((ref Pay) alt (ref Pay))";
  const interactions = native().meta.context.interactions;
  Object.assign(interactions.i1, {
    signature: "Ledger.charge(total: Money): Receipt", operation: "charge",
    operationRefId: "Ledger.charge", arguments: ["amount"], returnValue: "receipt", guard: "valid"
  });
  Object.assign(input.model, {
    title: "Checkout", interactions,
    parameters: [{ id: "total", name: "amount", direction: "in", type: "Money" },
      { id: "receipt", name: "receipt", direction: "return", type: "Receipt" }]
  });
  let raw = prettyToRaw(input);
  for (const [i, ref] of raw.references.entries()) {
    raw = updateReference(raw, ref.id, {
      participantBindings: { buyer: i ? "Server" : "Client" },
      arguments: { amount: i ? "balance" : "deposit" }, returns: { receipt: i ? "second" : "first" }
    });
  }
  const context = inputs(raw);
  const [, check, , result] = raw.messages;
  context.executions.push({ id: "overlap",
    start: { kind: "message", id: check.id, end: "receive" },
    finish: { kind: "message", id: result.id, end: "send" } });
  return project(raw, context);
}
