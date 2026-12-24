// Owner: A2.
import type { SequenceLayoutModel } from '../../../../sequence/types';
import type { SemanticRules } from '../../validation/transactions';

export type SequenceRules = SemanticRules<SequenceLayoutModel>;


import { diagnostics, type Result } from '../../validation/diagnostics';
import type { HierarchySnapshot } from '../../contracts/types';
import { sequenceSnapshot, sequenceFragmentId, sequenceMessageId } from './model';
import { structure } from '../../validation/structure';
import { hierarchyQuery } from '../../core';

const operators = new Set(['alt','par','loop','opt','break','critical','neg','assert','ignore','consider','strict','seq']);
const multi = new Set(['alt','par','strict','seq']);
const fail = (code: string, message: string, ids: import('../../contracts/types').EntityId[] = []): Result<never> =>
  ({ ok: false, error: diagnostics.error({ code: `sequence:${code}`, source: 'semantic', message, ids }) });

/** Validate a complete proposed native document, without changing it or its PA. */
export function validateSequenceDocument(doc: Readonly<SequenceLayoutModel>): Result<void> {
  const snapshot = sequenceSnapshot(doc);
  if (!snapshot.ok) return snapshot;
  const checked = structure.validate(snapshot.value, { unrelatedMembership: 'forbid-partial-overlap' });
  if (!checked.ok) return checked;
  const lines = new Set(doc.lifelines.map(l => l.id));
  if (lines.size !== doc.lifelines.length || lines.has('')) return fail('INVALID_LIFELINE', 'Lifeline IDs must be unique and nonempty.');
  const positions = new Map(doc.messages.map((m,i) => [m.id,i]));
  const fragmentsById = new Map(doc.fragments.map(f => [f.id,f]));
  const refsById = new Map((doc.references ?? []).map(ref => [ref.id, ref]));
  const validOperandParent = (parent: string | null | undefined, index: unknown) => index === undefined ||
    (typeof parent === 'string' && typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < (fragmentsById.get(parent)?.operands?.length ?? 0));
  for (const msg of doc.messages) {
    if ((msg.sender ? !lines.has(msg.sender) : msg.type !== 'found') || (msg.receiver ? !lines.has(msg.receiver) : msg.type !== 'lost'))
      return fail('INVALID_LIFELINE', 'Message endpoint is unavailable.', [sequenceMessageId(msg.id)]);
  }
  for (const frag of doc.fragments) {
    const ids = [sequenceFragmentId(frag.id)];
    if (!validOperandParent(Object.hasOwn(frag, 'parentId') ? frag.parentId : frag.parentFragmentId, frag.parentOperandIndex)) return fail('INVALID_OPERAND', 'Fragment parent operand is unavailable.', ids);
    if (!operators.has(frag.type)) return fail('INVALID_OPERATOR', 'Unsupported combined fragment operator.', ids);
    if (frag.guard !== undefined && typeof frag.guard !== 'string') return fail('INVALID_GUARD', 'Guard must be text.', ids);
    if ((frag.lifelineIds ?? []).some(id => !lines.has(id))) return fail('INVALID_LIFELINE', 'Fragment uses an unknown lifeline.', ids);
    const operands = frag.operands ?? [];
    // Missing operand lists are valid legacy data. An explicitly populated list must match the operator.
    if (operands.length > 1 && !multi.has(frag.type)) return fail('INVALID_OPERAND', 'This operator does not allow multiple operands.', ids);
    if (operands.length === 1 && multi.has(frag.type)) return fail('INVALID_OPERAND', 'This operator needs multiple operands or a legacy unspecified list.', ids);
    const seen = new Set<string>();
    const scope = new Set(frag.messageIds ?? []);
    const seenMembers = new Set<string>();
    for (const [operandIndex, operand] of operands.entries()) {
      let last = -1;
      if (operand.guard !== undefined && typeof operand.guard !== 'string') return fail('INVALID_GUARD', 'Operand guard must be text.', ids);
      for (const msg of operand.messageIds ?? []) {
        const pos = positions.get(msg);
        if (pos === undefined || seen.has(msg) || (scope.size && !scope.has(msg))) return fail('INVALID_OPERAND', 'Invalid or repeated operand occurrence.', [...ids, sequenceMessageId(msg)]);
        if (pos <= last) return fail('MESSAGE_ORDER', 'Operand membership must preserve occurrence order.', ids);
        seen.add(msg); last = pos;
      }
      // AFO's ordered direct membership is optional for legacy files. When
      // present it must not contradict the compatibility membership or parent.
      if (operand.members !== undefined) {
        if (!Array.isArray(operand.members)) return fail('INVALID_OPERAND', 'Ordered members must be an array.', ids);
        const recursiveMessages: string[] = [];
        for (const member of operand.members) {
          if (!member || typeof member.id !== 'string' || !['message', 'fragment', 'ref'].includes(member.kind))
            return fail('INVALID_OPERAND', 'Invalid ordered operand member.', ids);
          const key = `${member.kind}:${member.id}`;
          if (seenMembers.has(key)) return fail('INVALID_OPERAND', 'Ordered operand member is repeated.', ids);
          seenMembers.add(key);
          if (member.kind === 'message') {
            if (!positions.has(member.id)) return fail('INVALID_OPERAND', 'Ordered message member is unavailable.', ids);
            recursiveMessages.push(member.id);
          } else if (member.kind === 'fragment') {
            const child = fragmentsById.get(member.id);
            if (!child || (Object.hasOwn(child,'parentId') ? child.parentId : child.parentFragmentId) !== frag.id ||
              child.parentOperandIndex !== operandIndex) return fail('INVALID_OPERAND', 'Ordered fragment member has the wrong parent operand.', ids);
            recursiveMessages.push(...(child.messageIds ?? []));
          } else {
            const ref = refsById.get(member.id);
            if (!ref || ref.parentFragmentId !== frag.id || ref.parentOperandIndex !== operandIndex)
              return fail('INVALID_OPERAND', 'Ordered reference member has the wrong parent operand.', ids);
          }
        }
        if (operand.messageIds !== undefined && JSON.stringify(recursiveMessages) !== JSON.stringify(operand.messageIds))
          return fail('INVALID_OPERAND', 'Ordered members contradict recursive message membership.', ids);
      }
    }
  }
  for (const ref of doc.references ?? []) {
    if (!validOperandParent(typeof ref.parentFragmentId === 'string' ? ref.parentFragmentId : null, ref.parentOperandIndex)) return fail('INVALID_OPERAND', 'Reference parent operand is unavailable.');
    if (Array.isArray(ref.lifelineIds) && ref.lifelineIds.some(id => typeof id !== 'string' || !lines.has(id))) return fail('INVALID_LIFELINE', 'Reference uses an unknown lifeline.');
    if (ref.participantBindings && typeof ref.participantBindings === 'object' && Object.values(ref.participantBindings).some(id => typeof id !== 'string' || !lines.has(id))) return fail('INVALID_LIFELINE', 'Reference binding uses an unknown parent lifeline.');
  }
  return { ok: true, value: undefined };
}

export const sequenceRules: SequenceRules = {
  structurePolicy: { unrelatedMembership: 'forbid-partial-overlap' },
  validate(original, base, candidate) {
    if (candidate.diagram !== 'sequence' || candidate.documentKey !== base.documentKey || candidate.revision !== base.revision) return fail('IDENTITY', 'Sequence candidate changed document identity.');
    const checked = structure.validate(candidate, sequenceRules.structurePolicy);
    if (!checked.ok) return checked;
    // Sequence has no native reparent or generic membership transaction UI.
    // Reject operations the native host cannot stage without changing operands.
    const signature = (s: HierarchySnapshot) => JSON.stringify(s.nodes.map(n => [n.id,n.kind,n.parentId,n.directMemberIds]));
    if (signature(base) !== signature(candidate)) return fail('UNSUPPORTED_EDIT', 'Use the native Sequence editor to modify fragment membership and operands together.');
    return validateSequenceDocument(original);
  },
};

/** Commit guard for the existing clone/update/emit host. No partial mutation on rejection. */
export function validateSequenceEdit(original: Readonly<SequenceLayoutModel>, proposed: Readonly<SequenceLayoutModel>): Result<void> {
  const validated = validateSequenceDocument(proposed);
  if (!validated.ok) return validated;
  const kept = new Set(proposed.messages.map(m => m.id));
  const before = original.messages.filter(m => kept.has(m.id)).map(m => m.id);
  const oldIds = new Set(before);
  const after = proposed.messages.filter(m => oldIds.has(m.id)).map(m => m.id);
  if (JSON.stringify(before) !== JSON.stringify(after)) return fail('MESSAGE_ORDER', 'Existing message occurrences cannot be reordered by a hierarchy edit.');
  const beforeSnapshot = sequenceSnapshot(original), afterSnapshot = sequenceSnapshot(proposed);
  if (!afterSnapshot.ok) return afterSnapshot;
  // Use shared index to validate nesting across operand boundaries for native proposals.
  const q = hierarchyQuery.build(afterSnapshot.value);
  if (!q.ok) return q;
  for (const child of afterSnapshot.value.nodes) {
    if (!child.parentId || child.kind === 'ref') continue;
    const parent = q.value.index.nodesById.get(child.parentId)!;
    const frag = proposed.fragments.find(f => sequenceFragmentId(f.id) === parent.id);
    const childMembers = q.value.memberIds(child.id, 'recursive');
    if (!childMembers.ok) return childMembers;
    const owners = (frag?.operands ?? []).filter(op => (op.messageIds ?? []).some(id => childMembers.value.includes(sequenceMessageId(id))));
    const native = proposed.fragments.find(f => sequenceFragmentId(f.id) === child.id);
    if (native?.parentOperandIndex !== undefined && owners.length && owners[0] !== frag?.operands?.[native.parentOperandIndex]) return fail('INVALID_NESTING', 'Child occurrence membership does not match its declared operand.', [parent.id,child.id]);
    if (owners.length > 1) return fail('INVALID_NESTING', 'A child fragment cannot cross operand boundaries.', [parent.id,child.id]);
  }
  // Preserve occurrence membership in retained operands; explicitly deleting a message is permitted.
  if (beforeSnapshot.ok) for (const old of original.fragments) {
    const next = proposed.fragments.find(f => f.id === old.id);
    if (!next) continue;
    const remaining = new Set((next.operands ?? []).flatMap(o => o.messageIds ?? []));
    if ((old.operands ?? []).flatMap(o => o.messageIds ?? []).some(id => kept.has(id) && !remaining.has(id)))
      return fail('INVALID_OPERAND', 'Editing guards must not discard existing operand membership.', [sequenceFragmentId(old.id)]);
  }
  return { ok: true, value: undefined };
}
