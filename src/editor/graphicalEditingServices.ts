/** Shared mechanics for graphical editors; model rules and renderers stay local. */
export interface EditingViewport {
  x: number;
  y: number;
  scale: number;
}

export interface EditingPoint {
  x: number;
  y: number;
}

export function pointerDelta(start: EditingPoint, current: EditingPoint): EditingPoint {
  return { x: current.x - start.x, y: current.y - start.y };
}

export type EditChangeKind = 'layout' | 'behavior' | 'mixed' | 'unchanged';

export interface EditorSelectionIdentity {
  kind: string;
  id: string;
}

export type DiagramSelectionLike = { kind?: string; type?: string; id: string } | null;

/** Normalize renderer selection tags without discarding their diagram-specific fields. */
export function selectionIdentity(selection: DiagramSelectionLike): EditorSelectionIdentity | null {
  if (!selection) return null;
  const kind = selection.kind ?? selection.type;
  return kind ? { kind, id: selection.id } : null;
}

export function sameEditorSelection(left: DiagramSelectionLike, right: DiagramSelectionLike): boolean {
  const a = selectionIdentity(left);
  const b = selectionIdentity(right);
  return a?.kind === b?.kind && a?.id === b?.id;
}

export function isEditorSelection(selection: DiagramSelectionLike, kind: string, id: string): boolean {
  const identity = selectionIdentity(selection);
  return identity?.kind === kind && identity.id === id;
}

/** Keep the world point below a screen-space anchor fixed while zooming. */
export function zoomViewportAt<V extends EditingViewport>(
  view: V,
  anchor: EditingPoint,
  factor: number,
  bounds: { min: number; max: number },
): V {
  const currentScale = Number.isFinite(view.scale) && view.scale > 0 ? view.scale : 1;
  const scale = Math.min(bounds.max, Math.max(bounds.min, currentScale * factor));
  const worldX = (anchor.x - view.x) / currentScale;
  const worldY = (anchor.y - view.y) / currentScale;
  return { ...view, scale, x: anchor.x - worldX * scale, y: anchor.y - worldY * scale };
}

export function clampEditorScale(value: number, min = 0.25, max = 2.5): number {
  return Math.round(Math.min(max, Math.max(min, Number(value) || 1)) * 100) / 100;
}

export function translateViewport<V extends EditingViewport>(view: V, dx: number, dy: number): V {
  return { ...view, x: view.x + dx, y: view.y + dy };
}

/**
 * Classify an edit using diagram-specific projections. Callers define what is
 * semantic and what is graphical, so shared infrastructure never guesses UML
 * meaning from diagram-specific fields.
 */
export function classifyEdit<T>(
  before: T,
  after: T,
  semanticProjection: (value: T) => unknown,
  layoutProjection: (value: T) => unknown,
): EditChangeKind {
  const semanticChanged = JSON.stringify(semanticProjection(before)) !== JSON.stringify(semanticProjection(after));
  const layoutChanged = JSON.stringify(layoutProjection(before)) !== JSON.stringify(layoutProjection(after));
  if (semanticChanged && layoutChanged) return 'mixed';
  if (semanticChanged) return 'behavior';
  if (layoutChanged) return 'layout';
  return 'unchanged';
}

export interface EditorKeyboardOptions {
  isActive: () => boolean;
  handler: (event: KeyboardEvent) => void;
  target?: Window | Document;
  ignoreEditable?: boolean;
}

/** Protect native form controls and inherited editable regions. */
export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
  if (target.closest('input, textarea, select')) return true;
  const editable = target.closest('[contenteditable]');
  const value = editable?.getAttribute('contenteditable')?.toLowerCase();
  return value === '' || value === 'true' || value === 'plaintext-only';
}

/** Register an editor-scoped keyboard handler with consistent focus isolation. */
export function registerEditorKeyboard({
  isActive,
  handler,
  target = window,
  ignoreEditable = true,
}: EditorKeyboardOptions): () => void {
  const listener = (event: KeyboardEvent) => {
    if (!isActive()) return;
    if (event.defaultPrevented || event.isComposing) return;
    if (ignoreEditable && isEditableKeyboardTarget(event.target)) return;
    handler(event);
  };
  target.addEventListener('keydown', listener as EventListener);
  return () => target.removeEventListener('keydown', listener as EventListener);
}
