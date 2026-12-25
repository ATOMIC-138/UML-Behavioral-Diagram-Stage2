import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import matrix from './guardCases.cjs';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const { counts, expression } = matrix;

for (const layout of ['smart','structured']) {
  it.each(counts)('separates every guard in '+layout+' SVG with %i branches', n => {
    const input = uml.fromProcessAlgebra(expression(n), {}, layout);
    const { doc } = model.prepare(input);
    const svg = uml.exportSVG(model.toDrawing(doc));
    const labels = [...svg.matchAll(/<text x="([^"]+)" y="([^"]+)"[^>]*>(\[[^<]+\])<\/text>/g)];
    const positions = labels.map(([,x,y]) => x+','+y);
    console.log(layout,n,positions.join(' '));
    expect(labels).toHaveLength(n);
    expect(new Set(positions).size).toBe(n);
  });
}
