import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type PointerEvent, type Ref } from 'react';
import { fitViewport, screenToWorld, zoomAt, type Viewport } from '../editor/geometry';
import { IbdDrawing, internalBlockLayout } from '../ibd/IbdDrawing';
import {
  connects, newInternalBlock, nextElementId, PORT_SIDES, readInternalBlock, removeElement,
  type InternalBlockDocument, type PortSide,
} from '../ibd/model';
import type { DiagramWorkspaceHandle } from '../shared/diagramContract';
import { downloadFile } from '../shared/download';
import type { Point } from '../types/graph';
import { FileButton } from './FileButton';
import './ibd.css';

const INITIAL_VIEW: Viewport = { x: 32, y: 32, scale: 1 };
const TOOLS = [['select', 'Select'], ['part', 'Add Part'], ['connector', 'Add Connector']] as const;
type Mode = (typeof TOOLS)[number][0];

interface Gesture {
  pointerId: number;
  start: Point;
  view: Viewport;
  part?: Point & { id: string };
}

function localPoint(canvas: SVGSVGElement, event: { clientX: number; clientY: number }): Point {
  const { left, top } = canvas.getBoundingClientRect();
  return { x: event.clientX - left, y: event.clientY - top };
}

export function InternalBlockWorkspace({ ref, isActive }: { ref?: Ref<DiagramWorkspaceHandle>; isActive: boolean }) {
  const [doc, setDoc] = useState(newInternalBlock);
  const [view, setView] = useState(INITIAL_VIEW);
  const [mode, setMode] = useState<Mode>('select');
  const [selected, setSelected] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const canvas = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const fitPending = useRef(true);
  const openRequest = useRef(0);
  const layout = useMemo(() => internalBlockLayout(doc), [doc]);
  const part = doc.parts.find(({ id }) => selected === id);
  const port = doc.ports.find(({ id }) => selected === id);
  const connector = doc.connectors.find(({ id }) => selected === id);

  const fitToView = useCallback(() => {
    if (!isActive || !canvas.current) return false;
    const { width, height } = canvas.current.getBoundingClientRect();
    if (!width || !height) return false;
    setView(fitViewport([layout.frame], width, height, 30));
    return true;
  }, [isActive, layout.frame]);

  useEffect(() => {
    if (fitPending.current && fitToView()) fitPending.current = false;
  }, [fitToView]);

  function pickMode(next: Mode) {
    setMode(next);
    setSource(null);
    setNotice('');
  }

  const replaceDocument = useCallback((next: InternalBlockDocument, message: string) => {
    openRequest.current++;
    gesture.current = null;
    fitPending.current = true;
    setDoc(next);
    setMode('select');
    setSelected(null);
    setSource(null);
    setNotice(message);
  }, []);

  const importJsonText = useCallback((text: string, filename: string) => {
    openRequest.current++;
    replaceDocument(readInternalBlock(text), `Opened ${filename}.`);
  }, [replaceDocument]);

  useImperativeHandle(ref, () => ({
    importJsonText, fitToView,
    exportProjectSnapshot: () => ({ ...structuredClone(doc) }),
    prepareProjectSnapshot(snapshot) {
      const next = readInternalBlock(JSON.stringify(snapshot));
      return () => replaceDocument(next, 'IBD restored from project.');
    },
  }), [doc, fitToView, importJsonText, replaceDocument]);

  const deleteSelected = useCallback(() => {
    if (!selected || gesture.current) return;
    setDoc((current) => removeElement(current, selected));
    setSelected(null);
    setSource(null);
    setNotice('Deleted the selected element.');
  }, [selected]);

  useEffect(() => {
    if (!isActive) {
      gesture.current = null;
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (event.key === 'Escape') {
        gesture.current = null;
        setSelected(null);
        pickMode('select');
      } else if (event.key === 'Delete' && mode === 'select' && selected) {
        event.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteSelected, isActive, mode, selected]);

  useEffect(() => {
    const element = canvas.current;
    if (!isActive || !element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!gesture.current) setView((current) => zoomAt(current, localPoint(element, event), event.deltaY < 0 ? 1.12 : 1 / 1.12));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [isActive]);

  function addPart(point: Point) {
    const id = nextElementId(doc, 'part');
    setDoc({ ...doc, parts: [...doc.parts, { ...point, id, name: `part${id.slice(5)}`, type: '' }] });
    setSelected(id);
    pickMode('select');
  }

  function addPort(partId: string | null) {
    const id = nextElementId(doc, 'port');
    setDoc({ ...doc, ports: [...doc.ports, { id, partId, name: `port${id.slice(5)}`, type: '', side: partId ? 'right' : 'left' }] });
    setSelected(id);
    pickMode('select');
  }

  function startGesture(event: PointerEvent<SVGElement>, element: SVGSVGElement, movedPart?: Gesture['part']) {
    gesture.current = { pointerId: event.pointerId, start: localPoint(element, event), view, part: movedPart };
    element.setPointerCapture?.(event.pointerId);
  }

  function onCanvasDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || gesture.current) return;
    const element = event.currentTarget;
    if (mode === 'part') {
      addPart(screenToWorld(view, localPoint(element, event)));
    } else if (mode === 'connector') {
      setSource(null);
      setNotice('');
    } else {
      setSelected(null);
      setNotice('');
      startGesture(event, element);
    }
  }

  function onElement(id: string, event?: PointerEvent<SVGGElement>) {
    if (mode === 'part' || gesture.current || (event && event.button !== 0)) return;
    event?.stopPropagation();
    const targetPart = doc.parts.find((item) => item.id === id);
    if (mode === 'connector') {
      if (!targetPart && !doc.ports.some((item) => item.id === id)) return;
      if (!source) {
        setSource(id);
        setNotice('');
      } else if (source === id) {
        setNotice('Choose a different part or port.');
      } else if (doc.connectors.some((link) => connects(link, source, id))) {
        setNotice('A connector already joins those endpoints.');
      } else {
        const link = { id: nextElementId(doc, 'connector'), name: '', source, target: id };
        setDoc({ ...doc, connectors: [...doc.connectors, link] });
        setSelected(link.id);
        pickMode('select');
      }
      return;
    }
    setSelected(id);
    setNotice('');
    if (event && targetPart && canvas.current) startGesture(event, canvas.current, targetPart);
  }

  function onMove(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const point = localPoint(event.currentTarget, event);
    const dx = point.x - current.start.x;
    const dy = point.y - current.start.y;
    const moved = current.part;
    if (moved) {
      setDoc((previous) => ({
        ...previous,
        parts: previous.parts.map((item) => item.id === moved.id
          ? { ...item, x: moved.x + dx / current.view.scale, y: moved.y + dy / current.view.scale }
          : item),
      }));
    } else {
      setView({ ...current.view, x: current.view.x + dx, y: current.view.y + dy });
    }
  }

  function endGesture(event: PointerEvent<SVGSVGElement>) {
    if (gesture.current?.pointerId === event.pointerId) gesture.current = null;
  }

  async function openFile(file: File) {
    const request = ++openRequest.current;
    try {
      const text = await file.text();
      if (request !== openRequest.current) return;
      // Parse before replacing the current document or advancing its request counter.
      replaceDocument(readInternalBlock(text), `Opened ${file.name}.`);
    } catch (error) {
      if (request === openRequest.current) setNotice(`Open failed. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const hint = mode === 'part' ? 'Click the canvas to place a part.'
    : mode === 'connector' ? (source ? 'Choose the other part or port.' : 'Choose the first part or port.')
      : 'Drag parts to move them. Drag the canvas to pan, and scroll to zoom.';

  return (
    <div className="workspace ibd-workspace">
      <div className="toolbar" aria-label="IBD tools">
        <div className="toolbar-group">
          {TOOLS.map(([id, label]) => <button type="button" key={id} aria-pressed={mode === id} onClick={() => pickMode(id)}>{label}</button>)}
        </div>
        <div className="toolbar-group">
          <button type="button" onClick={() => {
            if ((doc.parts.length || doc.ports.length || doc.blockName !== 'System') && !window.confirm('Clear the current Internal Block Diagram?')) return;
            replaceDocument(newInternalBlock(), 'Opened a blank IBD.');
          }}>New IBD</button>
          <FileButton label="Open IBD JSON" onFile={openFile} />
          <button type="button" data-save-json onClick={() => {
            downloadFile('internal-block.json', JSON.stringify(doc, null, 2), 'application/json');
            setNotice('Downloaded IBD JSON.');
          }}>Save JSON</button>
          <button type="button" onClick={fitToView}>Fit to View</button>
        </div>
      </div>
      <main className="app-main">
        <section className="canvas-area">
          <svg ref={canvas} className={`diagram-canvas ibd-canvas mode-${mode}`} aria-label="Internal Block Diagram canvas"
            tabIndex={mode === 'part' ? 0 : undefined}
            onKeyDown={(event) => {
              if (mode === 'part' && event.target === event.currentTarget && event.key === 'Enter') {
                event.preventDefault();
                const { frame } = layout;
                addPart({ x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 });
              }
            }}
            onPointerDown={onCanvasDown} onPointerMove={onMove} onPointerUp={endGesture}
            onPointerCancel={endGesture} onLostPointerCapture={endGesture}>
            <IbdDrawing doc={doc} layout={layout} view={view} selected={selected} source={source} onElement={onElement} />
          </svg>
        </section>
        <aside className="side-panel ibd-inspector" aria-label="IBD properties">
          <h2>Context block</h2>
          <label>Block name<input value={doc.blockName} onChange={(event) => setDoc({ ...doc, blockName: event.target.value })} /></label>
          <button type="button" onClick={() => addPort(null)}>Add Boundary Port</button>
          {part && <>
            <h2>Part</h2>
            <label>Part name<input value={part.name} onChange={(event) => {
              const name = event.target.value;
              setDoc({ ...doc, parts: doc.parts.map((item) => item.id === part.id ? { ...item, name } : item) });
            }} /></label>
            <label>Part type<input value={part.type} onChange={(event) => {
              const type = event.target.value;
              setDoc({ ...doc, parts: doc.parts.map((item) => item.id === part.id ? { ...item, type } : item) });
            }} /></label>
            <button type="button" onClick={() => addPort(part.id)}>Add Part Port</button>
          </>}
          {port && <>
            <h2>{port.partId ? 'Part port' : 'Boundary port'}</h2>
            <label>Port name<input value={port.name} onChange={(event) => {
              const name = event.target.value;
              setDoc({ ...doc, ports: doc.ports.map((item) => item.id === port.id ? { ...item, name } : item) });
            }} /></label>
            <label>Port type<input value={port.type} onChange={(event) => {
              const type = event.target.value;
              setDoc({ ...doc, ports: doc.ports.map((item) => item.id === port.id ? { ...item, type } : item) });
            }} /></label>
            <label>Port side<select value={port.side} onChange={(event) => {
              const side = event.target.value as PortSide;
              setDoc({ ...doc, ports: doc.ports.map((item) => item.id === port.id ? { ...item, side } : item) });
            }}>
              {PORT_SIDES.map((side) => <option key={side} value={side}>{side}</option>)}
            </select></label>
          </>}
          {connector && <>
            <h2>Connector</h2>
            <label>Connector name<input value={connector.name} onChange={(event) => {
              const name = event.target.value;
              setDoc({ ...doc, connectors: doc.connectors.map((item) => item.id === connector.id ? { ...item, name } : item) });
            }} /></label>
          </>}
          {selected && <button type="button" className="ibd-delete" onClick={deleteSelected}>Delete Selected</button>}
        </aside>
      </main>
      <footer className="status-bar"><span role="status">{notice || hint}</span></footer>
    </div>
  );
}
