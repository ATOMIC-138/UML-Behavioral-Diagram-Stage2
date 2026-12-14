/**
 * Common interaction representation (Task 4 — Groups L & Q). See docs/groupL/interaction-model.md.
 */
export type {
  AdInteractionPart,
  BehaviorSpec,
  DiagramKind,
  InteractionDefinition,
  InteractionLibrary,
  MessageSort,
  SdInteractionPart,
  SmdInteractionPart,
} from './types';
export { formatSignature, parseSignature, type ParsedSignature } from './signature';
export {
  compactDefinition,
  fromConversionMetadata,
  fromSmdTransition,
  MESSAGE_SORT_ALIASES,
  readDefinition,
  toConversionMetadata,
  toSmdTransition,
  writeDefinition,
} from './adapters';
export {
  collectInteractionUsages,
  mergeInteractionLibraries,
  readInteractionLibrary,
  writeInteractionLibrary,
  type InteractionUsage,
  type LibraryConflict,
} from './library';
export { interactionDisplayText } from './display';
export * from './share';
export * from './diagrams';
