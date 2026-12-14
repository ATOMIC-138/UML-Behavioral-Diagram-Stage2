// Owner: A1.
import type { SequenceLayoutModel } from '../../../../sequence/types';
import type { NormalizationInput } from '../../core/normalization';
import type { Result } from '../../validation/diagnostics';

export interface SequenceModelAdapter {
  read(document: Readonly<SequenceLayoutModel>, revision: string): Result<NormalizationInput>;
}


import type { HierarchyId, MemberId, HierarchyMember } from '../../contracts/types';
import { normalizer, type SourceHierarchyNode } from '../../core/normalization';
import { hierarchyQuery } from '../../core';

export const sequenceFragmentId = (id: string): HierarchyId => `sequence:hierarchy:fragment:${id}`;
export const sequenceReferenceId = (id: string): HierarchyId => `sequence:hierarchy:ref:${id}`;
export const sequenceMessageId = (id: string): MemberId => `sequence:member:message:${id}`;
const failure = (message: string, nativeIds: string[]): Result<never> => ({ ok: false, error: {
  code: 'sequence:INVALID_ID', source: 'normalization', severity: 'error', message, ids: [], nativeIds,
} });
const validId = (id: unknown): id is string => typeof id === 'string' && id.length > 0;
export const sequenceModelAdapter: SequenceModelAdapter = {
  read(document, revision) {
    if (!document || !validId(document.diagramId) || !Array.isArray(document.messages) || !Array.isArray(document.fragments) || !Array.isArray(document.lifelines) || (document.references !== undefined && !Array.isArray(document.references))) return failure('Invalid sequence document shape.', []);
    const members: HierarchyMember[] = [];
    const nodes: SourceHierarchyNode[] = [];
    const messageIds = new Set<string>();
    const fragmentIds = new Set<string>();
    const referenceIds = new Set<string>();
    for (const message of document.messages) {
      if (!message || !validId(message.id) || messageIds.has(message.id)) return failure('Missing or duplicate message occurrence ID.', [String(message?.id)]);
      messageIds.add(message.id);
      members.push({ id: sequenceMessageId(message.id), nativeId: message.id, kind: 'message', metadata: { message } });
    }
    for (const fragment of document.fragments) {
      if (!fragment || !validId(fragment.id) || fragmentIds.has(fragment.id)) return failure('Missing or duplicate fragment ID.', [String(fragment?.id)]);
      fragmentIds.add(fragment.id);
      const lists = [fragment.messageIds ?? [], ...(Array.isArray(fragment.operands) ? fragment.operands.map(op => op?.messageIds ?? []) : [])];
      if (fragment.operands !== undefined && (!Array.isArray(fragment.operands) || fragment.operands.some(op => !op || typeof op !== 'object'))) return failure('Invalid operand list.', [fragment.id]);
      for (const list of lists) if (!Array.isArray(list) || list.some(id => !validId(id)) || new Set(list).size !== list.length) return failure('Invalid or duplicate message occurrence membership.', [fragment.id]);
      const ids = [...new Set(lists.flat())];
      // Native fragments and operands overlap intentionally. The union is recursive scope.
      const parent = Object.hasOwn(fragment, 'parentId') ? fragment.parentId : fragment.parentFragmentId;
      if (parent !== undefined && parent !== null && !validId(parent)) return failure('Invalid fragment parent.', [fragment.id]);
      nodes.push({ id: sequenceFragmentId(fragment.id), nativeId: fragment.id, kind: fragment.type,
        ...(parent !== undefined ? { parentId: parent === null ? null : sequenceFragmentId(parent) } : {}),
        membership: { kind: 'recursive', ids: ids.map(sequenceMessageId) }, metadata: { fragment } });
    }
    for (const ref of document.references ?? []) {
      if (!ref || !validId(ref.id) || referenceIds.has(ref.id)) return failure('Missing or duplicate reference ID.', [String(ref?.id)]);
      referenceIds.add(ref.id);
      const parent = ref.parentFragmentId ?? null;
      if (parent !== null && !validId(parent)) return failure('Invalid reference parent.', [ref.id]);
      nodes.push({ id: sequenceReferenceId(ref.id), nativeId: ref.id, kind: 'ref', parentId: parent === null ? null : sequenceFragmentId(parent),
        membership: { kind: 'direct', ids: [] }, metadata: { reference: ref } });
    }
    return { ok: true, value: { legacyParentInference: 'strict-membership', source: {
      diagram: 'sequence', documentKey: document.diagramId, revision, nodes, members,
      capabilities: { create: ['rooted'], reparent: false, editMembership: true, ungroup: true,
        deleteNativeMember: false, nativeCollapse: true, nativeNavigation: true },
      metadata: { lifelines: document.lifelines, interactionDefinitions: document.interactionDefinitions, meta: document.meta },
    } } };
  },
};
export function sequenceSnapshot(document: Readonly<SequenceLayoutModel>, revision = 'current') {
  const read = sequenceModelAdapter.read(document, revision);
  return read.ok ? normalizer.normalize(read.value) : read;
}
export function indexSequenceHierarchy(document: Readonly<SequenceLayoutModel>) {
  const result = sequenceSnapshot(document);
  return result.ok ? hierarchyQuery.build(result.value) : result;
}

/** Layout can run before native messages are placed. Only membership IDs are needed for its index. */
export function indexSequenceFragments(fragments: SequenceLayoutModel['fragments']) {
  const ids = [...new Set(fragments.flatMap(f => [...(f.messageIds ?? []), ...(f.operands ?? []).flatMap(o => o.messageIds ?? [])]))];
  return indexSequenceHierarchy({ diagramId: 'layout', lifelines: [], fragments,
    messages: ids.map(id => ({ id, interaction: '', sender: '', receiver: '', y: 0 })) });
}
