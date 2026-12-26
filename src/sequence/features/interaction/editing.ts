import { applySequenceDefinition, sequenceLibrary, sequenceMessageAdapter, sequenceMessageDefinition } from '../../../shared/interaction/diagrams';
import { ownedValues } from '../../../shared/interaction/share';
import type { InteractionDefinition } from '../../../shared/interaction/types';
import { computeInitialLayout } from '../../layout/layoutEngine.js';
import type { SequenceLayoutModel, SequenceMessage } from '../../types';
import {
  applyMessageOverrides, callBindings, interactionEntry, messageOverrides, projectInteractionDiagram,
  setInteractionDefinition, setMessageOverrides, storedInteractionDefinition, type MessageOverrides,
} from './model';

export function interactionEditorDefinition(model: SequenceLayoutModel, message: SequenceMessage, scope: 'use' | 'definition') {
  if (scope === 'use') return { ...sequenceMessageDefinition(model, message), ...callBindings(model, message) };
  const library = sequenceLibrary(model);
  const entry = interactionEntry(model, message.interaction);
  const definition = Object.hasOwn(library, message.interaction)
    ? library[message.interaction] : sequenceMessageDefinition(model, message);
  return {
    ...definition,
    ...(message.siteId && model.meta?.context?.libraryLink ? {
      caller: message.sender, callee: message.receiver,
    } : {}),
    arguments: Array.isArray(entry.arguments) ? entry.arguments as string[] : undefined,
    returnValue: typeof entry.returnValue === 'string' ? entry.returnValue : undefined,
  };
}

export function saveInteractionDefinition(model: SequenceLayoutModel, messageId: string, definition: InteractionDefinition) {
  const selected = model.messages.find(message => message.id === messageId);
  if (!selected) throw new Error('The message no longer exists.');
  let relinked = model;
  if (selected.interaction !== definition.id) {
    relinked = { ...model, messages: model.messages.map(message =>
      message.id === messageId ? { ...message, interaction: definition.id } : message) };
  }
  const { librarySiteId, ...extra } = definition.extra ?? {};
  const next = structuredClone(applySequenceDefinition(relinked, { ...definition, extra }, true));
  if (typeof librarySiteId === 'string') next.messages.find(message => message.id === messageId)!.siteId = librarySiteId;
  for (const message of next.messages) {
    if (message.interaction === definition.id) applyMessageOverrides(message, messageOverrides(next, message.id));
  }
  // Legacy documents acquire an editable definition on their first F1 definition edit.
  if (!storedInteractionDefinition(next)) setInteractionDefinition(next, next.title || next.diagramId, []);
  return next;
}

export function saveMessageUse(model: SequenceLayoutModel, messageId: string, definition: InteractionDefinition) {
  const next = structuredClone(model);
  const message = next.messages.find(message => message.id === messageId);
  if (!message) throw new Error('The message no longer exists.');
  if (typeof definition.extra?.librarySiteId === 'string') message.siteId = definition.extra.librarySiteId;
  const previous = interactionEditorDefinition(model, message, 'use');
  const edited = sequenceMessageAdapter.write(message, ownedValues(sequenceMessageAdapter, definition));
  const overrides: MessageOverrides = { ...messageOverrides(next, messageId) };
  if (previous.name !== definition.name) overrides.label = definition.name ?? null;
  if (previous.guard !== definition.guard) overrides.guard = definition.guard ?? null;
  if (message.sender !== edited.sender) overrides.sender = edited.sender ?? '';
  if (message.receiver !== edited.receiver) overrides.receiver = edited.receiver ?? '';
  if (message.type !== edited.type) overrides.type = edited.type;
  if (JSON.stringify(previous.arguments ?? []) !== JSON.stringify(definition.arguments ?? [])) {
    overrides.arguments = definition.arguments ?? [];
  }
  if (edited.type === 'asynchronous') {
    overrides.asyncKind = definition.sd?.asyncKind === 'signal' ? 'signal' : 'call';
    if (overrides.asyncKind === 'signal') {
      delete overrides.operationRefId;
      overrides.signalRefId = definition.signalRefId ?? null;
    } else {
      delete overrides.signalRefId;
      overrides.operationRefId = definition.operationRefId ?? null;
    }
    overrides.arguments = definition.arguments ?? [];
  } else if (message.type === 'asynchronous') {
    delete overrides.asyncKind;
    delete overrides.signalRefId;
    delete overrides.operationRefId;
  }
  if (previous.returnValue !== definition.returnValue) overrides.returnValue = definition.returnValue ?? null;
  if (Object.keys(overrides).length) setMessageOverrides(next, messageId, overrides);
  return next;
}

/** Recompute geometry from the saved SD semantics and retain its diagram and occurrence IDs. */
export function regenerateInteractionLayout(model: SequenceLayoutModel): SequenceLayoutModel {
  const raw = projectInteractionDiagram({
    diagramId: model.diagramId,
    title: model.title,
    meta: model.meta,
    interactionDefinitions: model.interactionDefinitions,
    lifelines: model.lifelines.map(({ x: _x, ...lifeline }) => lifeline),
    messages: model.messages.map(({ y: _y, ...message }) => message),
    fragments: model.fragments.map(({ dividers: _dividers, operands, ...fragment }) => ({
      ...fragment,
      operands: operands?.map(({ dividerY: _dividerY, ...operand }) => operand),
    })),
    references: model.references,
    activations: model.activations,
    notes: model.notes,
  });
  return { ...computeInitialLayout(raw), showFrame: model.showFrame, navigation: structuredClone(model.navigation) };
}
