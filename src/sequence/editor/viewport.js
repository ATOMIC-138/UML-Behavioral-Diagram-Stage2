import { cleanView } from './hierarchyState.js';
import { pointerDelta, translateViewport, zoomViewportAt } from '../../editor/graphicalEditingServices.ts';

// Sequence Diagram keeps its persisted { zoom, panX, panY } shape. Adapt only
// at this boundary so shared viewport math can operate on { scale, x, y }.
const toSharedViewport = view => ({ scale: view.zoom, x: view.panX, y: view.panY });
const fromSharedViewport = view => cleanView({ zoom: view.scale, panX: view.x, panY: view.y });

export function zoomAt(view, x, y, factor) {
  const current = cleanView(view);
  return fromSharedViewport(zoomViewportAt(toSharedViewport(current), { x, y }, factor, { min: 0.05, max: 64 }));
}
export function translateByPointer(view, start, current) {
  const delta = pointerDelta(start, current);
  return fromSharedViewport(translateViewport(toSharedViewport(cleanView(view)), delta.x, delta.y));
}
export const viewportTransform = view => `translate(${view.panX} ${view.panY}) scale(${view.zoom})`;
export function boundaryDistance(rect, x, y) {
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top - y, 0, y - rect.bottom);
  if (dx || dy) return Math.hypot(dx, dy);
  return Math.min(x - rect.left, rect.right - x, y - rect.top, rect.bottom - y);
}
