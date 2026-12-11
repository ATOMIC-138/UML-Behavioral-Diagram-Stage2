import { jsPDF } from 'jspdf';
import 'svg2pdf.js';
import { fitOutputPage, SVG_NS, type OutputDrawing } from './diagramOutput';

async function rasterizeLabel({ text, bounds, typography }: OutputDrawing['nonAsciiLabels'][number]) {
  // Use the browser's fonts for labels the built-in PDF font cannot encode.
  const source = document.createElementNS(SVG_NS, 'svg');
  source.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
  const scale = Math.min(4, 8192 / Math.max(bounds.width, bounds.height));
  const width = Math.max(1, Math.ceil(bounds.width * scale));
  const height = Math.max(1, Math.ceil(bounds.height * scale));
  source.setAttribute('width', String(width));
  source.setAttribute('height', String(height));
  const label = text.cloneNode(true) as SVGTextElement;
  for (const [name, value] of typography) label.setAttribute(name, value);
  source.append(label);

  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(source)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('無法繪製 PDF 標籤。');
    context.drawImage(image, 0, 0);

    const rendered = document.createElementNS(SVG_NS, 'image');
    rendered.setAttribute('x', String(bounds.x));
    rendered.setAttribute('y', String(bounds.y));
    rendered.setAttribute('width', String(bounds.width));
    rendered.setAttribute('height', String(bounds.height));
    rendered.setAttribute('href', canvas.toDataURL('image/png'));
    text.replaceWith(rendered);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportDrawingPdf(drawing: OutputDrawing, filename: string) {
  // Render one fallback label at a time to bound the canvas allocations.
  for (const label of drawing.nonAsciiLabels) await rasterizeLabel(label);
  for (const label of drawing.svg.querySelectorAll('text')) {
    const weight = Number(label.getAttribute('font-weight'));
    label.setAttribute('font-family', 'sans-serif');
    label.setAttribute('font-weight', weight >= 600 ? 'bold' : 'normal');
  }
  const layout = fitOutputPage(drawing.bounds);
  const pdf = new jsPDF({
    orientation: layout.orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
    putOnlyUsedFonts: true,
  });
  pdf.setProperties({ title: filename });
  pdf.setFillColor('#ffffff');
  pdf.rect(0, 0, layout.pageWidth, layout.pageHeight, 'F');
  await pdf.svg(drawing.svg, {
    x: (pdf.internal.pageSize.getWidth() - layout.width) / 2,
    y: (pdf.internal.pageSize.getHeight() - layout.height) / 2,
    width: layout.width,
    height: layout.height,
  });
  pdf.save(filename);
}
