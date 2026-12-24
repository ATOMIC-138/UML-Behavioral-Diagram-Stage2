/** IBD SVG export (IBD task): the generated notation, without selection, focus or editing handles. */
import { describe, expect, it } from 'vitest';
import stationFixture from '../../fixtures/integration/station.json';
import { addItemFlow, contextView, toIbdModel } from '../../src/ibd/canonical';
import { generateIbd } from '../../src/ibd/derived/generate';
import { exportIbdSvg } from '../../src/ibd/derived/IbdSceneDrawing';

describe('IBD SVG export', () => {
  it('draws the Station IBD as a standalone SVG without editing handles', () => {
    const lib = addItemFlow(JSON.parse(JSON.stringify(stationFixture)), 'IBD1::wire1', 0, ['T1']);
    const svg = exportIbdSvg(generateIbd(toIbdModel(lib), contextView(lib.ibdContexts[0])));
    expect(svg.startsWith('<?xml')).toBe(true);
    for (const text of ['ibd [block] Station', 'left : Sensor', 'right : Sensor', 'control : Controller', '«proxy» leftIn : ~SampleLink', 'Sample']) {
      expect(svg).toContain(text);
    }
    expect(svg.match(/class="ibd-port-box/g)).toHaveLength(4);
    expect(svg.match(/class="ibd-flow-marker"/g)).toHaveLength(1);
    expect(svg).not.toMatch(/role="button"|tabindex|aria-pressed/i);
  });
});
