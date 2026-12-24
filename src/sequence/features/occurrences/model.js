import { newId, resolve } from "../../contracts/foundation.js";

export const execution = id => ({ kind: "execution", id });
export const spans = model => (model.meta?.afo?.records ?? []).filter(r => r.kind === "executionSpan");

export function occurrences(model) {
  return model.messages.flatMap(({ id }) => ["send", "receive"]
    .map(end => ({ kind: "message", id, end }))
    .filter(target => resolve(model, target)));
}

function interval(model, start, finish) {
  const hits = [start, finish].map(target =>
    target?.kind === "message" && target.end && resolve(model, target));
  if (!hits.every(hit => hit?.lifeline) || hits[0].lifeline.id !== hits[1].lifeline.id)
    throw new Error("Execution requires two existing events on one lifeline");
  const order = hits.map(({ record, end }) =>
    model.messages.indexOf(record) * 2 + Number(end === "receive"));
  if (order[0] >= order[1]) throw new Error("Execution finish must follow start");
  return hits[0].lifeline.id;
}

// A span is a relation, not a second drawable. Its three references participate
// in foundation validation, including edits initiated by other modules.
export function addExecution(model, start, finish, id = newId("execution"), level = 0) {
  const lifeline = interval(model, start, finish);
  if (typeof id !== "string" || !id.trim()) throw new Error("Missing execution identity");
  if (resolve(model, execution(id))) throw new Error("Duplicate execution");
  if (!Number.isInteger(level) || level < 0) throw new Error("Invalid execution level");
  (model.activations ??= []).push({ id, lifeline, level });
  model.meta.afo.records.push({ kind: "executionSpan", id,
    targets: [execution(id), { ...start }, { ...finish }] });
  return id;
}

export function reconnect(model, id, end, event) {
  const span = spans(model).find(r => r.id === id);
  if (!span || !["start", "finish"].includes(end)) throw new Error("Unknown execution boundary");
  const targets = span.targets.slice();
  targets[end === "start" ? 1 : 2] = { ...event };
  interval(model, targets[1], targets[2]);
  span.targets = targets;
}

export function removeExecution(model, id) {
  const span = spans(model).find(r => r.id === id);
  if (!span) throw new Error("Unknown execution");
  model.meta.afo.records = model.meta.afo.records.filter(r => r !== span);
  model.activations = model.activations.filter(a => a.id !== id);
}

export function projectExecutions(model, context) {
  // Only accept explicit execution evidence from the resolved input.
  const seen = new Set();
  for (const input of context?.executions ?? []) {
    const { id, start, finish, level } = input;
    if (!id) throw new Error("Missing source execution identity");
    if (seen.has(id)) throw new Error("Duplicate source execution");
    seen.add(id);
    const span = spans(model).find(r => r.id === id);
    if (!span) addExecution(model, start, finish, id, level);
    else {
      span.targets = [execution(id), { ...start }, { ...finish }];
      const act = resolve(model, execution(id)).record;
      act.lifeline = interval(model, start, finish);
      act.level = level ?? act.level;
    }
  }
  validateExecutions(model);
}

export function validateExecutions(model) {
  for (const { id, targets } of spans(model)) {
    const [owner, start, finish] = targets ?? [];
    const act = resolve(model, execution(id))?.record;
    if (!act || act.startMessageId || act.endMessageId || act.startY != null || act.endY != null ||
        owner?.kind !== "execution" || owner.id !== id || owner.end ||
        targets.length !== 3 || act.lifeline !== interval(model, start, finish) ||
        !Number.isInteger(act.level ?? 0) || (act.level ?? 0) < 0)
      throw new Error("Invalid execution span");
  }
  return model;
}
