import { useEffect, useLayoutEffect, useRef } from 'react';
import { mountEditor } from '../sequence/editor/svgEditor.js';
import { renderSequenceModel } from '../sequence/renderer/sequenceSvgRenderer.js';
import type {
  SequenceEditorHandle,
  SequenceLayoutModel,
} from '../sequence/types';

export function SequenceInset({
  model,
  width,
  height,
}: {
  model: SequenceLayoutModel;
  width: number;
  height: number;
}) {
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const svg = ref.current!;
    renderSequenceModel(
      svg,
      { ...model, showFrame: false },
      { interactive: false },
    );
    // Crop the SD editor's minimum 960x540 paper to the actual diagram.
    const content = Array.from(svg.children).filter(
      (child) =>
        child instanceof SVGGraphicsElement &&
        !child.classList.contains('dsd-canvas-bg'),
    ) as SVGGraphicsElement[];
    const boxes = content
      .map((child) => child.getBBox())
      .filter((b) => b.width || b.height);
    if (boxes.length) {
      const x = Math.min(...boxes.map((b) => b.x)) - 10,
        y = Math.min(...boxes.map((b) => b.y)) - 10;
      svg.setAttribute(
        'viewBox',
        [
          x,
          y,
          Math.max(...boxes.map((b) => b.x + b.width)) - x + 10,
          Math.max(...boxes.map((b) => b.y + b.height)) - y + 10,
        ].join(' '),
      );
    }
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
  }, [model, width, height]);
  return (
    <svg ref={ref} x={-width / 2} y={-height / 2 + 12} pointerEvents="none" />
  );
}

export function SequenceDetail({
  model,
  active,
  apply,
  cancel,
}: {
  model: SequenceLayoutModel;
  active: boolean;
  apply: (next: SequenceLayoutModel) => void;
  cancel: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<SequenceEditorHandle | null>(null);
  const enabled = useRef(active);
  enabled.current = active;
  useEffect(() => {
    const handle: SequenceEditorHandle = mountEditor(
      host.current!,
      structuredClone(model),
      { isActive: () => enabled.current },
    );
    editor.current = handle;
    handle.fitToContainer();
    return () => {
      handle.destroy();
      editor.current = null;
    };
  }, [model]);
  return (
    <div className="iod-detail" role="dialog" aria-label="Edit interaction">
      <nav>
        <button onClick={() => apply(editor.current!.getModel())}>
          Apply &amp; return to IOD
        </button>
        <button onClick={cancel}>Cancel</button>
        <strong>{model.title || model.diagramId}</strong>
        <button onClick={() => editor.current?.openAddLifeline()}>
          Add lifeline
        </button>
        <button onClick={() => editor.current?.openAddMessage()}>
          Add message
        </button>
        <button onClick={() => editor.current?.fitToContainer()}>Fit SD</button>
        {['alt', 'par', 'loop', 'strict', 'seq'].map((op) => (
          <button key={op} onClick={() => editor.current?.startDrawMode(op)}>
            {op}
          </button>
        ))}
      </nav>
      <div className="dsd-editor-root" ref={host} />
    </div>
  );
}
