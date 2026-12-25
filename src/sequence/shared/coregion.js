import { syncUsages } from "./usage.js";
import { SELF_MESSAGE_LOOP_HEIGHT } from "../renderer/umlPrimitives.js";

export const regions = model => model.meta?.context?.coregions ?? [];

export function covered(model, region) {
  const ids = new Set();
  const messages = region.events.map(event => {
    const msg = model.messages.find(m => m.usageId === event.usageId);
    const key = JSON.stringify([event.usageId,event.end]);
    const endpoint = event.end === "send" ? msg?.sender : event.end === "receive" ? msg?.receiver : null;
    if (!endpoint || endpoint !== region.lifelineId || ids.has(key))
      throw new Error("Coregion needs distinct events on its lifeline.");
    ids.add(key);
    return msg;
  });
  if (messages.length < 2) throw new Error("Select at least two events.");
  return messages;
}

export function setRegion(model, id, lifelineId, selection) {
  const next = structuredClone(model);
  next.meta ??= {};
  next.meta.context ??= {};
  const list = next.meta.context.coregions = regions(next).filter(r => r.id !== id);
  if (!selection) return next;
  syncUsages(next);
  const events = selection.map(({messageId,end}) => ({
    usageId: next.messages.find(m => m.id === messageId)?.usageId, end,
  }));
  const region = {id:id ?? crypto.randomUUID(), lifelineId, events, unordered:true};
  covered(next, region);
  list.push(region);
  return next;
}

export function drawRegions(model, svg, doc, create, viewFor, interactive) {
  for (const region of regions(model)) {
    const messages = covered(model,region);
    const views = messages.map(m => viewFor(m.id));
    if (views.some(v => !v || v.transform !== views[0].transform)) continue;
    const line = model.lifelines.find(l => l.id === region.lifelineId);
    const ys = messages.map((m, i) => m.y + (
      region.events[i].end === "receive" && m.sender === m.receiver ? SELF_MESSAGE_LOOP_HEIGHT : 0
    ));
    const top = Math.min(...ys)-10, bottom = Math.max(...ys)+10;
    const x = line.x;
    const path = create(doc,"path",{
      d: "M" + (x-12) + " " + top + " h24 M" + (x-12) + " " + bottom + " h24",
      stroke:"#254969", "stroke-width":3, fill:"none", "data-coregion":region.id,
      ...(views[0].transform ? {transform:views[0].transform} : {}),
      ...(views[0].opacity !== 1 ? {opacity:views[0].opacity} : {}),
      ...(interactive ? {cursor:"pointer"} : {"pointer-events":"none"}),
    });
    svg.appendChild(path);
  }
}
