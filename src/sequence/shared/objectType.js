// A lifeline ID identifies the diagram element, not the represented instance.
export const objectFields = ["instanceId", "instanceName", "typeId", "typeName"];

export function objectType(input, structure) {
  if (!objectFields.some(key => input[key]?.trim())) return {};
  const instanceId = input.instanceId?.trim();
  const typeId = input.typeId?.trim();
  if (!instanceId || !typeId) throw new Error("Provide both instance ID and type ID.");
  const resolve = (id, fallback) => {
    const record = structure?.find(row => row.id === id);
    if (structure?.length && !record) throw new Error("Unknown structure ID: " + id);
    const name = (record?.name ?? fallback)?.trim();
    if (!name) throw new Error("Missing structure name for " + id);
    return name;
  };
  const instanceName = resolve(instanceId, input.instanceName);
  const typeName = resolve(typeId, input.typeName);
  const owner = structure?.find(row => row.id === instanceId);
  if (owner?.typeId && owner.typeId !== typeId) throw new Error("Instance type mismatch.");
  return { instanceId, instanceName, typeId, typeName, label: instanceName + " : " + typeName };
}

export function syncParticipant(model, line) {
  const context = model.meta?.context;
  if (!Array.isArray(context?.participants)) return;
  const index = context.participants.findIndex(p => p.id === line.id);
  const participant = { ...context.participants[index], id: line.id };
  for (const key of [...objectFields, "role", "label"]) {
    if (line[key] === undefined) delete participant[key];
    else participant[key] = line[key];
  }
  if (index < 0) context.participants.push(participant);
  else context.participants[index] = participant;
}
