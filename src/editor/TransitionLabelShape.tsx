/**
 * Group L transition-label rendering and label pointer events, kept out of UmlShapes.tsx so the
 * shared renderer only needs a one-line branch. Type-only imports avoid a runtime import cycle.
 */
import type { MouseEvent, PointerEvent } from 'react';
import type { VisibleEdge } from '../types/graph';
import type { LabelStyle } from '../types/transitionLabel';
import type { Box } from './geometry';
import { lineHeightFor } from './transitionLabelGeometry';
import type { UmlInteraction } from './UmlShapes';

const SURFACE = '#ffffff';
const LINE = '#303840';
const SELECTED = '#2563eb';
const SELECTED_TEXT = '#1d4ed8';

/** Pointer, double-click and right-click on a transition label (both label renderers). */
export function labelEvents(edge: VisibleEdge, box: Box, interaction?: UmlInteraction) {
  if (!interaction) return {};
  const { handlers } = interaction;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  return {
    onPointerDown: (event: PointerEvent) =>
      handlers.onLabelPointerDown ? handlers.onLabelPointerDown(event, edge, center) : handlers.onEdgePointerDown(event, edge),
    onDoubleClick: (event: MouseEvent) => {
      if (!handlers.onLabelDoubleClick) return;
      event.stopPropagation();
      handlers.onLabelDoubleClick(event, edge);
    },
    onContextMenu: (event: MouseEvent) => handlers.onLabelContextMenu?.(event, edge),
  };
}

/** A label drawn with its Group L style: font, weight, alignment and box width. */
export function AugmentedEdgeLabel({
  edge,
  lines,
  box,
  style,
  interaction,
}: {
  edge: VisibleEdge;
  lines: string[];
  box: Box;
  style: Required<LabelStyle>;
  interaction?: UmlInteraction;
}) {
  const selected = interaction?.selectedEdgeId === edge.id;
  const anchor = style.textAlign === 'left' ? 'start' : style.textAlign === 'right' ? 'end' : 'middle';
  const x =
    style.textAlign === 'left' ? box.x + 6 : style.textAlign === 'right' ? box.x + box.width - 6 : box.x + box.width / 2;
  const lineHeight = lineHeightFor(style);
  return (
    <g
      className={selected ? 'edge-label transition-label selected' : 'edge-label transition-label'}
      data-edge-label-id={edge.id}
      fontFamily={style.fontFamily}
      {...labelEvents(edge, box, interaction)}
    >
      <rect
        {...box}
        rx={4}
        fill={SURFACE}
        fillOpacity={0.92}
        stroke={selected ? SELECTED : '#d1d5db'}
        strokeWidth={selected ? 1.5 : 0.8}
      />
      <text
        xmlSpace="preserve"
        textAnchor={anchor}
        fontSize={style.fontSize}
        fontWeight={style.fontWeight === 'bold' ? 700 : 400}
        fill={selected ? SELECTED_TEXT : LINE}
      >
        {lines.map((line, index) => (
          <tspan key={index} x={x} y={box.y + 3 + style.fontSize + index * lineHeight}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}
