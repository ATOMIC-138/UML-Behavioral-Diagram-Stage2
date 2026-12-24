import { formatSignature, parseSignature } from '../../../shared/interaction/signature';
import { readInteractionLibrary } from '../../../shared/interaction/library';
import { newId, project, registerFeature, resolve } from '../../contracts/foundation.js';
import type { SequenceExtensionRecord, SequenceLayoutModel, SequenceRawDiagram } from '../../types';

export const parameterDirections = ['in', 'out', 'inout', 'return'] as const;

export interface FormalParameter {
  id: string;
  name: string;
  direction: typeof parameterDirections[number];
  type: string;
}

type Definition = { name: string; parameters: FormalParameter[] };
type Diagram = SequenceLayoutModel | SequenceRawDiagram;
type Message = { id: string; interaction?: string; label?: string; guard?: string; sender?: string; receiver?: string; type?: string; asyncKind?: "call" | "signal"; operationRefId?: string; signalRefId?: string; arguments?: string[]; payload?: string[] };
export type MessageOverrides = {
  label?: string | null;
  guard?: string | null;
  sender?: string;
  receiver?: string;
  type?: string;
  arguments?: string[];
  asyncKind?: "call" | "signal";
  operationRefId?: string | null;
  signalRefId?: string | null;
  returnValue?: string | null;
};

const FRAME = 'interactionDefinition';
const USE = 'messageProperties';
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined;

function rawEntry(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function validatedDefinition(name: string, input: unknown): Definition {
  const value = text(name);
  if (!value) throw new Error('Enter a name for the interaction.');
  if (!Array.isArray(input)) throw new Error('Formal parameters must be a list.');
  const ids = new Set<string>();
  const names = new Set<string>();
  const parameters = input.map((item: unknown): FormalParameter => {
    const parameter = rawEntry(item);
    const id = text(parameter.id) ?? newId('parameter');
    const name = text(parameter.name);
    const type = text(parameter.type);
    const direction = parameterDirections.find(item => item === parameter.direction);
    if (!name || !type || !direction) throw new Error('Each parameter requires a name, direction and type.');
    if (ids.has(id) || names.has(name)) throw new Error('Formal parameter IDs and names must be unique.');
    ids.add(id);
    names.add(name);
    return { id, name, type, direction };
  });
  return { name: value, parameters };
}

export function storedInteractionDefinition(model: Diagram): Definition | undefined {
  const record = resolve(model, { kind: FRAME, id: model.diagramId })?.record;
  if (typeof record?.name === 'string' && Array.isArray(record?.parameters)) return record as Definition;
}

export function interactionFrameLabel(model: Diagram): string {
  const definition = storedInteractionDefinition(model);
  const name = definition?.name ?? (model.title || model.diagramId || 'SequenceDiagram');
  if (!definition?.parameters.length) return name;
  return `${name}(${definition.parameters.map(p => `${p.direction} ${p.name}: ${p.type}`).join(', ')})`;
}

function upsert(model: Diagram, record: SequenceExtensionRecord) {
  model.meta ??= {};
  model.meta.afo ??= { version: 1, records: [] };
  const records = model.meta.afo.records;
  const index = records.findIndex(item => item.kind === record.kind && item.id === record.id);
  if (index === -1) records.push(record);
  else records[index] = record;
}

/** The caller edits a draft and commits it using editFeature. */
export function setInteractionDefinition(model: Diagram, name: string, parameters: unknown) {
  const definition = validatedDefinition(name, parameters);
  model.title = definition.name;
  upsert(model, { kind: FRAME, id: model.diagramId, ...definition });
  if (model.meta?.context) {
    model.meta.context = { ...model.meta.context, title: definition.name, parameters: definition.parameters };
  }
}

export function messageOverrides(model: Diagram, id: string): MessageOverrides {
  return (resolve(model, { kind: USE, id })?.record?.overrides as MessageOverrides | undefined) ?? {};
}

export function applyMessageOverrides(message: Message, overrides: MessageOverrides) {
  for (const key of ['label', 'guard'] as const) {
    if (overrides[key] === null) delete message[key];
    else if (overrides[key] !== undefined) message[key] = overrides[key];
  }
  for (const key of ['sender', 'receiver', 'type'] as const) {
    if (overrides[key] !== undefined) message[key] = overrides[key];
  }
  if (message.type === 'asynchronous' && (overrides.asyncKind || message.asyncKind)) {
    message.asyncKind = overrides.asyncKind ?? message.asyncKind;
    if (message.asyncKind === 'signal') {
      if (overrides.signalRefId !== undefined) message.signalRefId = overrides.signalRefId ?? undefined;
      if (overrides.arguments !== undefined) message.payload = structuredClone(overrides.arguments);
      delete message.operationRefId;
      delete message.arguments;
    } else {
      if (overrides.operationRefId !== undefined) message.operationRefId = overrides.operationRefId ?? undefined;
      if (overrides.arguments !== undefined) message.arguments = structuredClone(overrides.arguments);
      delete message.signalRefId;
      delete message.payload;
    }
  } else if (overrides.type !== undefined && message.type !== 'asynchronous') {
    delete message.asyncKind;
    delete message.signalRefId;
    delete message.payload;
  }
  if (message.type === 'found') message.sender = '';
  if (message.type === 'lost') message.receiver = '';
  if (message.type === 'self') message.receiver = message.sender;
}

export function setMessageOverrides(model: SequenceLayoutModel, id: string, overrides: MessageOverrides) {
  const target = { kind: 'message', id };
  const message = resolve(model, target)?.record as Message | undefined;
  if (!message) throw new Error('The message no longer exists.');
  upsert(model, { kind: USE, id, targets: [target], overrides });
  applyMessageOverrides(message, overrides);
}

export function removeMessageProperties(model: SequenceLayoutModel, removed: ReadonlySet<string>) {
  const afo = model.meta?.afo;
  if (!afo) return;
  afo.records = afo.records.filter(record => record.kind !== USE || !removed.has(record.id));
  for (const record of afo.records) {
    if ((record.kind === 'operand' || record.kind === 'interactionOrder') && record.contents) {
      record.contents = record.contents.filter(target => target.kind !== 'message' || !removed.has(target.id));
    }
  }
}

function projectDefinition(model: SequenceRawDiagram) {
  const context = model.meta?.context;
  const stored = storedInteractionDefinition(model);
  if (stored) setInteractionDefinition(model, stored.name, stored.parameters);
  else if (context && (context.parameters !== undefined || text(context.title))) {
    setInteractionDefinition(model, text(context.title) ?? text(model.title) ?? model.diagramId, context.parameters ?? []);
  }
  const library = readInteractionLibrary(context);
  const overridesById = useOverrides(model);
  for (const raw of model.messages) {
    const message = raw as Message;
    const definition = message.interaction && Object.hasOwn(library, message.interaction)
      ? library[message.interaction] : undefined;
    if (message.label === undefined && definition?.name !== undefined) message.label = definition.name;
    if (message.guard === undefined && definition?.guard !== undefined) message.guard = definition.guard;
    applyMessageOverrides(message, overridesById.get(message.id) ?? {});
  }
}

export function hasInteractionDefinitionData(model: Diagram) {
  return Boolean(storedInteractionDefinition(model) ||
    model.meta?.afo?.records.some(record => record.kind === USE) ||
    model.meta?.context?.interactions || model.meta?.context?.parameters !== undefined);
}

let installed = false;
export function installInteractionDefinition() {
  const unregister = registerFeature('f1-interaction-definition', { project: projectDefinition });
  installed = true;
  return () => {
    if (unregister()) installed = false;
  };
}

/** Native Pretty adapter entry. Integrators can also register the projection on their shared pipeline. */
export function projectInteractionDiagram(raw: SequenceRawDiagram): SequenceRawDiagram {
  const draft = structuredClone(raw);
  draft.fragments ??= [];
  if (!installed) projectDefinition(draft);
  const projected = project(draft, {});
  // Legacy Pretty input with no semantic extensions should retain its original shape.
  if (!raw.meta?.afo && projected.meta?.afo?.records.length === 0) delete projected.meta.afo;
  return projected;
}

function useOverrides(model: Diagram) {
  return new Map(model.meta?.afo?.records.filter(record => record.kind === USE)
    .map(record => [record.id, record.overrides as MessageOverrides]));
}

export function interactionEntry(model: Diagram, id: string) {
  const interactions = rawEntry(model.meta?.context?.interactions ?? model.meta?.context);
  return Object.hasOwn(interactions, id) ? rawEntry(interactions[id]) : {};
}

/** Keep actual arguments and the result destination separate from formal signature text. */
export function callBindings(model: Diagram, message: Message) {
  const entry = interactionEntry(model, message.interaction ?? '');
  const overrides = messageOverrides(model, message.id);
  return {
    arguments: overrides.arguments ?? (message.asyncKind === "signal" ? message.payload : message.arguments) ?? (Array.isArray(entry.arguments) ? entry.arguments as string[] : undefined),
    returnValue: overrides.returnValue === null ? undefined : overrides.returnValue ?? text(entry.returnValue),
  };
}

/** The layout engine and SVG renderer use the same label and guard. */
export function interactionMessageLabels(model: Diagram) {
  const context = model.meta?.context;
  const library = readInteractionLibrary(context);
  const overridesById = useOverrides(model);
  return (message: Message) => {
    const id = message.interaction ?? '';
    const definition = Object.hasOwn(library, id) ? library[id] : undefined;
    const entry = interactionEntry(model, id);
    const overrides = overridesById.get(message.id);
    const signature = parseSignature(definition?.signature);
    const operation = definition?.operation;
    const args = overrides?.arguments ?? (Array.isArray(entry.arguments) ? entry.arguments as string[] : undefined);
    const result = overrides?.returnValue === null ? undefined : overrides?.returnValue ?? text(entry.returnValue);
    let label = text(message.label) ?? id;
    if (operation && (definition?.signature || args || result || (!text(message.label) && entry.operation))) {
      const call = args || result
        ? formatSignature({ owner: signature?.owner, operation, arguments: args ?? [] })
        : definition?.signature ?? formatSignature({ operation, arguments: [] });
      const rendered = result ? `${result} = ${call}` : call;
      label = text(message.label) && message.label !== call && message.label !== definition?.signature
        ? `${label} · ${rendered}` : rendered;
    }
    return withMessageGuard(label, message.guard);
  };
}

export function withMessageGuard(label: string, condition: unknown) {
  const guard = text(condition);
  if (!guard) return label;
  const bracketed = guard.startsWith('[') && guard.endsWith(']') ? guard : `[${guard}]`;
  return label ? `${bracketed} ${label}` : bracketed;
}
