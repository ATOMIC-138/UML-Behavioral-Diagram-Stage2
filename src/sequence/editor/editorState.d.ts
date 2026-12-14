import type { SequenceLayoutModel, SequenceMessage } from '../types';

export function cloneModel(model: SequenceLayoutModel): SequenceLayoutModel;
export function moveLifeline(model: SequenceLayoutModel, lifelineId: string, newX: number): SequenceLayoutModel;
export function moveMessage(model: SequenceLayoutModel, messageId: string, newY: number): SequenceLayoutModel;
export function moveFragment(
  model: SequenceLayoutModel,
  fragmentId: string,
  dx: number,
  dy: number,
): SequenceLayoutModel;
export function resizeFragment(
  model: SequenceLayoutModel,
  fragmentId: string,
  bounds: { x?: number; y?: number; width?: number; height?: number },
): SequenceLayoutModel;
export function moveFragmentDivider(
  model: SequenceLayoutModel,
  fragmentId: string,
  dividerIndex: number,
  newY: number,
): SequenceLayoutModel;

export function deleteMessage(model: SequenceLayoutModel, messageId: string): SequenceLayoutModel;
export function deleteLifeline(model: SequenceLayoutModel, lifelineId: string): SequenceLayoutModel;

export function deleteUserFragment(model: SequenceLayoutModel, fragmentId: string): SequenceLayoutModel;
export function addMessage(model: SequenceLayoutModel, spec: Partial<SequenceMessage>): { model: SequenceLayoutModel; message: SequenceMessage };
export function updateMessage(model: SequenceLayoutModel, messageId: string, patch: Partial<SequenceMessage>): SequenceLayoutModel;
