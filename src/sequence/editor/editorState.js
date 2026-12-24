import { regions, covered } from "../shared/coregion.js";
import { editReply, syncUsages } from "../shared/usage.js";
import { asyncMessage } from "../shared/asyncMessage.js";
import { objectType, objectFields, syncParticipant } from "../shared/objectType.js";
import { applyMessageOverrides, messageOverrides, removeMessageProperties } from "../features/interaction/model";
import { layoutUses } from "../features/hierarchy/layout.js";
import { newId, validate as validateContract } from "../contracts/foundation.js";
import { patchUse, detach, placeUse } from "../features/hierarchy/index.js";
import { sequenceSnapshot, sequenceFragmentId, sequenceReferenceId } from '../../shared/hierarchy/adapters/sequence/model.ts';
import { mutations } from '../../shared/hierarchy/core/mutations.ts';
import { encloseChildren, hasFragmentTopGuard } from "../layout/nesting.js";
import { extractFragmentLifelines } from "../layout/cost.js";
import { applyOperandGuards, loopBoundsLabel, normalizeLoopBounds, referenceParticipants } from "../shared/fragmentProperties.js";
import { shareSequenceMessageEdit } from "../../shared/interaction/diagrams";

/**
 * Pure, DOM-free state transformations for the interactive sequence diagram editor.
 * Every operation returns a deep-cloned LayoutModel without mutating its input.
 */

const MIN_LIFELINE_X = 40;
const MIN_MESSAGE_Y = 80;
const MIN_FRAGMENT_XY = 10;
const MIN_FRAGMENT_WIDTH = 80;
const MIN_FRAGMENT_HEIGHT = 50;
const GENERATED_PADDING_X = 40;

/**
 * Deep-clones a LayoutModel.
 * @param {object} model
 * @returns {object}
 */
export function cloneModel(model) {
  return JSON.parse(JSON.stringify(model));
}

function clamp(value, min) {
  return value < min ? min : value;
}


/**
 * Moves a lifeline horizontally, re-sorts lifelines by x, and adjusts
 * horizontal bounds of `origin === "generated"` fragments whose messages
 * involve lifelines.
 *
 * @param {object} model
 * @param {string} lifelineId
 * @param {number} newX
 * @returns {object}
 */
export function moveLifeline(model, lifelineId, newX) {
  const next = cloneModel(model);
  const target = next.lifelines.find((l) => l.id === lifelineId);
  if (!target) return next;

  target.x = clamp(Math.round(newX), MIN_LIFELINE_X);
  next.lifelines.sort((a, b) => a.x - b.x);

  const xByLifelineId = new Map(next.lifelines.map((l) => [l.id, l.x]));
  const messageById = new Map(next.messages.map((m) => [m.id, m]));

  for (const frag of next.fragments) {
    if (frag.origin !== "generated") continue;
    const participants = extractFragmentLifelines(frag, messageById);
    if (!participants.has(lifelineId)) continue;

    const xs = [];
    for (const id of participants) {
      const x = xByLifelineId.get(id);
      if (x !== undefined) xs.push(x);
    }
    if (xs.length === 0) continue;

    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    frag.x = clamp(minX - GENERATED_PADDING_X, MIN_FRAGMENT_XY);
    frag.width = Math.max(maxX - minX + GENERATED_PADDING_X * 2, MIN_FRAGMENT_WIDTH);
  }

  // Keep interaction references anchored to their participating lifelines
  if (Array.isArray(next.references)) {
    for (const ref of next.references) {
      if (!Array.isArray(ref.lifelineIds) || !ref.lifelineIds.includes(lifelineId)) continue;
      const xs = ref.lifelineIds.map((id) => xByLifelineId.get(id)).filter((v) => v !== undefined);
      if (xs.length === 0) continue;
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      ref.x = clamp(minX - GENERATED_PADDING_X, MIN_FRAGMENT_XY);
      ref.width = Math.max(maxX - minX + GENERATED_PADDING_X * 2, MIN_FRAGMENT_WIDTH);
    }
  }

  encloseChildren(next.fragments);
  return next;
}

/**
 * Moves a message occurrence vertically without altering sender, receiver,
 * interaction, or id. Also expands generated combined-fragment vertical bounds
 * if needed so enclosed messages stay associated with their fragments.
 *
 * @param {object} model
 * @param {string} messageId
 * @param {number} newY
 * @returns {object}
 */
export function moveMessage(model, messageId, newY) {
  const next = cloneModel(model);
  const msg = next.messages.find((m) => m.id === messageId);
  if (!msg) return next;

  msg.y = clamp(Math.round(newY), MIN_MESSAGE_Y);

  // Keep generated fragments vertically enclosing their associated messages
  const messageById = new Map(next.messages.map((m) => [m.id, m]));
  for (const frag of next.fragments) {
    if (frag.origin !== "generated") continue;
    if (!Array.isArray(frag.messageIds) || !frag.messageIds.includes(messageId)) continue;

    const ys = frag.messageIds.map((id) => messageById.get(id)?.y).filter(Number.isFinite);
    if (ys.length === 0) continue;
    const minMsgY = Math.min(...ys);
    const maxMsgY = Math.max(...ys);
    const topPad = hasFragmentTopGuard(frag) ? 64 : 50;
    const bottomPad = 24;

    const desiredTop = clamp(minMsgY - topPad, MIN_FRAGMENT_XY);
    const desiredBottom = maxMsgY + bottomPad;
    const curBottom = frag.y + frag.height;

    if (desiredTop < frag.y) {
      const newBottom = Math.max(curBottom, desiredBottom);
      frag.y = desiredTop;
      frag.height = Math.max(newBottom - frag.y, MIN_FRAGMENT_HEIGHT);
    } else if (desiredBottom > curBottom) {
      frag.height = Math.max(desiredBottom - frag.y, MIN_FRAGMENT_HEIGHT);
    }

    if (Array.isArray(frag.dividers)) {
      frag.dividers = frag.dividers.map((d) =>
        Math.max(frag.y + 28, Math.min(frag.y + frag.height - 14, d))
      );
    }
  }

  encloseChildren(next.fragments);
  return next;
}

/**
 * Translates a combined fragment by (dx, dy), shifting any operand dividers along with it.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @param {number} dx
 * @param {number} dy
 * @returns {object}
 */
export function moveFragment(model, fragmentId, dx, dy) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  const prevY = frag.y;
  frag.x = clamp(Math.round(frag.x + dx), MIN_FRAGMENT_XY);
  frag.y = clamp(Math.round(frag.y + dy), MIN_FRAGMENT_XY);
  const actualDy = frag.y - prevY;

  if (actualDy !== 0 && Array.isArray(frag.dividers)) {
    frag.dividers = frag.dividers.map((d) => Math.round(d + actualDy));
  }
  return next;
}

/**
 * Resizes/repositions a combined fragment while enforcing minimum dimensions.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @param {{ x?: number, y?: number, width?: number, height?: number }} bounds
 * @returns {object}
 */
export function resizeFragment(model, fragmentId, bounds) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  if (bounds.x !== undefined) frag.x = clamp(Math.round(bounds.x), MIN_FRAGMENT_XY);
  if (bounds.y !== undefined) frag.y = clamp(Math.round(bounds.y), MIN_FRAGMENT_XY);
  if (bounds.width !== undefined) frag.width = Math.max(Math.round(bounds.width), MIN_FRAGMENT_WIDTH);
  if (bounds.height !== undefined) frag.height = Math.max(Math.round(bounds.height), MIN_FRAGMENT_HEIGHT);

  if (Array.isArray(frag.dividers)) {
    frag.dividers = frag.dividers.map((d) =>
      Math.max(frag.y + 28, Math.min(frag.y + frag.height - 14, Math.round(d)))
    );
  }

  return next;
}

/**
 * Creates a new user-drawn `ignore` or `consider` combined fragment.
 * Normalizes reverse-direction drag coordinates and enforces minimum dimensions.
 *
 * @param {object} model
 * @param {{ type: "ignore" | "consider", x1: number, y1: number, x2: number, y2: number }} spec
 * @returns {{ model: object, fragment: object }}
 */
export function createUserFragment(model, { type, x1, y1, x2, y2 }) {
  if (type !== "ignore" && type !== "consider") {
    throw new Error(`Invalid user fragment type "${type}". Must be "ignore" or "consider".`);
  }

  const next = cloneModel(model);
  const existingIds = new Set(next.fragments.map((f) => f.id));
  let counter = 1;
  while (existingIds.has(`frag_user_${type}_${counter}`)) {
    counter += 1;
  }

  const left = clamp(Math.round(Math.min(x1, x2)), MIN_FRAGMENT_XY);
  const top = clamp(Math.round(Math.min(y1, y2)), MIN_FRAGMENT_XY);
  const width = Math.max(Math.round(Math.abs(x2 - x1)), MIN_FRAGMENT_WIDTH);
  const height = Math.max(Math.round(Math.abs(y2 - y1)), MIN_FRAGMENT_HEIGHT);

  const fragment = {
    id: `frag_user_${type}_${counter}`,
    type,
    origin: "user",
    x: left,
    y: top,
    width,
    height,
    messageIds: [],
    interactions: [],
  };

  next.fragments.push(fragment);
  return { model: next, fragment };
}

/**
 * Adds an interaction name to a fragment's `interactions` list (both generated and user).
 * Ignores blank strings and prevents duplicates.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @param {string} interactionName
 * @returns {object}
 */
export function addFragmentInteraction(model, fragmentId, interactionName) {
  const trimmed = typeof interactionName === "string" ? interactionName.trim() : "";
  const next = cloneModel(model);
  if (!trimmed) return next;

  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  if (!Array.isArray(frag.interactions)) {
    frag.interactions = [];
  }
  if (!frag.interactions.includes(trimmed)) {
    frag.interactions.push(trimmed);
  }
  return next;
}

/**
 * Removes an interaction name from a fragment's `interactions` list.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @param {string} interactionName
 * @returns {object}
 */
export function removeFragmentInteraction(model, fragmentId, interactionName) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag || !Array.isArray(frag.interactions)) return next;

  frag.interactions = frag.interactions.filter((item) => item !== interactionName);
  return next;
}

/**
 * Deletes a fragment only if `origin === "user"`.
 *
 * @param {object} model
 * @param {string} fragmentId
 * @returns {object}
 */
export function deleteUserFragment(model, fragmentId) {
  const next = cloneModel(model);
  const removed = next.fragments.find(f => f.id === fragmentId && f.origin === 'user');
  if (!removed) return next;
  const snapshot = sequenceSnapshot(next);
  if (!snapshot.ok) return next;
  const proposal = mutations.propose({ base: snapshot.value, operations: [{ kind: 'ungroup', id: sequenceFragmentId(fragmentId) }] });
  if (!proposal.ok) return next;
  const oldNodes = new Map(snapshot.value.nodes.map(n => [n.id, n]));
  const nodes = new Map(proposal.value.nodes.map(n => [n.id, n]));
  const removedId = sequenceFragmentId(fragmentId);
  next.fragments = next.fragments.filter(f => f !== removed);
  function writeParent(native, id, isReference) {
    if (oldNodes.get(id)?.parentId !== removedId) return;
    const parentId = nodes.get(id).parentId;
    const parent = parentId === null ? null : nodes.get(parentId).nativeId;
    if (isReference) native.parentFragmentId = parent;
    else {
      native.parentId = parent;
      if (Object.hasOwn(native, 'parentFragmentId')) native.parentFragmentId = parent;
    }
    if (removed.parentOperandIndex !== undefined && parent !== null) native.parentOperandIndex = removed.parentOperandIndex;
    else delete native.parentOperandIndex;
  }
  for (const f of next.fragments) writeParent(f, sequenceFragmentId(f.id), false);
  for (const ref of next.references || []) writeParent(ref, sequenceReferenceId(ref.id), true);
  return next;
}

const VALID_COMBINED_OPERATORS = new Set([
  "alt",
  "par",
  "loop",
  "opt",
  "break",
  "critical",
  "neg",
  "assert",
  "ignore",
  "consider",
  "strict",
  "seq",
]);

/**
 * Moves a combined fragment's operand divider line vertically.
 */
export function moveFragmentDivider(model, fragmentId, dividerIndex, newY) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  const operandCount = Array.isArray(frag.operands) ? frag.operands.length : 0;
  if (!Array.isArray(frag.dividers) || frag.dividers.length === 0) {
    if (operandCount > 1) {
      frag.dividers = [];
      for (let i = 1; i < operandCount; i += 1) {
        frag.dividers.push(Math.round(frag.y + 26 + ((frag.height - 28) * i) / operandCount));
      }
    } else {
      return next;
    }
  }
  if (dividerIndex < 0 || dividerIndex >= frag.dividers.length) return next;

  const minY = frag.y + 28;
  const maxY = frag.y + frag.height - 14;
  frag.dividers[dividerIndex] = Math.max(minY, Math.min(maxY, Math.round(newY)));
  return next;
}

/**
 * Creates a user-drawn combined fragment of any supported UML 2.5.1 operator.
 */
export function createCombinedFragment(
  model,
  { type = "opt", x1, y1, x2, y2, label, guard, operands, interactions = [] }
) {
  if (!VALID_COMBINED_OPERATORS.has(type)) {
    throw new Error(`Unsupported combined fragment operator "${type}".`);
  }

  const next = cloneModel(model);
  const existingIds = new Set(next.fragments.map((f) => f.id));
  let counter = 1;
  while (existingIds.has(`frag_user_${type}_${counter}`)) {
    counter += 1;
  }

  const left = clamp(Math.round(Math.min(x1, x2)), MIN_FRAGMENT_XY);
  const top = clamp(Math.round(Math.min(y1, y2)), MIN_FRAGMENT_XY);
  const width = Math.max(Math.round(Math.abs(x2 - x1)), MIN_FRAGMENT_WIDTH);
  const height = Math.max(Math.round(Math.abs(y2 - y1)), MIN_FRAGMENT_HEIGHT);

  let normalizedOperands = Array.isArray(operands) ? operands : undefined;
  let dividers;
  if (!normalizedOperands && (type === "alt" || type === "par")) {
    normalizedOperands =
      type === "alt" ? [{ guard: "cond1" }, { guard: "else" }] : [{ guard: "" }, { guard: "" }];
  }
  if (normalizedOperands && normalizedOperands.length > 1) {
    dividers = [];
    for (let i = 1; i < normalizedOperands.length; i += 1) {
      dividers.push(Math.round(top + 26 + ((height - 28) * i) / normalizedOperands.length));
    }
  }

  const fragment = {
    id: `frag_user_${type}_${counter}`,
    type,
    origin: "user",
    x: left,
    y: top,
    width,
    height,
    messageIds: [],
    interactions: Array.isArray(interactions) ? [...interactions] : [],
    ...(label ? { label } : {}),
    ...(guard ? { guard } : {}),
    ...(normalizedOperands ? { operands: normalizedOperands } : {}),
    ...(dividers ? { dividers } : {}),
  };

  next.fragments.push(fragment);
  return { model: next, fragment };
}

/**
 * Updates editable UML properties of a fragment (label, guard, operands/dividers, type).
 */
export function updateFragment(model, fragmentId, patch = {}) {
  const next = cloneModel(model);
  const frag = next.fragments.find((f) => f.id === fragmentId);
  if (!frag) return next;

  if (patch.type && VALID_COMBINED_OPERATORS.has(patch.type)) {
    if (frag.type === "loop" && patch.type !== "loop") {
      delete frag.loopBounds;
      delete frag.headerNote;
    }
    frag.type = patch.type;
  }
  if (frag.type === "loop" && patch.loopBounds !== undefined) {
    frag.loopBounds = normalizeLoopBounds(patch.loopBounds.min, patch.loopBounds.max);
    const note = loopBoundsLabel(frag.loopBounds);
    if (note) frag.headerNote = note;
    else delete frag.headerNote;
  }
  if (patch.operandGuards !== undefined) {
    applyOperandGuards(frag, patch.operandGuards);
    for (const op of frag.operands ?? []) {
      const record = next.meta?.afo?.records.find(r =>
        r.kind === "operand" && r.frameId === fragmentId && r.id === op.id);
      if (record) record.guard = op.guard;
    }
  }
  if (patch.label !== undefined) {
    const trimmed = String(patch.label).trim();
    if (trimmed) frag.label = trimmed;
    else delete frag.label;
  }
  if (patch.guard !== undefined) {
    const trimmed = String(patch.guard).trim();
    if (trimmed) frag.guard = trimmed;
    else delete frag.guard;
  }
  if (Array.isArray(patch.operands)) {
    frag.operands = patch.operands;
    if (patch.operands.length > 1) {
      const existing = Array.isArray(frag.dividers) ? frag.dividers : [];
      frag.dividers = [];
      for (let i = 1; i < patch.operands.length; i += 1) {
        const y = Number.isFinite(existing[i - 1])
          ? existing[i - 1]
          : Math.round(frag.y + 26 + ((frag.height - 28) * i) / patch.operands.length);
        frag.dividers.push(Math.max(frag.y + 28, Math.min(frag.y + frag.height - 14, y)));
      }
    } else {
      delete frag.dividers;
    }
  }

  return next;
}

/**
 * Adds a new lifeline to the right of existing lifelines.
 */
export function addLifeline(model, { id, label, role = "participant", ...binding }) {
  const next = cloneModel(model);
  const existingIds = new Set(next.lifelines.map((l) => l.id));
  let finalId = (id && String(id).trim()) || "";
  if (!finalId) {
    let idx = next.lifelines.length + 1;
    while (existingIds.has(`L${idx}`)) idx += 1;
    finalId = `L${idx}`;
  }
  if (existingIds.has(finalId)) {
    throw new Error(`Lifeline "${finalId}" already exists.`);
  }

  const maxX = next.lifelines.length > 0 ? Math.max(...next.lifelines.map((l) => l.x)) : -60;
  const lifeline = {
    id: finalId,
    x: maxX + 160,
    ...(label && String(label).trim() ? { label: String(label).trim() } : {}),
    ...(role && role !== "participant" ? { role } : {}),
  };
  Object.assign(lifeline, objectType(binding, next.meta?.context?.structure));
  syncParticipant(next, lifeline);
  next.lifelines.push(lifeline);
  next.lifelines.sort((a, b) => a.x - b.x);
  return { model: next, lifeline };
}

/**
 * Updates lifeline label or UML role.
 */
export function updateLifeline(model, lifelineId, patch = {}) {
  const next = cloneModel(model);
  const ll = next.lifelines.find((l) => l.id === lifelineId);
  if (!ll) return next;

  if (patch.label !== undefined) {
    const trimmed = String(patch.label).trim();
    if (trimmed) ll.label = trimmed;
    else delete ll.label;
  }
  if (patch.role !== undefined) {
    if (patch.role && patch.role !== "participant") ll.role = patch.role;
    else delete ll.role;
  }
  const binding = objectType({ ...ll, ...patch }, next.meta?.context?.structure);
  for (const key of objectFields) delete ll[key];
  Object.assign(ll, binding);
  syncParticipant(next, ll);
  return next;
}

/**
 * Deletes a lifeline and any messages directly referencing it (except found/lost on other lifelines).
 */
export function deleteLifeline(model, lifelineId) {
  const next = cloneModel(model);
  next.lifelines = next.lifelines.filter((l) => l.id !== lifelineId);
  const context = next.meta?.context;
  if (Array.isArray(context?.participants)) context.participants = context.participants.filter(p => p.id !== lifelineId);
  if (regions(next).some(r => r.lifelineId === lifelineId)) throw new Error("Remove the coregion first.");
  const removedMsgIds = new Set();
  next.messages = next.messages.filter((m) => {
    const keep = m.sender !== lifelineId && m.receiver !== lifelineId;
    if (!keep) removedMsgIds.add(m.id);
    return keep;
  });
  for (const r of regions(next)) covered(next,r);
  if (context?.messageUsages) syncUsages(next);
  for (const frag of next.fragments) {
    if (Array.isArray(frag.messageIds)) {
      frag.messageIds = frag.messageIds.filter((id) => !removedMsgIds.has(id));
    }
    for (const op of frag.operands || []) {
      if (Array.isArray(op.messageIds)) op.messageIds = op.messageIds.filter(id => !removedMsgIds.has(id));
      if (Array.isArray(op.members)) op.members = op.members.filter(member => member.kind !== "message" || !removedMsgIds.has(member.id));
    }
    if (Array.isArray(frag.lifelineIds)) {
      frag.lifelineIds = frag.lifelineIds.filter((id) => id !== lifelineId);
    }
  }
  for (const ref of next.references || []) {
    if (Array.isArray(ref.lifelineIds)) ref.lifelineIds = ref.lifelineIds.filter(id => id !== lifelineId);
    if (ref.participantBindings) for (const [key, value] of Object.entries(ref.participantBindings)) if (value === lifelineId) delete ref.participantBindings[key];
  }
  if (Array.isArray(next.activations)) {
    next.activations = next.activations.filter((a) => a.lifeline !== lifelineId && !removedMsgIds.has(a.startMessageId) && !removedMsgIds.has(a.endMessageId));
  }
  removeMessageProperties(next, removedMsgIds);
  return next;
}

/**
 * Adds a new UML message to the sequence diagram.
 */
export function addMessage(
  model,
  { id, interaction, label, sender = "", receiver = "", type = "synchronous", guard, y, ...properties }
) {
  const next = cloneModel(model);
  const msgId = (id && String(id).trim()) || newId("message");

  const maxY = next.messages.length > 0 ? Math.max(...next.messages.map((m) => m.y)) : 80;
  const finalY = Number.isFinite(y) ? clamp(Math.round(y), MIN_MESSAGE_Y) : maxY + 56;
  const finalInteraction =
    (interaction && String(interaction).trim()) ||
    (label && String(label).trim()) ||
    `m${next.messages.length + 1}`;

  const message = {
    ...asyncMessage(properties),
    id: msgId,
    interaction: finalInteraction,
    sender: type === "found" ? "" : sender,
    receiver: type === "lost" ? "" : type === "self" ? sender : receiver,
    y: finalY,
    type,
    ...(label && String(label).trim() ? { label: String(label).trim() } : {}),
    ...(guard && String(guard).trim() ? { guard: String(guard).trim() } : {}),
  };

  next.messages.push(message);
  editReply(next, message, properties);
  if (next.meta?.context?.messageUsages) syncUsages(next);
  const root = next.meta?.afo?.records.find(r => r.kind === "interactionOrder");
  root?.contents.push({ kind: "message", id: msgId });
  return { model: next, message };
}

/**
 * Updates an existing UML message's properties (type, sender, receiver, label, interaction, guard).
 */
export function updateMessage(model, messageId, patch = {}) {
  const next = cloneModel(model);
  const msg = next.messages.find((m) => m.id === messageId);
  if (!msg) return next;

  if (patch.type !== undefined) msg.type = patch.type;
  if (patch.interaction !== undefined && String(patch.interaction).trim()) {
    msg.interaction = String(patch.interaction).trim();
  }
  if (patch.label !== undefined) {
    const trimmed = String(patch.label).trim();
    if (trimmed) msg.label = trimmed;
    else delete msg.label;
  }
  if (patch.guard !== undefined) {
    const trimmed = String(patch.guard).trim();
    if (trimmed) msg.guard = trimmed;
    else delete msg.guard;
  }
  if (patch.sender !== undefined) msg.sender = patch.sender;
  if (patch.receiver !== undefined) msg.receiver = patch.receiver;
  if (msg.type === "found") msg.sender = "";
  if (msg.type === "lost") msg.receiver = "";
  if (msg.type === "self" && msg.sender) msg.receiver = msg.sender;

  for (const r of regions(next)) covered(next,r);
  editReply(next, msg, patch);
  if (next.meta?.context?.messageUsages) syncUsages(next);
  // Messages of the same interaction share the edited fields (Task 4, src/shared/interaction).
  const shared = shareSequenceMessageEdit(model, next, messageId);
  for (const message of shared.messages) applyMessageOverrides(message, messageOverrides(shared, message.id));
  return shared;
}

/**
 * Deletes a message and cleans up references to it inside fragments/activations.
 */
export function deleteMessage(model, messageId) {
  const next = cloneModel(model);
  next.messages = next.messages.filter((m) => m.id !== messageId);
  for (const r of regions(next)) covered(next,r);
  if (next.meta?.context?.messageUsages || next.messages.some(m => m.replyToUsageId)) syncUsages(next);
  for (const frag of next.fragments) {
    if (Array.isArray(frag.messageIds)) {
      frag.messageIds = frag.messageIds.filter((id) => id !== messageId);
    }
    for (const op of frag.operands || []) {
      if (Array.isArray(op.messageIds)) op.messageIds = op.messageIds.filter(id => id !== messageId);
      if (Array.isArray(op.members)) op.members = op.members.filter(member => member.kind !== "message" || member.id !== messageId);
    }
  }
  if (Array.isArray(next.activations)) {
    next.activations = next.activations.filter(
      (a) => a.startMessageId !== messageId && a.endMessageId !== messageId
    );
  }
  removeMessageProperties(next, new Set([messageId]));
  return next;
}

/**
 * Adds a UML Interaction Reference (`ref`) block.
 */
export function addReference(model, { label = "InteractionUse", x1, y1, x2, y2, lifelineIds }) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) next.references = [];
  const left = clamp(Math.round(Math.min(x1, x2)), MIN_FRAGMENT_XY);
  const top = clamp(Math.round(Math.min(y1, y2)), MIN_FRAGMENT_XY);
  const width = Math.max(Math.round(Math.abs(x2 - x1)), 120);
  const height = Math.max(Math.round(Math.abs(y2 - y1)), 52);

  const reference = {
    id: newId("ref"),
    label: String(label).trim() || "InteractionUse",
    x: left,
    y: top,
    width,
    height,
    ...(Array.isArray(lifelineIds) && lifelineIds.length > 0 ? { lifelineIds: [...lifelineIds] } : {}),
  };

  next.references.push(reference);
  placeUse(reference.id)(next);
  return { model: next, reference };
}

export function moveReference(model, refId, dx, dy) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) return next;
  const ref = next.references.find((r) => r.id === refId);
  if (!ref) return next;
  ref.x = clamp(Math.round(ref.x + dx), MIN_FRAGMENT_XY);
  ref.y = clamp(Math.round(ref.y + dy), MIN_FRAGMENT_XY);
  return next;
}

export function resizeReference(model, refId, bounds) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) return next;
  const ref = next.references.find((r) => r.id === refId);
  if (!ref) return next;
  if (bounds.width !== undefined) ref.width = Math.max(Math.round(bounds.width), 100);
  if (bounds.height !== undefined) ref.height = Math.max(Math.round(bounds.height), 44);
  return next;
}

export function updateReference(model, refId, patch = {}) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) return next;
  const ref = next.references.find((r) => r.id === refId);
  if (!ref) return next;
  const contract = next.meta?.afo?.records.some(r => r.kind === "operand" || r.kind === "interactionOrder");
  if (contract) patchUse(next, ref, patch);
  if (patch.position) {
    placeUse(refId, patch.position.operand, patch.position.index)(next);
    for (const frame of next.fragments) for (const operand of frame.operands ?? []) {
      const record = next.meta?.afo?.records.find(r => r.kind === "operand" && r.id === operand.id);
      if (record) operand.members = record.contents.filter(c => ["message", "ref", "frame"].includes(c.kind)).map(c => ({kind:c.kind === "frame" ? "fragment" : c.kind,id:c.id}));
    }
    if (next.layoutMeta) layoutUses(next);
  }
  if (patch.label !== undefined && String(patch.label).trim()) {
    ref.label = String(patch.label).trim();
  }
  if (contract) return validateContract(next);
  const hasTargetPatch = Object.hasOwn(patch, "targetDiagramId");
  const hasBindingPatch = Object.hasOwn(patch, "participantBindings");
  if (hasTargetPatch) {
    const id = patch.targetDiagramId;
    if (id == null || id === "") {
      delete ref.targetDiagramId;
      delete ref.participantBindings;
    } else {
      const definitions = next.interactionDefinitions || {};
      if (id !== ref.targetDiagramId && (!Object.hasOwn(definitions, id) || definitions[id]?.diagramId !== id)) {
        throw new Error("Select an existing interaction definition.");
      }
      if (id !== ref.targetDiagramId) delete ref.participantBindings;
      ref.targetDiagramId = id;
    }
  }
  if (hasBindingPatch && ref.targetDiagramId) {
    const definition = ref.targetDiagramId === next.diagramId ? next : next.interactionDefinitions?.[ref.targetDiagramId];
    if (!definition) throw new Error("Cannot edit bindings for an unavailable definition.");
    const children = new Set(referenceParticipants(definition).map(line => line.id));
    const parents = new Set(next.lifelines.map(line => line.id));
    const mapping = Object.entries(patch.participantBindings || {});
    if (mapping.some(([child, parent]) => !children.has(child) || !parents.has(parent))) {
      throw new Error("Reference bindings must map known child participants to known parent lifelines.");
    }
    ref.participantBindings = Object.fromEntries(mapping);
  }
  return next;
}

export function deleteReference(model, refId) {
  const next = cloneModel(model);
  if (!Array.isArray(next.references)) return next;
  detach(next, refId);
  next.references = next.references.filter((r) => r.id !== refId);
  for (const fragment of next.fragments) {
    for (const operand of fragment.operands || []) {
      if (Array.isArray(operand.members)) operand.members = operand.members.filter(member => member.kind !== "ref" || member.id !== refId);
    }
  }
  return validateContract(next);
}

export function moveNote(model, noteId, dx, dy) {
  const next = cloneModel(model);
  if (!Array.isArray(next.notes)) return next;
  const note = next.notes.find((n) => n.id === noteId);
  if (!note) return next;
  note.x = clamp(Math.round(note.x + dx), MIN_FRAGMENT_XY);
  note.y = clamp(Math.round(note.y + dy), MIN_FRAGMENT_XY);
  return next;
}
