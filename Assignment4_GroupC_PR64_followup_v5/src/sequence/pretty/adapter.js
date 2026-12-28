import { restoreSequenceConstraints } from "../../shared/libraries/sequenceConstraints";
import { prepareLibraryProjection } from "./libraryProjection.js";
import { covered } from "../shared/coregion.js";
import { bindSites } from "../shared/usage.js";
import { asyncMessage } from "../shared/asyncMessage.js";
import { objectType } from "../shared/objectType.js";
import { projectInteractionDiagram } from "../features/interaction/model";
import { collectUses, hierarchyInstalled } from "../features/hierarchy/index.js";
import { parse } from "./parser.js";
import { loopBoundsLabel } from "../shared/fragmentProperties.js";

const types = new Map(Object.entries({
  sync: "synchronous", async: "asynchronous", signal: "asynchronous",
  synchronous: "synchronous", asynchronous: "asynchronous", self: "self", destroy: "destroy",
  reply: "reply", create: "create", delete: "destroy", found: "found", lost: "lost",
}));

// Convert the Pretty renderer's logical input before K's initial layout runs.
export function prettyToRaw({ diagramId, algebra, model }, { hierarchy = hierarchyInstalled && !!model?.references } = {}) {
  const official = prepareLibraryProjection(model, algebra);
  const officialUses = [];
  const frameSites = new Map();
  for (const site of model.frameSites ?? []) {
    const key = JSON.stringify([site.start, site.end]);
    if (!official || !site.id || frameSites.has(key) || !Number.isInteger(site.start) || !Number.isInteger(site.end) ||
        site.start < 0 || site.end <= site.start || site.end > algebra.length || algebra.slice(site.start, site.end) !== site.token)
      throw new Error("Invalid frame site.");
    frameSites.set(key, site);
  }
  const usageOverrides = [];
  const order = hierarchy || official ? collectUses() : null;
  if (!Array.isArray(model?.participants) || !model.participants.length) {
    throw new Error("Pretty input requires model.participants.");
  }
  const lifelines = model.participants.map(p => ({
    id: p.id, label: p.label, ...(p.role !== undefined ? { role: p.role } : {}),
    ...objectType(p, model.library?.structure ?? model.structure),
  }));
  const participants = new Set(lifelines.map(line => line.id));
  if (participants.size !== lifelines.length || lifelines.some(line => !line.id || typeof line.id !== "string")) {
    throw new Error("Each participant needs a unique string ID.");
  }
  const messages = [], fragments = [], references = [];
  function visit(node, parentId = null, parentOperandIndex = undefined) {
    if (node.kind === "terminal") return [];
    if (node.kind === "sequence") {
      if (node.connector === "strict" || model.strictDots) {
        const operands = [];
        let cursor = node;
        while (cursor.kind === "sequence" && (cursor.connector === "strict" || model.strictDots)) {
          operands.push(cursor.items[0]);
          cursor = cursor.items[1];
        }
        if (cursor.kind !== "terminal") operands.push(cursor);
        if (operands.length > 1) return visit({kind: "fragment", op: "strict", operands}, parentId, parentOperandIndex);
        return visit(operands[0], parentId, parentOperandIndex);
      }
      return node.items.flatMap(item => visit(item, parentId, parentOperandIndex));
    }
    if (node.kind === "message") {
      const linked = official?.resolve(node);
      const m = linked?.message ?? model.interactions?.[node.id];
      if (!m || !types.has(m.type) || (m.label !== undefined && typeof m.label !== "string") ||
          (m.type === "found" ? m.from != null : !participants.has(m.from)) ||
          (m.type === "lost" ? m.to != null : !participants.has(m.to))) {
        throw new Error("Invalid interaction or endpoint: " + node.id);
      }
      const id = linked?.id ?? "occ" + (messages.length + 1);
      messages.push({ ...asyncMessage(m), id, interaction: linked?.interaction ?? node.id,
        sender: m.from ?? "", receiver: m.to ?? "", label: m.label, type: types.get(m.type), side: m.side,
        ...(m.guard !== undefined ? { guard: m.guard } : {}) });
      if (linked) {
        const message = messages.at(-1);
        message.siteId = linked.id;
        message.usageId = linked.id;
        officialUses.push({ siteId: linked.id, usageId: linked.id, interaction: linked.interaction });
        // Bindings belong to occurrences. A shared definition edit must not copy
        // the selected message's endpoints to every other site.
        const bindings = linked.site.bindings ?? {};
        const overrides = {
          guard: m.guard ?? null,
          ...(Object.hasOwn(bindings, 'caller') && { sender: message.sender }),
          ...(Object.hasOwn(bindings, 'callee') && { receiver: message.receiver }),
          ...(bindings.name != null && { label: m.label ?? null }),
          ...(bindings.sd?.messageSort && { type: message.type, asyncKind: message.asyncKind }),
        };
        for (const key of ['arguments', 'returnValue', 'operationRefId', 'signalRefId']) {
          if (bindings[key] != null) overrides[key] = bindings[key];
        }
        usageOverrides.push({ kind: "messageProperties", id, targets: [{kind:"message", id}], overrides });
      }
      order?.child("message", messages.at(-1), parentId, parentOperandIndex, undefined, linked?.id ?? model.messageUsages?.[messages.length - 1]?.siteId);
      return [{ kind: "message", id: messages.at(-1).id }];
    }
    if (node.kind === "ref") {
      const binding = official?.reference(node);
      const ref = model.references?.[node.name];
      if (!ref?.participants?.length || ref.participants.some(id => !participants.has(id))) {
        throw new Error("Invalid reference participants: " + node.name);
      }
      const id = binding?.id ?? "ref" + (references.length + 1);
      references.push({ id, label: ref.label ?? node.name,
        lifelineIds: ref.participants, afterMessageId: messages.at(-1)?.id,
        ...(parentId ? { parentFragmentId: parentId, parentOperandIndex } : {}),
        ...(typeof ref.targetDiagramId === 'string' ? { targetDiagramId: ref.targetDiagramId, height: Number.isFinite(ref.height) ? ref.height : 56 } : {}),
        ...Object.fromEntries(["participantBindings", "arguments", "returns"].flatMap(key => {
          const value = binding?.[key] ?? ref[key];
          return value === undefined ? [] : [[key, structuredClone(value)]];
        })) });
      order?.child("ref", references.at(-1), parentId, parentOperandIndex, binding?.targetProcessId ?? node.name, binding?.id);
      return [{ kind: "ref", id: references.at(-1).id }];
    }
    const frame = { id: "fragment" + (fragments.length + 1), parentId, ...(parentOperandIndex !== undefined ? { parentOperandIndex } : {}), type: node.op,
      interactions: [...(node.filter ?? [])], operands: [], messageIds: [] };
    if (frame.interactions.some(id => !Object.hasOwn(model.interactions ?? {}, id))) {
      throw new Error("Undefined interaction in " + node.op + " list.");
    }
    if (node.headerNote) frame.headerNote = node.headerNote;
    if (node.loopBounds) {
      frame.loopBounds = { ...node.loopBounds };
      frame.headerNote = loopBoundsLabel(frame.loopBounds);
    }
    const anchor = JSON.stringify(node.span);
    const site = frameSites.get(anchor);
    if (site) frameSites.delete(anchor);
    order?.child("frame", frame, parentId, parentOperandIndex, undefined, site?.id);
    fragments.push(frame);
    for (const [i, operand] of node.operands.entries()) {
      const start = messages.length;
      order?.operand(frame.id, i, node.guards?.[i] ?? "");
      const members = visit(operand, frame.id, i);
      const messageIds = messages.slice(start).map(m => m.id);
      frame.operands.push({ guard: node.guards?.[i] ?? "", messageIds, members });
      frame.messageIds.push(...messageIds);
    }
    return [{ kind: "fragment", id: frame.id }];
  }
  visit(parse(algebra, { revisedPA: true, officialProcess: Boolean(official) }));
  official?.finish();
  if (frameSites.size) throw new Error("Unmatched frame site.");
  const sites = official ? officialUses : model.messageUsages;
  bindSites(messages, sites);
  for (const region of model.coregions ?? []) covered({messages},region);
  const activations = (model.activations ?? []).map(a => {
    if (!participants.has(a.participant) || !Number.isInteger(a.start) || !Number.isInteger(a.end) ||
        a.start < 1 || a.end < a.start || a.end > messages.length) throw new Error("Invalid activation interval.");
    return { lifeline: a.participant, startMessageId: messages[a.start-1].id,
      endMessageId: messages[a.end-1].id, level: a.depth ?? 0 };
  });
  const raw = { diagramId: diagramId || model.title || "pretty-diagram", title: model.title,
    meta: { source: algebra, context: { ...(model.coregions ? {coregions:structuredClone(model.coregions)} : {}), ...(sites ? {messageUsages: structuredClone(sites)} : {}), ...(official ? {libraryLink: official.link} : {}), ...(model.library || model.structure ? { structure: model.library?.structure ?? model.structure } : {}), participants: model.participants, interactions: official?.interactions ?? model.interactions, references: model.references, title: model.title, parameters: model.parameters } },
    ...(model.interactionDefinitions ? { interactionDefinitions: model.interactionDefinitions } : {}),
    lifelines, messages, fragments, references, activations,
    notes: [...(model.notes ?? []), ...(model.constraints ?? []).map(c => ({...c, text: "{" + c.text + "}"}))] };
  return order ? order.finish(raw, draft => {
    if (official) draft.meta.afo.records.push(...usageOverrides);
    return projectInteractionDiagram(official ? restoreSequenceConstraints(model.library,draft,true) : draft);
  }) : projectInteractionDiagram(raw);
}
