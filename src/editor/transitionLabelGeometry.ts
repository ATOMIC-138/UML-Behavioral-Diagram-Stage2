/**
 * Group L transition-label geometry (from shibawei0115/dynamic-sequence-diagrams @ d92c82c,
 * originally inside GroupL's DiagramCanvas.tsx). Moved into its own module for Stage 2 so the
 * label box can be computed in `drawEdges` and reused by rendering, fit-to-view and metrics.
 */
import {
  clampLabelAnchor,
  DEFAULT_LABEL_ANCHOR,
  DEFAULT_LABEL_STYLE,
  formatTransitionLabelLines,
  hasAugmentedLabel,
} from '../model/interactionLabel';
import type { Point, VisibleEdge } from '../types/graph';
import type { LabelAnchor, LabelStyle } from '../types/transitionLabel';
import { textWidth } from './umlGeometry';

export interface AugmentedLabelLayout {
  lines: string[];
  style: Required<LabelStyle>;
  box: { x: number; y: number; width: number; height: number };
}

/** Point at normalized arc length `t` along `points`, shifted perpendicularly by `normalOffset`. */
export function computeLabelWorldPosition(
  points: Point[],
  t = DEFAULT_LABEL_ANCHOR.t,
  normalOffset = DEFAULT_LABEL_ANCHOR.normalOffset,
): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return { x: points[0].x, y: points[0].y + normalOffset };

  const segLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segLengths.push(len);
    totalLength += len;
  }
  if (totalLength === 0) return { x: points[0].x, y: points[0].y + normalOffset };

  const targetDist = Math.max(0, Math.min(1, t)) * totalLength;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const len = segLengths[i];
    if (acc + len >= targetDist || i === segLengths.length - 1) {
      const localRatio = len > 0 ? Math.max(0, Math.min(1, (targetDist - acc) / len)) : 0;
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const safeLen = Math.hypot(dx, dy) || 1;
      return {
        x: a.x + dx * localRatio + (-dy / safeLen) * normalOffset,
        y: a.y + dy * localRatio + (dx / safeLen) * normalOffset,
      };
    }
    acc += len;
  }
  return { x: points[points.length - 1].x, y: points[points.length - 1].y + normalOffset };
}

/** Horizontal padding inside the label box (6px on each side). */
const LABEL_PADDING = 12;

/**
 * Wraps lines to the box's inner width, measured with Stage 2's `textWidth` so CJK text (full
 * em width) wraps as well as Latin text. Breaks at spaces when possible, otherwise between
 * characters; explicit "\n" breaks are kept.
 */
export function wrapLabelLines(lines: string[], boxWidth: number, fontSize: number): string[] {
  const maxWidth = Math.max(fontSize, boxWidth - LABEL_PADDING);
  const result: string[] = [];
  for (const rawLine of lines) {
    for (const para of rawLine.split('\n')) {
      let current = '';
      for (const token of para.split(/(\s+)/).filter((t) => t !== '')) {
        if (textWidth(current + token, fontSize) <= maxWidth) {
          current += token;
          continue;
        }
        if (current.trim()) result.push(current.trimEnd());
        current = '';
        if (/^\s+$/.test(token)) continue;
        // A token wider than the box is split between characters.
        for (const ch of token) {
          if (current && textWidth(current + ch, fontSize) > maxWidth) {
            result.push(current);
            current = '';
          }
          current += ch;
        }
      }
      result.push(current);
    }
  }
  return result;
}

/**
 * Inverse of `computeLabelWorldPosition`: the anchor (arc-length `t`, perpendicular offset) whose
 * position is closest to `p`. Group L's `projectToEdge`, adapted from Bézier curves to polylines.
 */
export function projectToPolyline(points: Point[], p: Point): LabelAnchor {
  if (points.length < 2) return { ...DEFAULT_LABEL_ANCHOR };
  const lengths = points.slice(1).map((b, i) => Math.hypot(b.x - points[i].x, b.y - points[i].y));
  const total = lengths.reduce((a, b) => a + b, 0);
  if (total === 0) return { ...DEFAULT_LABEL_ANCHOR };
  let best = { dist: Infinity, along: 0, offset: 0 };
  let acc = 0;
  for (let i = 0; i < lengths.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = lengths[i];
    if (len > 0) {
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const s = Math.max(0, Math.min(len, (p.x - a.x) * ux + (p.y - a.y) * uy));
      const qx = a.x + ux * s;
      const qy = a.y + uy * s;
      const dist = Math.hypot(p.x - qx, p.y - qy);
      if (dist < best.dist) {
        // Same normal as computeLabelWorldPosition: (-dy, dx) / len.
        best = { dist, along: acc + s, offset: (p.x - qx) * -uy + (p.y - qy) * ux };
      }
    }
    acc += len;
  }
  return clampLabelAnchor({ t: best.along / total, normalOffset: best.offset });
}

export function lineHeightFor(style: Required<LabelStyle>): number {
  return Math.round(style.fontSize * 1.3);
}

/** Layout of a Group L label on a drawn polyline, or null when the label is empty. */
export function computeAugmentedLabelLayout(edge: VisibleEdge, points: Point[]): AugmentedLabelLayout | null {
  const style = { ...DEFAULT_LABEL_STYLE, ...(edge.labelStyle ?? {}) };
  const lines = wrapLabelLines(formatTransitionLabelLines(edge), style.boxWidth, style.fontSize);
  if (lines.length === 0 || lines.every((line) => !line.trim())) return null;
  if (edge.labelStyle?.boxWidth === undefined) {
    // No width chosen yet (e.g. a Stage 2 label that was just dragged): fit the text, up to the default.
    const widest = Math.max(...lines.map((line) => textWidth(line, style.fontSize)));
    style.boxWidth = Math.min(style.boxWidth, Math.max(40, Math.ceil(widest) + LABEL_PADDING + 2));
  }
  const anchor = clampLabelAnchor(edge.labelAnchor ?? DEFAULT_LABEL_ANCHOR);
  const pos = computeLabelWorldPosition(points, anchor.t, anchor.normalOffset);
  const blockHeight = lines.length * lineHeightFor(style);
  return {
    lines,
    style,
    box: { x: pos.x - style.boxWidth / 2, y: pos.y - blockHeight / 2 - 3, width: style.boxWidth, height: blockHeight + 6 },
  };
}

/**
 * Hook for `drawEdges`: the label fields of a drawn edge when it uses the Group L label model,
 * or undefined to let the Stage 2 label renderer handle it.
 */
export function augmentedLabelFields(
  edge: VisibleEdge,
  points: Point[],
): { labelLines?: string[]; labelBox?: AugmentedLabelLayout['box']; labelStyle?: Required<LabelStyle> } | undefined {
  if (!hasAugmentedLabel(edge)) return undefined;
  const layout = computeAugmentedLabelLayout(edge, points);
  return layout ? { labelLines: layout.lines, labelBox: layout.box, labelStyle: layout.style } : {};
}
