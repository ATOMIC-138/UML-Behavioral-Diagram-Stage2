import { describe, expect, it } from 'vitest';
import { createCanvasFraming, fromViewport } from '../../src/shared/namedViews/framing';

function fixture() {
  const box = { width: 1200, height: 600 };
  const svg = {
    style: {},
    parentElement: {
      clientLeft: 0, clientTop: 0, getBoundingClientRect: () => box,
      classList: { toggle() {} },
    },
  } as unknown as SVGSVGElement;
  const live = { x: -700, y: -300, scale: 2 };
  const camera = fromViewport(live, { width: 1000, height: 600 });
  return { box, svg, live, camera, apply: createCanvasFraming() };
}

describe('named view canvas framing', () => {
  it('preserves the original crop across repeated toggles and resizes', () => {
    const { box, svg, live, camera, apply } = fixture();
    const wider = apply(svg, live, 'keep-center', camera)!;
    expect(wider).toEqual({ ...live, x: -600 });
    expect(apply(svg, wider, 'original-extent')).toEqual(live);
    expect(svg.style.width).toBe('1000px');
    box.width = 500;
    const smaller = apply(svg, live, 'original-extent')!;
    expect(smaller).toEqual({ x: -350, y: -150, scale: 1 });
    expect(svg.style.height).toBe('300px');
    box.width = 1200;
    expect(apply(svg, smaller, 'keep-center')).toEqual(wider);
    expect(svg.style.height).toBe('');
  });

  it('uses a manual pan as the new center until another view is requested', () => {
    const { box, svg, live, camera, apply } = fixture();
    const wider = apply(svg, live, 'keep-center', camera)!;
    const moved = { ...wider, x: wider.x + 40 };
    box.width = 1000;
    expect(apply(svg, moved, 'keep-center')).toEqual({ ...live, x: -660 });
    expect(apply(svg, moved, 'keep-center', camera)).toEqual(live);
  });

  it('ignores a hidden container and an unchanged resize notification', () => {
    const { box, svg, live, camera, apply } = fixture();
    box.height = 0;
    expect(apply(svg, live, 'original-extent', camera)).toBeNull();
    box.height = 600;
    expect(apply(svg, live, 'original-extent', camera)).toEqual(live);
    expect(apply(svg, live, 'original-extent')).toBeNull();
  });
});
