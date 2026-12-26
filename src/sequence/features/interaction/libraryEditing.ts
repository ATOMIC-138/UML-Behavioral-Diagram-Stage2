import { readLibrary, splitUsage, type Library, type RecordData } from '../../../shared/libraries/model';
import type { InteractionDefinition } from '../../../shared/interaction/types';
import type { SequenceLayoutModel } from '../../types';
import { interactionEditorDefinition } from './editing';

type Link = { libraryId: string; processId: string };
export function sequenceLibraryLink(model: SequenceLayoutModel): Link | undefined {
  const value = model.meta?.context?.libraryLink as Link | undefined;
  return typeof value?.libraryId === 'string' && typeof value?.processId === 'string' ? value : undefined;
}

// Prepare a validated library update before committing the diagram. The caller
// publishes it only after a successful diagram commit. Never rewrite stale PA sites.
export function updateLibraryFromSequence(library: Library, model: SequenceLayoutModel, messageId: string,
  definition: InteractionDefinition, scope: 'use' | 'definition'): Library {
  const link = sequenceLibraryLink(model);
  const message = model.messages.find(m => m.id === messageId);
  if (!link || link.libraryId !== library.libraryId || !message?.siteId) throw new Error('Open the matching shared library before editing the linked site.');
  const process = library.processes.find(row => row.id === link.processId);
  if (!process || process.expression !== model.meta?.source) throw new Error('Process source changed: regenerate from the current library before editing.');
  const usage = library.usages.find(row => (row.sites as RecordData[]).some(site => site.id === message.siteId));
  const site = (usage?.sites as RecordData[] | undefined)?.find(row => row.id === message.siteId);
  if (!usage || !site || site.processId !== process.id || typeof site.start !== 'number' || typeof site.end !== 'number' ||
      String(process.expression).slice(site.start, site.end) !== site.token) throw new Error('Stale IUT occurrence.');
  if (definition.id !== usage.interactionId) throw new Error('Relinking a PA site requires an explicit library transaction.');
  if (scope === 'definition') {
    // Conditions and site bindings are not definition fields.
    const { id, caller, callee, pre, post, guard, arguments: _args, returnValue, receiverRoleId, ...behavior } = definition;
    return readLibrary({ ...library, interactions: library.interactions.map(row => row.id === id
      ? { ...row, ...behavior, id } : row) });
  }
  const previousCondition = library.conditions.find(row => row.id === usage.conditionId);
  let conditionId = usage.conditionId;
  let next = library;
  if ((previousCondition?.guard ?? undefined) !== definition.guard) {
    // A new condition must not mutate the condition shared by other usage rows.
    if (definition.guard || (previousCondition?.triggers as unknown[] | undefined)?.length) {
      conditionId = crypto.randomUUID();
      next = { ...next, conditions: [...next.conditions, { ...previousCondition, id: String(conditionId), guard: definition.guard ?? null, triggers: previousCondition?.triggers ?? [] }] };
    } else conditionId = null;
  }
  // The SD use dialog does not expose wrappers; keep the original wrapper intact.
  const wrapper = usage.wrapper;
  if (conditionId !== usage.conditionId || JSON.stringify(wrapper) !== JSON.stringify(usage.wrapper)) {
    next = splitUsage(next, usage.id, site.id, {conditionId, wrapper});
  }
  const prior = interactionEditorDefinition(model, message, "use");
  const fields: Record<string, unknown> = {};
  for (const key of ["name", "caller", "callee", "sd", "operationRefId", "signalRefId", "arguments", "returnValue", "receiverRoleId"] as const) {
    if (JSON.stringify(prior[key]) !== JSON.stringify(definition[key])) fields[key] = definition[key] ?? null;
  }
  next = readLibrary({ ...next, usages: next.usages.map(row => ({ ...row,
    sites: (row.sites as RecordData[]).map(item => item.id === site.id
      ? { ...item, bindings: { ...(item.bindings as object ?? {}), ...fields } } : item),
  })) });
  return next;
}
