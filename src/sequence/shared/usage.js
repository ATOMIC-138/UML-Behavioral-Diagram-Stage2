// Each PA site carries its own identity. Legacy documents gain IDs on first binding.
export function bindSites(messages, sites) {
  if (!sites) return;
  if (sites.length !== messages.length) throw new Error("PA and usage counts differ.");
  const ids = new Set();
  for (const [index, message] of messages.entries()) {
    const site = sites[index];
    if (!site.usageId || ids.has(site.usageId) || site.interaction !== message.interaction)
      throw new Error("Invalid or mismatched PA usage.");
    ids.add(site.usageId);
    Object.assign(message, usageFields(site));
  }
  for (const message of messages) validateReply(messages, message);
}

export function usageFields(site) {
  const fields = {};
  for (const key of ["siteId", "usageId", "replyToUsageId", "returnedValues", "resultBindings"])
    if (site[key] !== undefined) fields[key] = structuredClone(site[key]);
  return fields;
}

function validateReply(messages, reply) {
  if (!reply.replyToUsageId) return;
  const call = messages.find(m => m.usageId === reply.replyToUsageId);
  if (reply.type !== "reply" || !call || !["synchronous","asynchronous","self"].includes(call.type)
      || call.asyncKind === "signal" || call.sender !== reply.receiver || call.receiver !== reply.sender)
    throw new Error("Reply requires a matching call with reversed endpoints.");
}

export function syncUsages(model) {
  const context = model.meta?.context;
  const existing = new Map((context?.messageUsages ?? []).map(site => [site.usageId, site]));
  const sites = model.messages.map(m => {
    m.usageId ??= crypto.randomUUID();
    const site = {...existing.get(m.usageId), interaction:m.interaction, ...usageFields(m)};
    if (!m.replyToUsageId) delete site.replyToUsageId;
    return site;
  });
  bindSites(model.messages, sites);
  if (context) context.messageUsages = sites;
}

export function editReply(model, message, patch) {
  if (patch.replyToMessageId === undefined) return;
  const call = model.messages.find(m => m.id === patch.replyToMessageId);
  if (!call && patch.replyToMessageId) throw new Error("Missing call");
  if (call) message.replyToUsageId = call.usageId ??= crypto.randomUUID();
  else delete message.replyToUsageId;
  message.returnedValues = [...(patch.returnedValues ?? [])];
  message.resultBindings = [...(patch.resultBindings ?? [])];
  syncUsages(model);
}
