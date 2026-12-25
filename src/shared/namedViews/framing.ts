import type { Camera, Framing, Kind, Size } from './types';
import type { Viewport } from '../../editor/geometry';

export const SCALE_LIMITS: Record<Kind, readonly [number, number]> = {
  'state-machine': [0.02, 4096],
  sequence: [0.05, 64],
  activity: [0.15, 3],
};

export function normalizeCameraScale(camera: Camera, kind: Kind): Camera {
  if (!Number.isFinite(camera.scale) || camera.scale <= 0) return camera;
  const [min, max] = SCALE_LIMITS[kind];
  if (camera.scale >= min && camera.scale <= max) return camera;
  const scale = Math.min(max, Math.max(min, camera.scale));
  const factor = scale / camera.scale;
  const width = camera.canvas.width * factor;
  const height = camera.canvas.height * factor;
  const pan = { x: camera.pan.x * factor, y: camera.pan.y * factor };
  return {
    ...camera,
    scale,
    pan,
    canvas: { width, height },
    center: { x: (width / 2 - pan.x) / scale, y: (height / 2 - pan.y) / scale },
  };
}

export function frameCamera(camera: Camera, available: Size, mode: Framing) {
  const { canvas, center, scale, pan } = camera;
  if (available.width === canvas.width && available.height === canvas.height) {
    return { ...available, viewport: { ...pan, scale } };
  }
  if (mode === 'original-extent') {
    const f = Math.min(available.width / canvas.width, available.height / canvas.height);
    return { width: f * canvas.width, height: f * canvas.height,
      viewport: { x: f * pan.x, y: f * pan.y, scale: f * scale } };
  }
  return { ...available, viewport: { x: available.width / 2 - center.x * scale,
    y: available.height / 2 - center.y * scale, scale } };
}

export function fromViewport(v: Viewport, size: Size): Camera {
  return { pan: { x: v.x, y: v.y }, scale: v.scale, canvas: size, scroll: [],
    center: { x: (size.width / 2 - v.x) / v.scale, y: (size.height / 2 - v.y) / v.scale } };
}

// Each mounted editor owns a basis. Repeated resizes and mode changes use
// the original camera until a real pan, zoom or navigation takes its place.
export function createCanvasFraming() {
  let last: { basis: Camera; applied: Viewport; size: Size; host: Size; mode: Framing } | undefined;
  return (svg: SVGSVGElement, live: Viewport, mode: Framing, request?: Camera | null): Viewport | null => {
    const parent = svg.parentElement!;
    const box = parent.getBoundingClientRect();
    const host = { width: box.width - 2 * parent.clientLeft, height: box.height - 2 * parent.clientTop };
    if (host.width <= 0 || host.height <= 0) return null;
    if (request === undefined && last && mode === last.mode &&
        host.width === last.host.width && host.height === last.host.height) return null;
    const unchanged = last && last.applied.x === live.x && last.applied.y === live.y && last.applied.scale === live.scale;
    const basis = request ?? (request === undefined && last
      ? unchanged ? last.basis : fromViewport(live, last.size)
      : fromViewport(live, host));
    const { width, height, viewport } = frameCamera(basis, host, mode);
    // Size the actual crop, keeping pointer coordinates and CSS pixels aligned.
    svg.style.width = width === host.width ? '' : width + 'px';
    svg.style.height = height === host.height ? '' : height + 'px';
    svg.style.position = mode === 'original-extent' ? 'absolute' : '';
    svg.style.inset = mode === 'original-extent' ? '0' : '';
    svg.style.margin = mode === 'original-extent' ? 'auto' : '';
    parent.classList.toggle('nv-margins', mode === 'original-extent');
    last = { basis, applied: viewport, size: { width, height }, mode, host };
    return viewport;
  };
}
