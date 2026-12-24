import { describe, expect, it } from 'vitest';
import { createCanvasFraming, frameCamera, fromViewport, normalizeCameraScale } from '../../src/shared/namedViews/framing';
import { capture, emptySession, saveView } from '../../src/shared/namedViews/store';
import { validateViewRecord } from '../../src/shared/namedViews/project';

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

  it('normalizes out-of-range original-extent camera scales while preserving center and extent', () => {
    const lowBasis = fromViewport({ x: -120, y: -80, scale: 0.2 }, { width: 1200, height: 800 });
    const shrunk = frameCamera(lowBasis, { width: 600, height: 400 }, 'original-extent');
    expect(shrunk.viewport.scale).toBeCloseTo(0.1);
    const normalizedLow = normalizeCameraScale(fromViewport(shrunk.viewport, { width: 600, height: 400 }), 'activity');
    expect(normalizedLow.scale).toBe(0.15);
    expect(normalizedLow.center.x).toBeCloseTo(lowBasis.center.x);
    expect(normalizedLow.center.y).toBeCloseTo(lowBasis.center.y);
    const restoredLow = frameCamera(normalizedLow, { width: 600, height: 400 }, 'original-extent').viewport;
    expect(restoredLow.x).toBeCloseTo(shrunk.viewport.x, 9);
    expect(restoredLow.y).toBeCloseTo(shrunk.viewport.y, 9);
    expect(restoredLow.scale).toBeCloseTo(shrunk.viewport.scale, 9);

    const highBasis = fromViewport({ x: -300, y: -200, scale: 2.5 }, { width: 600, height: 400 });
    const enlarged = frameCamera(highBasis, { width: 1200, height: 800 }, 'original-extent');
    expect(enlarged.viewport.scale).toBeCloseTo(5);
    const highCamera = fromViewport(enlarged.viewport, { width: 1200, height: 800 });
    const normalizedHigh = normalizeCameraScale(highCamera, 'activity');
    expect(normalizedHigh.scale).toBe(3);
    expect(normalizedHigh.center.x).toBeCloseTo(highBasis.center.x);
    expect(normalizedHigh.center.y).toBeCloseTo(highBasis.center.y);

    const session = emptySession();
    const activityDoc = {
      format: 'activity-diagram-layout', version: 2,
      nodes: [], edges: [], lanes: [], hierarchies: [],
    };
    const snap = capture(session, 'activity', activityDoc, { camera: highCamera });
    expect(snap.work.camera?.scale).toBe(3);
    const saved = saveView(session, snap, 'Extreme Zoom');
    expect(() => validateViewRecord(saved.views[0])).not.toThrow();

    expect(normalizeCameraScale(lowBasis, 'activity')).toBe(lowBasis);
  });
});
