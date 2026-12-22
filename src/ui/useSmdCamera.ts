import { useLayoutEffect, useRef, useState } from 'react';
import type { Camera, Framing, Size } from '../shared/namedViews/types';
import type { Viewport } from '../editor/geometry';
import type { useDiagramInteraction } from '../editor/useDiagramInteraction';
import type { StateMachineDocument } from '../types/graph';

import { frameCamera, fromViewport } from '../shared/namedViews/framing';
export { frameCamera };

type Editor = ReturnType<typeof useDiagramInteraction>;
type Request = { camera: Camera | null };

export function useSmdCamera(editor: Editor, doc: StateMachineDocument | null, active: boolean) {
  const area = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Framing>('keep-center');
  const [request, restore] = useState<Request>({ camera: null });
  const current = useRef({ editor, doc });
  const last = useRef<{ request: Request; basis: Camera | null; applied?: Viewport; size: Size } | null>(null);
  useLayoutEffect(() => { current.current = { editor, doc }; });

  useLayoutEffect(() => {
    const host = area.current, box = frame.current;
    if (!active || !host || !box) return;
    let cancelled = false;
    const measure = () => {
      if (cancelled) return;
      const { width, height } = host.getBoundingClientRect();
      const { editor: live, doc: drawing } = current.current;
      if (!width || !height || !drawing) return;
      const previous = last.current;
      let basis = request.camera;
      if (previous?.request === request) {
        // A real pan/zoom supersedes the recalled camera. Never replay a stale fit.
        basis = previous.applied === live.viewport && previous.basis
          ? previous.basis : fromViewport(live.viewport, previous.size);
      }
      const fit = basis && frameCamera(basis, { width, height }, mode);
      const size = fit ? { width: fit.width, height: fit.height } : { width, height };
      // The SVG itself is the active crop, so pointer coordinates stay in local CSS pixels.
      box.style.width = size.width + 'px';
      box.style.height = size.height + 'px';
      last.current = { request, basis, applied: fit?.viewport, size };
      if (fit) live.setViewport(fit.viewport);
      else live.fitToView(drawing);
    };
    measure();
    const observer = new ResizeObserver(entries => {
      if (!entries.length || cancelled) return;
      const previous = last.current;
      const { width, height } = host.getBoundingClientRect();
      if (previous?.request === request && width === measured.width && height === measured.height) return;
      measured = { width, height };
      measure();
    });
    let measured = host.getBoundingClientRect() as Size;
    observer.observe(host);
    return () => { cancelled = true; observer.disconnect(); };
  }, [active, request, mode]);
  return { area, frame, mode, setMode, restore };
}
