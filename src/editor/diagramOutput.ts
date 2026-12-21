import type { VisibleGraph } from '../types/graph';
import { exportSvg } from './exportSvg';
import type { Box, Viewport } from './geometry';

export const SVG_NS = 'http://www.w3.org/2000/svg';
export type OutputScope = 'entire' | 'current';
export type OutputAction = 'print' | 'pdf';

export interface OutputDrawing {
  svg: SVGSVGElement;
  bounds: Box;
  nonAsciiLabels: { text: SVGTextElement; bounds: Box; typography: [string, string][] }[];
}

const inheritedTextStyles = ['font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'fill'];

export function viewportBounds(view: Viewport, width: number, height: number): Box {
  if (width <= 0 || height <= 0) throw new Error('目前的畫布無法輸出。');
  return { x: -view.x / view.scale, y: -view.y / view.scale, width: width / view.scale, height: height / view.scale };
}

export function fitOutputPage(bounds: Box) {
  const landscape = bounds.width > bounds.height;
  const pageWidth = landscape ? 297 : 210;
  const pageHeight = landscape ? 210 : 297;
  const margin = 10;
  const scale = Math.min((pageWidth - 2 * margin) / bounds.width, (pageHeight - 2 * margin) / bounds.height);
  return {
    orientation: landscape ? 'landscape' as const : 'portrait' as const,
    pageWidth, pageHeight, margin,
    width: bounds.width * scale,
    height: bounds.height * scale,
  };
}

function pad({ x, y, width, height }: Box, padding: number): Box {
  return { x: x - padding, y: y - padding, width: width + padding * 2, height: height + padding * 2 };
}

function overlaps(a: Box, b: Box) {
  return a.x <= b.x + b.width && a.x + a.width >= b.x &&
    a.y <= b.y + b.height && a.y + a.height >= b.y;
}

function enclosingBox(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x, y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

export function prepareOutputDrawing(graph: VisibleGraph, crop?: Box, machine?: { name: string; protocol?: boolean }): OutputDrawing {
  const parsed = new DOMParser().parseFromString(exportSvg(graph, crop, machine), 'image/svg+xml');
  const svg = document.importNode(parsed.documentElement, true);
  if (!(svg instanceof SVGSVGElement)) throw new Error('無法產生狀態機輸出圖形。');

  const { x, y, width, height } = svg.viewBox.baseVal;
  let bounds = { x, y, width, height };
  const nonAsciiLabels: OutputDrawing['nonAsciiLabels'] = [];
  // Measure SVG glyphs and cropped shapes with the browser before exporting the standalone drawing.
  const stage = document.createElement('div');
  stage.className = 'state-machine-output-stage';
  stage.setAttribute('aria-hidden', 'true');
  stage.append(svg);
  document.body.append(stage);
  try {
    const content = svg.querySelector<SVGGElement>(':scope > g');
    if (!crop && content && (graph.nodes.length || graph.regions.length)) {
      // The actual font can extend past the renderer's estimated layout boxes.
      bounds = enclosingBox(bounds, pad(content.getBBox(), 12));
      svg.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
      const background = svg.querySelector(':scope > rect');
      for (const [attribute, value] of Object.entries(bounds)) background?.setAttribute(attribute, String(value));
      svg.setAttribute('width', String(bounds.width));
      svg.setAttribute('height', String(bounds.height));
    }
    const shapes = svg.querySelectorAll<SVGGraphicsElement>(
      '[data-layer] :is(path, rect, circle, ellipse, line, polygon, polyline, text)',
    );
    const outside: SVGGraphicsElement[] = [];
    for (const shape of shapes) {
      const nonAscii = shape instanceof SVGTextElement && /[^\x20-\x7e]/u.test(shape.textContent ?? '');
      const box = crop || nonAscii ? shape.getBBox() : null;
      if (crop && box && !overlaps(pad(box, shape.hasAttribute('marker-end') ? 18 : 2), crop)) {
        outside.push(shape);
      } else if (nonAscii && box) {
        const style = getComputedStyle(shape);
        nonAsciiLabels.push({
          text: shape,
          bounds: pad(box, 2),
          typography: inheritedTextStyles.map((property) => [property, style.getPropertyValue(property)]),
        });
      }
    }
    outside.forEach((shape) => shape.remove());
    return { svg, bounds, nonAsciiLabels };
  } finally {
    svg.remove();
    stage.remove();
  }
}

export async function printDrawing(drawing: OutputDrawing, title: string) {
  const layout = fitOutputPage(drawing.bounds);
  document.getElementById('smd-print-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'smd-print-frame';
  frame.className = 'state-machine-output-stage';
  frame.title = 'State Machine print view';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  document.body.append(frame);

  try {
    const page = frame.contentDocument;
    const printWindow = frame.contentWindow;
    if (!page || !printWindow) throw new Error('無法開啟列印畫面。');
    page.title = title;
    const style = page.createElement('style');
    style.textContent = `
      @page { size: A4 ${layout.orientation}; margin: ${layout.margin}mm; }
      body {
        margin: 0;
        min-height: ${layout.pageHeight - 2 * layout.margin - 0.5}mm;
        display: grid;
        place-items: center;
        background: white;
        print-color-adjust: exact;
      }
      svg { display: block; width: ${layout.width * 0.995}mm; height: ${layout.height * 0.995}mm; overflow: hidden; }
    `;
    page.head.append(style);
    page.body.append(page.importNode(drawing.svg, true));
    await page.fonts.ready;
    const opener = document.activeElement;
    printWindow.addEventListener('afterprint', () => {
      frame.remove();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    }, { once: true });
    printWindow.focus();
    printWindow.print();
  } catch (error) {
    frame.remove();
    throw error;
  }
}
