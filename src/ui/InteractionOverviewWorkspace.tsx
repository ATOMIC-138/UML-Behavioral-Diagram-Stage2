import {
  useContext,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
  type PointerEvent,
} from 'react';
import type { DiagramWorkspaceHandle } from '../shared/diagramContract';
import { downloadFile } from '../shared/download';
import { SequenceWorkspace } from './SequenceWorkspace';
import { FileButton } from './FileButton';
import { SharedLibraryContext } from './sharedLibraryContext';
import { collections, readLibrary } from '../shared/libraries/model';
import type { SequenceLayoutModel } from '../sequence/types';
import { renderModelToSvgString } from '../sequence/renderer/sequenceSvgRenderer.js';

import {
  sizes,
  format,
  parseDrawing,
  parseInlineSequence,
  type Node,
  type Kind,
  type Drawing,
} from '../shared/interactionOverview';

const inlinePreviewCache = new WeakMap<SequenceLayoutModel, string>();
function inlineSdPreviewHref(model: SequenceLayoutModel): string {
  const cached = inlinePreviewCache.get(model);
  if (cached) return cached;
  const href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderModelToSvgString(model))}`;
  inlinePreviewCache.set(model, href);
  return href;
}

function boundary(n: Node, other: Node) {
  const dx = other.x - n.x,
    dy = other.y - n.y;
  const [w, h] = sizes[n.kind];
  let distance = Math.max(Math.abs(dx) / w, Math.abs(dy) / h);
  if (n.kind === 'Decision / Merge')
    distance = Math.abs(dx) / w + Math.abs(dy) / h;
  if (n.kind === 'Initial' || n.kind === 'Final')
    distance = Math.hypot(dx, dy) / w;
  return { x: n.x + dx / (distance || 1), y: n.y + dy / (distance || 1) };
}

export function InteractionOverviewWorkspace({
  ref,
  isActive,
}: {
  isActive: boolean;
  ref?: Ref<DiagramWorkspaceHandle>;
}) {
  const shared = useContext(SharedLibraryContext);
  const [error, setError] = useState('');
  const [doc, setDoc] = useState<Drawing>({ nodes: [], flows: [] });
  const [editingInlineId, setEditingInlineId] = useState('');
  const editingInline = doc.nodes.find(node => node.id === editingInlineId && node.kind === 'Inline SD');
  const [tool, setTool] = useState<Kind | 'Select' | 'Control Flow'>('Select');
  const [selected, select] = useState('');
  const [source, setSource] = useState('');
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const [view, setView] = useState('0 0 1000 600');
  function fit(nodes: Node[]) {
    const x = Math.min(0, ...nodes.map((n) => n.x - Math.max(100, sizes[n.kind][0] + 20))),
      y = Math.min(0, ...nodes.map((n) => n.y - Math.max(60, sizes[n.kind][1] + 20)));
    setView(
      [
        x,
        y,
        Math.max(1000, ...nodes.map((n) => n.x + Math.max(100, sizes[n.kind][0] + 20))) - x,
        Math.max(600, ...nodes.map((n) => n.y + Math.max(60, sizes[n.kind][1] + 20))) - y,
      ].join(' '),
    );
  }
  useImperativeHandle(ref, () => ({
    fitToView: () => fit(doc.nodes),
    exportProjectSnapshot: () => ({ format, version: 1, ...doc }),
    prepareProjectSnapshot(snapshot) {
      if (snapshot.version !== 1) throw new Error('Invalid IOD snapshot version.');
      const data = parseDrawing(JSON.stringify(snapshot));
      return () => {
        setError('');
        drag.current = null;
        setDoc(data);
        setEditingInlineId('');
        fit(data.nodes);
        select('');
        setSource('');
        setTool('Select');
      };
    },
    importJsonText(text) {
      try {
        const data = parseDrawing(text);
        setError('');
        drag.current = null;
        setDoc(data);
        setEditingInlineId('');
        fit(data.nodes);
        select('');
        setSource('');
        setTool('Select');
      } catch (err) {
        setError('IOD 匯入失敗，請檢查 JSON 格式、節點與連線。');
        throw err;
      }
    },
  }));
  function point(e: PointerEvent) {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return null;
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
  }
  function updateInline(id: string, model: SequenceLayoutModel) {
    setDoc(prev => ({ ...prev, nodes: prev.nodes.map(node => node.id === id && node.kind === 'Inline SD' ? { ...node, inlineSd: structuredClone(model) } : node) }));
  }
  const inlineNode = doc.nodes.find(node => node.id === selected && node.kind === 'Inline SD');
  const item =
    doc.nodes.find((n) => n.id === selected) ??
    doc.flows.find((f) => f.id === selected);
  return (
    <section
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
      }}
    >
      <nav className="toolbar" aria-label="IOD tools">
        {(['Select', ...Object.keys(sizes), 'Control Flow'] as const).map(
          (t) => (
            <button
              key={t}
              aria-pressed={tool === t}
              onClick={() => {
                setTool(t as typeof tool);
                setSource('');
              }}
            >
              {t}
            </button>
          ),
        )}
        <button onClick={() => fit(doc.nodes)}>Fit to View</button>
        {inlineNode && <>
          <FileButton label="Import Inline SD" onFile={file => {
            const id = inlineNode.id;
            file.text().then(text => {
              const parsed = JSON.parse(text);
              let importedLibrary;
              if (parsed.model?.processId && shared) {
                if (!parsed.model.library) parsed.model.library = shared.library;
                else if (!collections.some(key => shared.library[key].length)) importedLibrary = readLibrary(parsed.model.library);
              }
              const model = parseInlineSequence(JSON.stringify(parsed));
              updateInline(id, model);
              if (importedLibrary) shared?.onChange(importedLibrary);
              setError('');
            }).catch(err => setError(String(err)));
          }} />
          <button disabled={!inlineNode.inlineSd} onClick={() => setEditingInlineId(inlineNode.id)}>Edit Inline SD</button>
        </>}
        <button
          data-save-json
          onClick={() =>
            downloadFile(
              'interaction-overview.json',
              JSON.stringify({ format, version: 1, ...doc }, null, 2),
              'application/json',
            )
          }
        >
          Save JSON
        </button>
        <button
          disabled={!item}
          onClick={() => {
            setDoc({
              nodes: doc.nodes.filter((n) => n.id !== selected),
              flows: doc.flows.filter(
                (f) => ![f.id, f.from, f.to].includes(selected),
              ),
            });
            if (selected === editingInlineId) setEditingInlineId('');
            select('');
            setSource('');
          }}
        >
          Delete
        </button>
        <label>
          Label{' '}
          <input
            disabled={!item}
            value={item?.label ?? ''}
            onChange={(e) => {
              const label = e.target.value;
              setDoc({
                nodes: doc.nodes.map((n) =>
                  n.id === selected ? { ...n, label } : n,
                ),
                flows: doc.flows.map((f) =>
                  f.id === selected ? { ...f, label } : f,
                ),
              });
            }}
          />
        </label>
      </nav>
      {error && <div role="alert">{error}</div>}
      <small>
        {tool === 'Control Flow'
          ? source
            ? '點選終點'
            : '點選起點，再點終點'
          : tool === 'Select'
            ? '拖曳節點移動，點選節點或箭頭可編輯標籤。'
            : '點選空白畫布放置 ' + tool}
      </small>
      {editingInline?.inlineSd && isActive && <div className="iod-inline-editor">
        <header className="toolbar"><strong>Inline SD: {editingInline.label || editingInline.id}</strong><button onClick={() => setEditingInlineId('')}>Return to IOD</button></header>
        <SequenceWorkspace key={editingInline.id} isActive={isActive} inlineModel={editingInline.inlineSd}
          onInlineChange={model => updateInline(editingInline.id, model)} />
      </div>}
      <svg
        aria-label="Interaction Overview canvas"
        ref={svg}
        viewBox={view}
        style={{
          display: editingInline?.inlineSd ? 'none' : undefined,
          width: '100%',
          flex: 1,
          minHeight: 250,
          background: 'white',
          touchAction: 'none',
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (tool === 'Select' || tool === 'Control Flow') {
            select('');
            setSource('');
            return;
          }
          const pos = point(e);
          if (!pos) return;
          const { x, y } = pos;
          const id = crypto.randomUUID();
          setDoc({
            ...doc,
            nodes: [
              ...doc.nodes,
              {
                id,
                x,
                y,
                kind: tool,
                label: tool === 'Interaction Use' ? 'Interaction' : '',
              },
            ],
          });
          select(id);
          setTool('Select');
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!isActive || !d) return;
          const p = point(e);
          if (!p) return;
          setDoc((prev) => ({
            ...prev,
            nodes: prev.nodes.map((n) =>
              n.id === d.id ? { ...n, x: p.x + d.dx, y: p.y + d.dy } : n,
            ),
          }));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <defs>
          <marker
            id="iod-tip"
            orient="auto"
            refX="9"
            refY="4"
            markerWidth="10"
            markerHeight="8"
          >
            <path d="M0 0 L9 4 L0 8" fill="none" stroke="#222" />
          </marker>
        </defs>
        {doc.flows.map((f) => {
          const a = doc.nodes.find((n) => n.id === f.from)!,
            b = doc.nodes.find((n) => n.id === f.to)!;
          const p = boundary(a, b),
            q = boundary(b, a);
          return (
            <g
              key={f.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                select(f.id);
              }}
            >
              <line
                x1={p.x}
                y1={p.y}
                x2={q.x}
                y2={q.y}
                stroke="transparent"
                strokeWidth="14"
              />
              <line
                x1={p.x}
                y1={p.y}
                x2={q.x}
                y2={q.y}
                stroke={selected === f.id ? 'royalblue' : '#222'}
                markerEnd="url(#iod-tip)"
              />
              <text x={(p.x + q.x) / 2} y={(p.y + q.y) / 2 - 5}>
                {f.label}
              </text>
            </g>
          );
        })}
        {doc.nodes.map((n) => (
          <g
            key={n.id}
            transform={`translate(${n.x} ${n.y})`}
            fill="white"
            stroke={selected === n.id || source === n.id ? 'royalblue' : '#222'}
            strokeWidth="2"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.button !== 0) return;
              select(n.id);
              if (tool === 'Control Flow') {
                if (!source) setSource(n.id);
                else if (source !== n.id) {
                  setDoc({
                    ...doc,
                    flows: [
                      ...doc.flows,
                      {
                        id: crypto.randomUUID(),
                        from: source,
                        to: n.id,
                        label: '',
                      },
                    ],
                  });
                  setSource('');
                }
                return;
              }
              if (tool === 'Select') {
                const p = point(e);
                if (!p) return;
                drag.current = { id: n.id, dx: n.x - p.x, dy: n.y - p.y };
                svg.current?.setPointerCapture(e.pointerId);
              }
            }}
          >
            {n.kind === 'Initial' ? (
              <circle r="12" fill="#222" />
            ) : n.kind === 'Final' ? (
              <>
                <circle r="14" />
                <circle r="9" fill="#222" />
              </>
            ) : n.kind === 'Decision / Merge' ? (
              <path d="M0 -22 L26 0 L0 22 L-26 0Z" />
            ) : n.kind === 'Fork / Join' ? (
              <rect x="-48" y="-5" width="96" height="10" fill="#222" />
            ) : n.kind === 'Inline SD' ? (
              <>
                <rect x="-150" y="-100" width="300" height="200" />
                {n.inlineSd && <image x="-145" y="-79" width="290" height="175" href={inlineSdPreviewHref(n.inlineSd)} pointerEvents="none" />}
                <text x="-144" y="-85" stroke="none" fill="#222">sd</text>
              </>
            ) : (
              <>
                <rect x="-76" y="-32" width="152" height="64" />
                <path d="M-76 -10 H-47 L-39 -18 V-32" fill="none" />
                <text x="-72" y="-16" stroke="none" fill="#222">
                  ref
                </text>
              </>
            )}
            <text
              textAnchor="middle"
              textLength={
                n.kind === 'Interaction Use' &&
                Array.from(n.label).reduce(
                  (sum, c) => sum + (c.charCodeAt(0) > 127 ? 2 : 1),
                  0,
                ) > 14
                  ? 132
                  : undefined
              }
              lengthAdjust="spacingAndGlyphs"
              y={n.kind === 'Interaction Use' ? 8 : sizes[n.kind][1] + 17}
              stroke="none"
              fill="#222"
            >
              <title>{n.label}</title>
              {n.label}
            </text>
          </g>
        ))}
      </svg>
    </section>
  );
}
