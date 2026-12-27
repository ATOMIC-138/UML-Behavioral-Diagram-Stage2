import type { SequenceEditorHandle, SequenceLayoutModel } from '../types';

export interface MountSequenceEditorOptions {
  onFocusChange?: (path: import('../../shared/namedViews/types').Occurrence) => void;
  onFramesChange?: (paths: import('../../shared/namedViews/types').Occurrence[]) => void;
  onOpenFrame?: (handle: import("./windowView.js").FrameHandle, model: SequenceLayoutModel) => void;
  publishAlternative?: (model: SequenceLayoutModel, source: string, edits: {start: number; end: number; value: string}[], starts: number[]) => boolean;
  onEditInteraction?: () => void;
  onViewChange?: () => void;
  onChange?: (model: SequenceLayoutModel) => void;
  isActive?: () => boolean;
  onScaleChange?: (scale: number) => void;
  /** Edit messages in the host's shared interaction editor (Task 4) instead of the built-in dialog. */
  editMessage?: (request: SequenceMessageEditRequest) => void;
}

export interface SequenceMessageEditRequest {
  messageId: string;
  creating?: boolean;
  /** A copy of the current model. */
  model: SequenceLayoutModel;
  /** Replace the editor's model (reported through onChange like any other edit); ignored if another model was loaded since. */
  commit(nextModel: SequenceLayoutModel): boolean;
  /** Delete the message. */
  remove?(): void;
}

export declare function mountEditor(
  containerEl: HTMLElement,
  initialModel: SequenceLayoutModel,
  options?: MountSequenceEditorOptions,
): SequenceEditorHandle;

export declare function sequenceBehavior(model: SequenceLayoutModel): string;
