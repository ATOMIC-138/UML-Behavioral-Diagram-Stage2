import type { DiagramKind } from './diagramContract';
import type { InteractionCatalog } from './interactions.js';
export interface InteractionEditorOptions {
  kind: DiagramKind;
  element: { sharedInteractionId?: string; label?: string; sourceText?: string; triggers?: string[]; interaction?: string; sender?: string; receiver?: string; guard?: string };
  onLink: (id: string | undefined) => void;
  onApplyName?: (name: string) => void;
  catalog?: InteractionCatalog;
}
export function mountInteractionEditor(host: HTMLElement, options: InteractionEditorOptions): () => void;
