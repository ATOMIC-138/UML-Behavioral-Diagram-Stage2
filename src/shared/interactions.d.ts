import type { DiagramKind } from './diagramContract';
export interface InteractionFields {
  name: string; caller: string; callee: string; operation: string;
  arguments: string; returnValues: string; guard: string; behaviorRef: string;
}
export interface InteractionDefinition extends InteractionFields { id: string }
export interface InteractionCatalog {
  list(): InteractionDefinition[];
  get(id: string | undefined): InteractionDefinition | undefined;
  getError(): string;
  create(value: InteractionFields): string;
  update(id: string, value: InteractionFields, expected?: InteractionDefinition): void;
  exportJson(): string;
  importJson(json: string): void;
}
export const INTERACTION_STORAGE_KEY: string;
export const INTERACTION_FIELDS: Array<[keyof InteractionFields, string]>;
export function normalizeDefinition(value: unknown): InteractionFields;
export function interactionDraft(kind: DiagramKind, element: { label?: string; sourceText?: string; triggers?: string[]; interaction?: string; sender?: string; receiver?: string; guard?: string }): InteractionFields;
export function createInteractionCatalog(storage?: Pick<Storage, 'getItem' | 'setItem'>): InteractionCatalog;
export function getInteractionCatalog(): InteractionCatalog;
