export function referenceFields(container, reference, operands, { makeField, makeInput, makeSelect }) {
  const fields = {};
  function field(key, title, value, hint) {
    fields[key] = makeInput(value, hint);
    container.append(makeField(title, fields[key]));
  }
  field("targetDiagramId", "Target diagram ID", reference.targetDiagramId ?? "", "Pay");
  field("participantBindings", "Lifelines (child → parent)", JSON.stringify(reference.participantBindings ?? {}), '{"buyer":"a"}');
  field("arguments", "Arguments (named or positional)", JSON.stringify(reference.arguments ?? []), '{"amount":10}');
  field("returns", "Return destinations", JSON.stringify(reference.returns ?? {}), '{"amount":"total"}');
  const op = operands.find(o => o.contents.some(c => c.kind === "ref" && c.id === reference.id));
  const index = op?.contents.findIndex(c => c.kind === "ref" && c.id === reference.id);
  if (operands.length) {
    const choices = operands.map(o => ({
      value: o.id,
      label: [o.frameId, operands.filter(r => r.frameId === o.frameId).indexOf(o) + 1, o.guard].filter(Boolean).join(" / "),
    }));
    fields.branch = makeSelect([{ value: "", label: "Diagram root" }, ...choices], op?.id ?? "");
    container.append(makeField("Frame / operand / guard", fields.branch));
    field("index", "Position (from 0)", index ?? "", "Append");
    fields.branch.onchange = () => { fields.index.value = ""; };
  }
  return () => {
    const patch = { targetDiagramId: fields.targetDiagramId.value.trim() };
    for (const key of ["participantBindings", "arguments", "returns"]) patch[key] = JSON.parse(fields[key].value);
    if (fields.branch && (fields.branch.value !== (op?.id ?? "") || fields.index.value !== String(index ?? ""))) {
      patch.position = { operand: fields.branch.value, index: fields.index.value ? Number(fields.index.value) : undefined };
    }
    return patch;
  };
}
