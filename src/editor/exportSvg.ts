/** "Export SVG": the diagram as a standalone file, drawn by the canvas's own components. */
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { VisibleGraph } from '../types/graph';
import { drawEdges, type Box } from './geometry';
import { ArrowMarkers, drawnBoxes, MachineFrame, UML_THEME, UmlDiagram } from './UmlShapes';

const PADDING = 24;
// Characters XML 1.0 cannot carry at all, even escaped (imported names may hold them).
const NOT_XML = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

/** The box around everything drawnBoxes lists. */
export function diagramBounds(graph: VisibleGraph): Box {
  const boxes = drawnBoxes(graph);
  if (boxes.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  return {
    x: left,
    y: top,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - left,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - top,
  };
}

function drawingPage(graph: VisibleGraph, machine?: { name: string; protocol?: boolean }): Box {
  const content = diagramBounds(graph);
  if (machine) {
    return {
      x: Math.floor(content.x - 48),
      y: Math.floor(content.y - 56),
      width: Math.ceil(content.width + 96),
      height: Math.ceil(content.height + 104),
    };
  }
  return {
    x: Math.floor(content.x - PADDING),
    y: Math.floor(content.y - PADDING),
    width: Math.ceil(content.width + PADDING * 2),
    height: Math.ceil(content.height + PADDING * 2),
  };
}

export function exportSvg(graph: VisibleGraph, viewport?: Box, machine?: { name: string; protocol?: boolean }): string {
  const page = viewport ?? drawingPage(graph, machine);
  const diagram = h(UmlDiagram, { graph, edges: drawEdges(graph) });
  const markup = renderToStaticMarkup(
    h(
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        viewBox: `${page.x} ${page.y} ${page.width} ${page.height}`,
        width: page.width,
        height: page.height,
        role: 'img',
        'aria-label': 'UML State Machine Diagram',
      },
      h('title', null, 'UML State Machine Diagram'),
      h('defs', null, h(ArrowMarkers), viewport && h('clipPath', {
        id: 'smd-output-viewport',
        clipPathUnits: 'userSpaceOnUse',
      }, h('rect', { ...page }))),
      h('rect', { ...page, fill: UML_THEME.surface }),
      viewport
        ? h('g', { clipPath: 'url(#smd-output-viewport)' }, machine && h(MachineFrame, { graph, ...machine }), diagram)
        : h('g', null, machine && h(MachineFrame, { graph, ...machine }), diagram),
    ),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n${markup.replace(NOT_XML, '')}\n`;
}
