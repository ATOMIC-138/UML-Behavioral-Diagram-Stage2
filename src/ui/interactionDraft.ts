/**
 * Form state of the shared interaction editor (src/ui/InteractionEditor.tsx) and its conversion to and
 * from an `InteractionDefinition`. Kept apart from the component so it can be tested without React.
 */
import { parseSignature, splitArguments } from '../shared/interaction/signature';
import type { DiagramKind, InteractionDefinition, MessageSort } from '../shared/interaction/types';

export const MESSAGE_SORT_OPTIONS: Array<{ value: MessageSort | 'signal'; label: string }> = [
  { value: 'synchronous', label: 'Synchronous call' },
  { value: 'asynchronous', label: 'Asynchronous call' },
  { value: 'signal', label: 'Asynchronous signal' },
  { value: 'reply', label: 'Reply' },
  { value: 'self', label: 'Self message' },
  { value: 'create', label: 'Create' },
  { value: 'destroy', label: 'Destroy' },
  { value: 'found', label: 'Found (no caller)' },
  { value: 'lost', label: 'Lost (no callee)' },
];

export interface Draft {
  id: string;
  name: string;
  caller: string;
  callee: string;
  signature: string;
  operation: string;
  operationRefId: string;
  signalRefId: string;
  receiverTypeId: string;
  receiverRoleId: string;
  args: string;
  returnValue: string;
  guard: string;
  pre: string;
  post: string;
  reference: string;
  expression: string;
  specification: string;
  triggers: string;
  smdName: string;
  transitionKind: string;
  messageSort: MessageSort | 'signal';
  adType: string;
  adState: string;
  adKeyword: string;
}

export const list = (text: string, separator = ',') =>
  text
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean);
export const opt = (text: string) => (text.trim() ? text.trim() : undefined);

export function draftFromDefinition(def: InteractionDefinition): Draft {
  const kind = def.extra?.attributes;
  const transitionKind =
    kind && typeof kind === 'object' && typeof (kind as Record<string, unknown>).transitionKind === 'string'
      ? ((kind as Record<string, unknown>).transitionKind as string)
      : '';
  return {
    id: def.id,
    name: def.name ?? '',
    caller: def.caller ?? '',
    callee: def.callee ?? '',
    signature: def.signature ?? '',
    operation: def.operation ?? '',
    operationRefId: def.operationRefId ?? '',
    signalRefId: def.signalRefId ?? '',
    receiverTypeId: def.receiverTypeId ?? '',
    receiverRoleId: def.receiverRoleId ?? '',
    args: (def.arguments ?? []).join(', '),
    returnValue: def.returnValue ?? '',
    guard: def.guard ?? '',
    pre: def.pre ?? '',
    post: def.post ?? '',
    reference: def.behavior?.reference ?? '',
    expression: def.behavior?.expression ?? '',
    specification: def.behavior?.specification ?? '',
    triggers: (def.smd?.triggers ?? []).join(', '),
    smdName: def.smd?.smdName ?? '',
    transitionKind,
    messageSort: def.sd?.asyncKind === 'signal' ? 'signal' : def.sd?.messageSort ?? 'synchronous',
    adType: def.ad?.type ?? '',
    adState: def.ad?.state ?? '',
    adKeyword: def.ad?.keyword ?? '',
  };
}

/** The definition a draft describes, keeping everything of `base` the form does not show. */
export function definitionFromDraft(base: InteractionDefinition, d: Draft, diagram: DiagramKind): InteractionDefinition {
  const signal = d.messageSort === 'signal';
  const sort = d.messageSort === 'signal' ? 'asynchronous' : d.messageSort;
  const caller = diagram === 'sd' && sort === 'found' ? null : opt(d.caller);
  const callee = diagram === 'sd' && sort === 'lost' ? null : diagram === 'sd' && sort === 'self' ? caller : opt(d.callee);
  const attributes = { ...((base.extra?.attributes as Record<string, unknown> | undefined) ?? {}) };
  if (d.transitionKind.trim()) attributes.transitionKind = d.transitionKind.trim();
  else delete attributes.transitionKind;
  const extra = { ...(base.extra ?? {}) };
  if (Object.keys(attributes).length) extra.attributes = attributes;
  else delete extra.attributes;
  const triggers = splitArguments(d.triggers, true).filter(Boolean);
  const args = diagram === 'sd' ? splitArguments(d.args) : list(d.args);
  const def: InteractionDefinition = {
    ...base,
    id: d.id.trim(),
    name: opt(d.name),
    caller: caller === undefined && base.caller === null && diagram !== 'sd' ? null : caller,
    callee: callee === undefined && base.callee === null && diagram !== 'sd' ? null : callee,
    signature: opt(d.signature),
    operation: opt(d.operation),
    operationRefId: diagram === 'sd' && signal ? undefined : opt(d.operationRefId),
    signalRefId: diagram === 'sd' && !signal && sort === 'asynchronous' ? undefined : opt(d.signalRefId),
    receiverTypeId: opt(d.receiverTypeId),
    receiverRoleId: opt(d.receiverRoleId),
    arguments: args.length ? args : undefined,
    returnValue: opt(d.returnValue),
    guard: opt(d.guard),
    pre: d.pre || undefined,
    post: d.post || undefined,
    behavior: { reference: opt(d.reference), expression: opt(d.expression), specification: opt(d.specification) },
    smd: { ...base.smd, triggers: triggers.length ? triggers : undefined, smdName: opt(d.smdName) },
    sd: diagram === 'sd' || base.sd ? { ...base.sd, asyncKind: diagram === 'sd' ? signal ? 'signal' : undefined : base.sd?.asyncKind, messageSort: diagram === 'sd' ? sort : base.sd?.messageSort } : undefined,
    ad: { ...base.ad, type: opt(d.adType), state: opt(d.adState), keyword: opt(d.adKeyword) },
    extra: Object.keys(extra).length ? extra : undefined,
  };
  return clean(def);
}

/** Removes undefined fields and empty parts. */
function clean(def: InteractionDefinition): InteractionDefinition {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(def)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const inner = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined));
      if (Object.keys(inner).length) out[k] = inner;
    } else out[k] = v;
  }
  return out as unknown as InteractionDefinition;
}

/** Problems that block saving (the same rules the Sequence editor's own dialog enforced). */
export function validateDefinition(def: InteractionDefinition, diagram: DiagramKind, idRequired: boolean): string | null {
  if (idRequired && !def.id) return 'Interaction ID is required.（請輸入互動 ID）';
  if (def.id && !/^[^\s]+$/.test(def.id)) return 'Interaction ID cannot contain spaces.（互動 ID 不可包含空白）';
  if (diagram === 'sd') {
    const sort = def.sd?.messageSort ?? 'synchronous';
    if (sort !== 'found' && !def.caller) return 'Select a caller / sender.（請選擇呼叫者）';
    if (sort !== 'lost' && sort !== 'self' && !def.callee) return 'Select a callee / receiver.（請選擇被呼叫者）';
    if (!['self', 'found', 'lost'].includes(sort) && def.caller === def.callee)
      return 'Caller and callee are the same — choose "Self message".（呼叫者與被呼叫者相同，請改選 Self message）';
  }
  if (def.signature && !parseSignature(def.signature)) return 'Unrecognized operation signature, e.g. Order.process(item, qty): bool（操作簽章格式無法辨識）';
  return null;
}
