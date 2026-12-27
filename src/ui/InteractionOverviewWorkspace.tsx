import { useContext } from 'react';
import { SharedLibraryContext } from './sharedLibraryContext';
import { iodBinder, iodCompatible, linkedProcess, refreshOverview, selectProcess } from '../shared/libraries/iod';
import { saveSharedProcess } from './saveSharedProcess';
import { collections, readLibrary } from '../shared/libraries/model';
import { SequenceWorkspace } from './SequenceWorkspace';
import { FileButton } from './FileButton';
import { parseInlineSequence } from '../shared/interactionOverview';
import { sequenceBehavior } from '../sequence/editor/svgEditor.js';
import {
  useState,
  useRef,
  useEffect,
  useMemo,
  useImperativeHandle,
  type Ref,
  type PointerEvent,
} from 'react';
import { loadActivityEngine } from '../activity/loadActivityEngine';
import {
  zoomViewportAt,
  translateViewport,
  isEditableKeyboardTarget,
} from '../editor/graphicalEditingServices';
import { downloadFile } from '../shared/download';
import type { DiagramWorkspaceHandle } from '../shared/diagramContract';
import {
  sizes,
  checkStructure,
  format,
  parseDrawing,
  type Drawing,
  type Node,
  type Flow,
  type Kind,
  type Point,
} from '../shared/interactionOverview';
import {
  activity,
  arrange,
  box,
  dimensions,
  bounds,
  route,
} from '../shared/iodLayout';
import {
  examples,
  generateIOD,
  sampleContext,
  sampleSource,
} from '../shared/iodAlgebra';
import { SequenceDetail, SequenceInset } from './IodSequence';
import { isValidLayoutModel } from '../sequence/persistence/storage.js';
import type { SequenceLayoutModel } from '../sequence/types';
import './iod.css';

type Props = {
  isActive: boolean;
  ref?: Ref<IodHandle>;
  currentSequence?: () => unknown;
};
type Tool = Kind | 'Select' | 'Control Flow' | 'Pan';
const blank: Drawing = { nodes: [], flows: [] };
const limits = { min: 0.05, max: 5 };
function update<T extends { id: string }>(
  items: T[],
  id: string,
  patch: Partial<T>,
) {
  return items.map((item) => (item.id === id ? { ...item, ...patch } : item));
}
function description(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
export type IodHandle = DiagramWorkspaceHandle & {
  preview(drawing: Drawing): void;
  hasProcessBindings(): boolean;
  resetProject(): void;
};
export function InteractionOverviewWorkspace({
  isActive,
  ref,
  currentSequence,
}: Props) {
  const [doc, setDoc] = useState<Drawing>(blank);
  const [tool, setTool] = useState<Tool>('Select');
  const [ready, setReady] = useState(false);
  const [selected, select] = useState('');
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [panel, setPanel] = useState(false);
  const [editing, setEditing] = useState('');
  const [draft, setDraft] = useState(sampleSource(examples['Guarded payment']));
  const [context, setContext] = useState(sampleContext);
  const [definition, setDefinition] = useState('');
  const [view, setView] = useState({ x: 0, y: 0, scale: 1 });
  const svg = useRef<SVGSVGElement>(null);
  const past = useRef<Drawing[]>([]),
    future = useRef<Drawing[]>([]);
  const drag = useRef<{
    mode: 'move' | 'resize' | 'pan' | 'bend';
    id: string;
    start: Point;
    before: Drawing;
    origin: typeof view;
    index: number;
  } | null>(null);
  const node = doc.nodes.find((n) => n.id === selected);
  const edge = doc.flows.find((f) => f.id === selected);
  const shared = useContext(SharedLibraryContext);
  const library = shared?.library;
  const previousLibrary = useRef(library);
  const process = node && library && linkedProcess(library, node);
  const dialog = useRef<HTMLDialogElement>(null);
  const [processName, setProcessName] = useState('');
  const [expression, setExpression] = useState('');
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    const before = previousLibrary.current;
    previousLibrary.current = library;
    if (!library || !before || before === library) return;
    const refresh = (drawing: Drawing) => refreshOverview(drawing, before, library);
    past.current = past.current.map(refresh);
    future.current = future.current.map(refresh);
    const next = refresh(doc);
    if (next === doc) return;
    setDoc(next);
    if (draft === doc.source) setDraft(next.source ?? '');
    if (context === doc.context) setContext(next.context ?? '');
  }, [library]);
  const inlineNode = node?.kind === 'Inline SD' ? node : undefined;
  function updateInline(id: string, model: SequenceLayoutModel) {
    const previous = doc.nodes.find((n) => n.id === id)?.inlineSd;
    commit(
      {
        ...doc,
        nodes: update(doc.nodes, id, { inlineSd: structuredClone(model) }),
      },
      !previous || sequenceBehavior(previous) !== sequenceBehavior(model),
    );
  }
  const editNode = doc.nodes.find((n) => n.id === editing);
  const definitions = doc.definitions ?? {};
  // Supply one catalog to SD navigation. Keep the stored reference as an ID.
  const linked = useMemo(() => {
    const views = new Map<string, SequenceLayoutModel>();
    for (const n of doc.nodes) {
      const sd =
        n.inlineSd ??
        n.inline ??
        (n.target ? doc.definitions?.[n.target] : undefined);
      if (!sd) continue;
      const catalog = { ...sd.interactionDefinitions };
      for (const ref of sd.references ?? []) {
        const id = ref.targetDiagramId;
        if (typeof id === 'string' && Object.hasOwn(doc.definitions ?? {}, id))
          Object.assign(catalog, doc.definitions);
      }
      views.set(
        n.id,
        Object.keys(catalog).length
          ? { ...sd, interactionDefinitions: catalog }
          : sd,
      );
    }
    return views;
  }, [doc]);
  function target(n: Node) {
    return linked.get(n.id);
  }
  const problems = checkStructure(doc);
  const frame = bounds(doc),
    boxes = doc.nodes.map(box);
  useEffect(() => {
    if (isActive)
      loadActivityEngine()
        .then(() => setReady(true))
        .catch((e) => setError(description(e)));
  }, [isActive]);
  function fit(d: Drawing) {
    const rect = svg.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return;
    const b = bounds(d),
      scale = Math.max(
        limits.min,
        Math.min(
          1.5,
          (rect.width - 36) / b.width,
          (rect.height - 36) / b.height,
        ),
      );
    setView({
      scale,
      x: (rect.width - b.width * scale) / 2 - b.x * scale,
      y: (rect.height - b.height * scale) / 2 - b.y * scale,
    });
  }
  useEffect(() => {
    if (ready) fit(doc);
  }, [ready]);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const pendingFit = useRef<Drawing | null>(null);
  useEffect(() => {
    if (isActive && ready && pendingFit.current) {
      const next = pendingFit.current;
      pendingFit.current = null;
      requestAnimationFrame(() => fit(next));
    }
  }, [isActive, ready]);
  function clear() {
    dialog.current?.close();
    select('');
    setSource('');
    setTool('Select');
    setError('');
    setEditing('');
    drag.current = null;
  }
  function replace(d: Drawing) {
    clear();
    past.current = [];
    future.current = [];
    setDoc(d);
    setPanel(false);
    setDefinition('');
    setDraft(d.source ?? '');
    setContext(d.context ?? sampleContext);
    requestAnimationFrame(() => fit(d));
  }
  function record(before: Drawing) {
    past.current = [...past.current.slice(-59), before];
    future.current = [];
  }
  function commit(d: Drawing, semantic = true) {
    record(doc);
    setDoc(semantic && d.source ? { ...d, stale: true } : d);
    setError('');
  }
  function undo(redo = false) {
    const [stack, other] = redo
      ? [future.current, past.current]
      : [past.current, future.current];
    const prev = stack.pop();
    if (!prev) return;
    other.push(doc);
    clear();
    setDoc(prev);
    setDraft(prev.source ?? '');
    setContext(prev.context ?? sampleContext);
  }
  function snapshot() {
    return { format, version: 1, ...doc };
  }
  useImperativeHandle(ref, () => ({
    hasProcessBindings: () => doc.nodes.some(n => !!n.targetProcessId),
    resetProject: () => replace(blank),
    fitToView: () => fit(doc),
    exportProjectSnapshot: snapshot,
    prepareProjectSnapshot(data) {
      if (data.version !== 1) throw Error('Invalid IOD snapshot version.');
      const next = parseDrawing(JSON.stringify(data));
      return () => replace(next);
    },
    preview(incoming: Drawing) {
      clear();
      commit(incoming, false);
      setDraft(incoming.source ?? '');
      setContext(incoming.context ?? '{}');
      setPanel(false);
      const rect = svg.current?.getBoundingClientRect();
      if (isActiveRef.current && rect?.width && rect?.height) {
        requestAnimationFrame(() => fit(incoming));
      } else {
        pendingFit.current = incoming;
      }
    },
    importJsonText(text) {
      try {
        replace(parseDrawing(text));
      } catch (e) {
        setError(description(e));
        throw e;
      }
    },
  }));
  function changeNode(patch: Partial<Node>, semantic = true) {
    commit({ ...doc, nodes: update(doc.nodes, selected, patch) }, semantic);
  }
  function changeEdge(patch: Partial<Flow>, semantic = true) {
    commit({ ...doc, flows: update(doc.flows, selected, patch) }, semantic);
  }
  function remove() {
    if (!node && !edge) return;
    commit(
      {
        ...doc,
        nodes: doc.nodes.filter((n) => n.id !== selected),
        flows: doc.flows.filter(
          (f) => ![f.id, f.from, f.to].includes(selected),
        ),
      },
      node?.kind !== 'Note',
    );
    clear();
  }
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (dialog.current?.open || isEditableKeyboardTarget(e.target)) return;
    if (e.key === 'Escape') clear();
    if (e.key === 'Delete') remove();
    if (
      (e.ctrlKey || e.metaKey) &&
      ['z', 'y'].includes(e.key.toLowerCase())
    ) {
      e.preventDefault();
      undo(e.shiftKey || e.key.toLowerCase() === 'y');
    }
  };
  useEffect(() => {
    if (!isActive || editing) return;
    const key = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [isActive, editing]);
  function generate() {
    try {
      const model = JSON.parse(context || '{}');
      const local = { ...model.definitions, ...definitions };
      const available = library?.processes.filter(p => !p.scope && iodCompatible(p)) ?? [];
      const external = Object.fromEntries(available.filter(p => p.name && !Object.hasOwn(local, p.name))
        .map(p => [p.name, { kind: 'SD', source: p.expression, context: p.context }]));
      const input = Object.keys(external).length
        ? JSON.stringify({ ...model, definitions: { ...external, ...model.definitions } }) : context;
      const generated = generateIOD(draft, input, definitions,
        library && iodBinder(library, draft, undefined, local, doc));
      const next = arrange(generated);
      clear();
      commit(next, false);
      setPanel(false);
      requestAnimationFrame(() => fit(next));
    } catch (e) {
      setError(
        'Cannot display as an Interaction Overview Diagram — ' + description(e),
      );
    }
  }
  function currentSD() {
    const sd = currentSequence?.();
    if (!isValidLayoutModel(sd)) throw Error('Open a Sequence Diagram first.');
    return structuredClone(sd) as SequenceLayoutModel;
  }
  function addDefinition() {
    try {
      const model = currentSD(),
        key = definition.trim() || model.diagramId;
      if (
        !/^[\p{L}_][\p{L}\d_]*$/u.test(key) ||
        Object.hasOwn(definitions, key)
      )
        throw Error('Choose a unique interaction identifier.');
      commit(
        {
          ...doc,
          definitions: {
            ...definitions,
            [key]: { ...model, diagramId: key, title: key },
          },
        },
        false,
      );
      setDefinition('');
    } catch (e) {
      setError(description(e));
    }
  }
  function saveSvg() {
    const copy = svg.current!.cloneNode(true) as SVGSVGElement;
    copy.querySelectorAll('[data-editor]').forEach((n) => n.remove());
    copy.querySelector('[data-world]')?.removeAttribute('transform');
    copy.setAttribute(
      'viewBox',
      [frame.x - 4, frame.y - 4, frame.width + 8, frame.height + 8].join(' '),
    );
    copy.setAttribute('width', String(frame.width + 8));
    copy.setAttribute('height', String(frame.height + 8));
    downloadFile(
      'interaction-overview.svg',
      new XMLSerializer().serializeToString(copy),
      'image/svg+xml',
    );
  }
  function screen(e: { clientX: number; clientY: number }) {
    const r = svg.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function world(e: { clientX: number; clientY: number }) {
    const p = screen(e);
    return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale };
  }
  function begin(
    e: PointerEvent,
    mode: NonNullable<typeof drag.current>['mode'],
    id = '',
    index = 0,
  ) {
    e.stopPropagation();
    if (e.button !== 0) return;
    drag.current = {
      mode,
      id,
      index,
      start: screen(e),
      before: doc,
      origin: view,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function place(e: PointerEvent) {
    if (e.button !== 0) return;
    if (tool === 'Pan' || tool === 'Select') {
      select('');
      begin(e, 'pan');
      return;
    }
    if (tool === 'Control Flow') {
      setSource('');
      return;
    }
    try {
      const id = crypto.randomUUID();
      const inline = tool === 'Inline Interaction' ? currentSD() : undefined;
      const key = Object.keys(definitions)[0];
      const n: Node = {
        ...world(e),
        id,
        kind: tool,
        label: inline?.title ?? inline?.diagramId ?? '',
        inline,
      };
      if (tool === 'Interaction Use') {
        n.target = key;
        n.label = key ?? 'Interaction';
      }
      if (tool === 'Note') n.label = 'Note';
      commit({ ...doc, nodes: [...doc.nodes, n] }, tool !== 'Note');
      select(id);
      setTool('Select');
    } catch (e) {
      setError(description(e));
    }
  }
  function choose(e: PointerEvent, n: Node) {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (tool === 'Pan') {
      begin(e, 'pan');
      return;
    }
    select(n.id);
    if (tool === 'Control Flow') {
      if (n.kind === 'Note') return;
      if (!source) setSource(n.id);
      else if (source !== n.id) {
        const id = crypto.randomUUID();
        commit({
          ...doc,
          flows: [...doc.flows, { id, from: source, to: n.id, label: '' }],
        });
        setSource('');
        select(id);
      }
    } else if (tool === 'Select') begin(e, 'move', n.id);
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = screen(e),
      dx = p.x - d.start.x,
      dy = p.y - d.start.y;
    if (d.mode === 'pan') {
      setView(translateViewport(d.origin, dx, dy));
      return;
    }
    if (d.mode === 'bend') {
      const via = [...(d.before.flows.find((f) => f.id === d.id)?.via ?? [])];
      via[d.index] = world(e);
      setDoc({ ...d.before, flows: update(d.before.flows, d.id, { via }) });
      return;
    }
    const n = d.before.nodes.find((n) => n.id === d.id)!;
    const [w, h] = dimensions(n);
    const patch =
      d.mode === 'move'
        ? { x: n.x + dx / view.scale, y: n.y + dy / view.scale }
        : {
            width: Math.max(128, w + (2 * dx) / view.scale),
            height: Math.max(58, h + (2 * dy) / view.scale),
          };
    setDoc({ ...d.before, nodes: update(d.before.nodes, d.id, patch) });
  }
  function end(cancel = false) {
    const d = drag.current;
    drag.current = null;
    if (!d || d.mode === 'pan' || doc === d.before) return;
    if (cancel) setDoc(d.before);
    else {
      record(d.before);
      setDoc({ ...doc });
    }
  }
  function zoom(factor: number, anchor?: Point) {
    const r = svg.current!.getBoundingClientRect();
    setView((v) =>
      zoomViewportAt(
        v,
        anchor ?? { x: r.width / 2, y: r.height / 2 },
        factor,
        limits,
      ),
    );
  }
  function openShared(n: Node) {
    const record = library && linkedProcess(library, n);
    if (!record) return;
    select(n.id);
    setProcessName(record.name ?? '');
    setExpression(String(record.expression));
    setSaveError('');
    dialog.current?.showModal();
  }
  function open(n: Node) {
    if (!target(n) && n.targetProcessId && library && linkedProcess(library, n))
      return openShared(n);
    if (target(n)) {
      setEditing(n.id);
      setPanel(false);
    } else if (n.kind === 'Interaction Use')
      setError('Choose a target or register a Sequence Diagram first.');
  }
  function applySD(model: SequenceLayoutModel) {
    if (!editNode) return;
    const previous = target(editNode);
    if (!previous) return;
    const original = editNode.inline ?? definitions[editNode.target!];
    if (!original.interactionDefinitions) {
      delete model.interactionDefinitions;
      if (model.navigation) model.navigation.localLayouts = {};
    }
    const changed = sequenceBehavior(previous) !== sequenceBehavior(model);
    if (changed && model.meta)
      model.meta = { ...model.meta, sourceStale: true };
    if (editNode.target)
      commit(
        { ...doc, definitions: { ...definitions, [editNode.target]: model } },
        changed,
      );
    else
      commit(
        { ...doc, nodes: update(doc.nodes, editing, { inline: model }) },
        changed,
      );
    setEditing('');
  }
  return (
    <section className="iod">
      <dialog ref={dialog} aria-label="Shared process definition">
        <h3>Shared process definition</h3>
        <p>{process?.id}</p>
        <label>Name <input value={processName} onChange={e => setProcessName(e.target.value)} /></label>
        <label>Process expression <textarea rows={6} cols={48} value={expression}
          onChange={e => setExpression(e.target.value)} /></label>
        {saveError && <p role="alert">{saveError}</p>}
        <button disabled={!process} onClick={() => {
          if (!process || !shared) return;
          try {
            shared.onChange(saveSharedProcess(shared.library, { ...process, name: processName.trim(), expression }));
            dialog.current?.close();
          } catch (error) { setSaveError(description(error)); }
        }}>Save shared process and return</button>
        <button onClick={() => dialog.current?.close()}>Return to overview</button>
      </dialog>
      <nav aria-label="IOD tools">
        <button
          className="iod-primary"
          disabled={!ready}
          onClick={() => {
            setError('');
            setPanel(!panel);
          }}
        >
          Process Algebra
        </button>
        {(
          ['Select', 'Pan', ...Object.keys(sizes), 'Control Flow'] as Tool[]
        ).map((t) => (
          <button
            key={t}
            aria-pressed={tool === t}
            onClick={() => {
              setSource('');
              setTool(t);
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      <nav>
        <button
          onClick={() => {
            clear();
            commit(blank, false);
            setDraft('');
            setContext(sampleContext);
            fit(blank);
          }}
        >
          New IOD
        </button>
        <button disabled={!past.current.length} onClick={() => undo()}>
          Undo
        </button>
        <button disabled={!future.current.length} onClick={() => undo(true)}>
          Redo
        </button>
        <button disabled={!selected} onClick={remove}>
          Delete
        </button>
        <button
          disabled={!ready || !doc.nodes.length}
          onClick={() => {
            const d = arrange(doc);
            commit(d, false);
            fit(d);
          }}
        >
          Auto Layout
        </button>
        <button onClick={() => zoom(0.8)}>−</button>
        {Math.round(view.scale * 100)}%
        <button onClick={() => zoom(1.25)}>+</button>
        <button onClick={() => fit(doc)}>Fit to View</button>
        <button
          data-save-json
          disabled={!!editing}
          onClick={() =>
            downloadFile(
              'interaction-overview.json',
              JSON.stringify(snapshot(), null, 2),
              'application/json',
            )
          }
        >
          Save JSON
        </button>
        <button disabled={!ready} onClick={saveSvg}>
          Export SVG
        </button>
        {doc.stale && <strong role="status">Source outdated</strong>}
      </nav>
      <div className="iod-body">
        {panel && (
          <aside className="iod-pa">
            <label>
              Examples
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    setDraft(sampleSource(e.target.value));
                    setContext(sampleContext);
                    setError('');
                  }
                }}
              >
                <option value="">Choose example…</option>
                {Object.entries(examples).map(([k, v]) => (
                  <option key={k} value={v}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Process Algebra
              <textarea
                rows={9}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            <label>
              SD context (JSON)
              <textarea
                rows={7}
                value={context}
                onChange={(e) => setContext(e.target.value)}
              />
            </label>
            <button
              onClick={() => {
                try {
                  const sd = currentSD();
                  if (!sd.meta?.source || sd.meta.sourceStale)
                    throw Error(
                      'Current SD has no up-to-date Process Algebra source.',
                    );
                  setDraft(sd.meta.source);
                  setContext(JSON.stringify(sd.meta.context ?? {}, null, 2));
                  setError('');
                } catch (e) {
                  setError(description(e));
                }
              }}
            >
              Load PA from Sequence tab
            </button>
            <button className="iod-primary" onClick={generate}>
              Display as Interaction Overview Diagram
            </button>
            <small>
              Replaces the canvas. Undo restores it. Use System as the entry
              equation and one named definition per line.
            </small>
          </aside>
        )}
        <svg
          className="iod-paper"
          aria-label="Interaction Overview canvas"
          ref={svg}
          onWheel={(e) => zoom(e.deltaY > 0 ? 0.9 : 1.1, screen(e))}
          onPointerDown={place}
          onPointerMove={move}
          onPointerUp={() => end()}
          onPointerCancel={() => end(true)}
          onLostPointerCapture={() => end()}
        >
          <defs>
            <marker
              id="iod-tip"
              orient="auto"
              refX="9"
              refY="5"
              markerWidth="10"
              markerHeight="10"
            >
              <path d="M1 1 L9 5 L1 9" fill="none" stroke="#17283c" />
            </marker>
          </defs>
          <g
            data-world=""
            transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
            fontFamily="Arial, sans-serif"
            fontSize={14}
            fill="#17283c"
          >
            <rect {...frame} fill="white" stroke="#17283c" strokeWidth="1.6" />
            <g transform={`translate(${frame.x} ${frame.y})`}>
              <path d="M0 32 H46 L57 21 V0" fill="none" stroke="#17283c" />
              <text x="11" y="21" fontWeight="bold">
                sd
              </text>
              <text x="70" y="21">
                {doc.name || 'Interaction Overview'}
              </text>
            </g>
            {ready &&
              doc.flows.map((f) => {
                const pts = route(f, boxes);
                const points = pts.map((p) => p.x + ',' + p.y).join(' ');
                const i = Math.floor(pts.length / 2),
                  mid = {
                    x: (pts[i - 1].x + pts[i].x) / 2,
                    y: (pts[i - 1].y + pts[i].y) / 2,
                  };
                return (
                  <g
                    key={f.id}
                    data-flow={f.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      select(f.id);
                      setSource('');
                    }}
                    onDoubleClick={(e) => {
                      const via = [...(f.via ?? []), world(e)];
                      commit(
                        { ...doc, flows: update(doc.flows, f.id, { via }) },
                        false,
                      );
                    }}
                  >
                    <polyline
                      points={points}
                      fill="none"
                      stroke="#17283c"
                      strokeWidth={1.5}
                      markerEnd="url(#iod-tip)"
                    />
                    <polyline
                      data-editor=""
                      points={points}
                      fill="none"
                      stroke={selected === f.id ? '#007ba333' : 'transparent'}
                      strokeWidth={14}
                    />
                    <text
                      x={mid.x + 6}
                      y={mid.y - 6}
                      paintOrder="stroke"
                      stroke="white"
                      strokeWidth={4}
                    >
                      {f.label
                        ? f.label.startsWith('[')
                          ? f.label
                          : '[' + f.label + ']'
                        : ''}
                    </text>
                    {selected === f.id &&
                      (f.via?.length ? f.via : [mid]).map((p, j) => (
                        <circle
                          data-editor=""
                          key={j}
                          cx={p.x}
                          cy={p.y}
                          r={7}
                          fill="#057898"
                          onPointerDown={(e) => begin(e, 'bend', f.id, j)}
                        />
                      ))}
                  </g>
                );
              })}
            {ready &&
              doc.nodes.map((n) => {
                const [w, h] = dimensions(n),
                  sd = target(n),
                  shown = n.inlineSd || n.inline || n.expanded;
                const isFrame =
                  n.kind === 'Interaction Use' ||
                  n.kind === 'Inline SD' ||
                  n.kind === 'Inline Interaction';
                const title =
                  (n.target && n.target !== n.label
                    ? n.target + ' ' + n.label
                    : n.label) + (n.bindings ? '(' + n.bindings + ')' : '');
                return (
                  <g
                    key={n.id}
                    data-node={n.id}
                    transform={`translate(${n.x} ${n.y})`}
                    onPointerDown={(e) => choose(e, n)}
                    onDoubleClick={() => open(n)}
                    style={{ cursor: 'pointer' }}
                  >
                    {n.kind === 'Note' ? (
                      <>
                        <path
                          d={`M${-w / 2} ${-h / 2} H${w / 2 - 12} L${w / 2} ${-h / 2 + 12} V${h / 2} H${-w / 2} Z M${w / 2 - 12} ${-h / 2} v12 h12`}
                          stroke="#17283c"
                          fill="#fffbe6"
                        />
                        <text textAnchor="middle" y={5}>
                          {n.label}
                        </text>
                      </>
                    ) : isFrame ? (
                      <>
                        <rect
                          x={-w / 2}
                          y={-h / 2}
                          width={w}
                          height={h}
                          stroke="#17283c"
                          fill="white"
                        />
                        <path
                          d={`M${-w / 2} ${-h / 2 + 24} h32 l10 -10 v-14`}
                          stroke="#17283c"
                          fill="none"
                        />
                        <text x={-w / 2 + 8} y={-h / 2 + 17} fontWeight="bold">
                          {shown ? 'sd' : 'ref'}
                        </text>
                        <text
                          textAnchor="middle"
                          x={shown ? 20 : 0}
                          y={shown ? -h / 2 + 17 : 11}
                          textLength={
                            title.length * 8 > w - 56 ? w - 56 : undefined
                          }
                          lengthAdjust="spacingAndGlyphs"
                        >
                          {title}
                        </text>
                        {shown && sd && (
                          <SequenceInset
                            model={sd}
                            width={w - 12}
                            height={h - 32}
                          />
                        )}
                      </>
                    ) : (
                      <>
                        <g
                          dangerouslySetInnerHTML={{
                            __html: activity().PrettyAD.symbols.drawNode({
                              kind: box(n).type,
                              id: 'iod-control',
                              x: 0,
                              y: 0,
                              w,
                              h,
                              label: '',
                            }),
                          }}
                        />
                        <text textAnchor="middle" y={h / 2 + 18}>
                          {n.label}
                        </text>
                      </>
                    )}
                    {(selected === n.id || source === n.id) && (
                      <g data-editor="">
                        <rect
                          x={-w / 2 - 4}
                          y={-h / 2 - 4}
                          width={w + 8}
                          height={h + 8}
                          stroke="#007ba3"
                          strokeWidth={2}
                          fill="none"
                          pointerEvents="none"
                        />
                        {isFrame && (
                          <rect
                            x={w / 2 - 6}
                            y={h / 2 - 6}
                            width={14}
                            height={14}
                            fill="#007ba3"
                            style={{ cursor: 'nwse-resize' }}
                            onPointerDown={(e) => begin(e, 'resize', n.id)}
                          />
                        )}
                      </g>
                    )}
                  </g>
                );
              })}
          </g>
        </svg>
        <aside className="iod-props">
          <label>
            Diagram name
            <input
              value={doc.name ?? ''}
              placeholder="Interaction Overview"
              onChange={(e) => commit({ ...doc, name: e.target.value })}
            />
          </label>
          <strong>{node?.kind ?? (edge ? 'Control Flow' : 'Selection')}</strong>
          <label>
            {edge ? 'Guard' : 'Label'}
            <input
              disabled={!node && !edge}
              value={node?.label ?? edge?.label ?? ''}
              onChange={(e) =>
                node
                  ? changeNode(
                      { label: e.target.value },
                      !node.target && node.kind !== 'Note',
                    )
                  : changeEdge({ label: e.target.value })
              }
            />
          </label>
          {edge && (
            <>
              {(['from', 'to'] as const).map((side) => (
                <label key={side}>
                  {side}
                  <select
                    value={edge[side]}
                    onChange={(e) => changeEdge({ [side]: e.target.value })}
                  >
                    {doc.nodes
                      .filter((n) => n.kind !== 'Note')
                      .map((n) => (
                        <option
                          key={n.id}
                          disabled={
                            edge[side === 'from' ? 'to' : 'from'] === n.id
                          }
                          value={n.id}
                        >
                          {n.label || n.kind} · {n.id.slice(0, 5)}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
              <button onClick={() => changeEdge({ via: undefined }, false)}>
                Reset route
              </button>
              <small>
                Drag the blue handle. Double-click an edge to add a waypoint.
              </small>
            </>
          )}
          {node?.kind === 'Interaction Use' && (
            <>
              {library && <>
                <label>Process Library
                  <select aria-label="Linked process" value={node.targetProcessId ?? ''}
                    onChange={e => changeNode(selectProcess(node, library.processes.find(p => p.id === e.target.value)))}>
                    <option value="">No shared process</option>
                    {node.targetProcessId && !process && <option value={node.targetProcessId}>Unresolved ({node.targetProcessId})</option>}
                    {library.processes.filter(iodCompatible).map(p =>
                      <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
                  </select>
                </label>
                <button disabled={!process} onClick={() => openShared(node)}>Open shared process</button>
              </>}
              <label>
                Target
                <select
                  value={node.target ?? ''}
                  onChange={(e) =>
                    changeNode({
                      target: e.target.value,
                      targetProcessId: undefined,
                      referenceId: undefined,
                      label: e.target.value,
                      expanded: false,
                      width: undefined,
                      height: undefined,
                    })
                  }
                >
                  <option disabled value="">
                    Choose definition…
                  </option>
                  {Object.keys(definitions).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Arguments
                <input
                  value={node.bindings ?? ''}
                  onChange={(e) => changeNode({ bindings: e.target.value })}
                />
              </label>
              <button
                disabled={!node.target}
                onClick={() => {
                  const next = {
                    ...doc,
                    nodes: update(doc.nodes, node.id, {
                      expanded: !node.expanded,
                    }),
                  };
                  commit(next, false);
                }}
              >
                {node.expanded ? 'Collapse' : 'Expand'}
              </button>
            </>
          )}
          {inlineNode && (
            <>
              <FileButton
                label="Import Inline SD"
                onFile={(file) => {
                  const id = inlineNode.id;
                  file
                    .text()
                    .then((text) => {
                      const parsed = JSON.parse(text);
                      let importedLibrary;
                      if (parsed.model?.processId && shared) {
                        if (!parsed.model.library)
                          parsed.model.library = shared.library;
                        else if (
                          !collections.some((key) => shared.library[key].length)
                        )
                          importedLibrary = readLibrary(parsed.model.library);
                      }
                      const model = parseInlineSequence(JSON.stringify(parsed));
                      updateInline(id, model);
                      if (importedLibrary) shared?.onChange(importedLibrary);
                      setError('');
                    })
                    .catch((err) => setError(String(err)));
                }}
              />
              <button
                disabled={!inlineNode.inlineSd}
                onClick={() => setEditing(inlineNode.id)}
              >
                Edit Inline SD
              </button>
            </>
          )}
          {node && !inlineNode && target(node) && (
            <button onClick={() => open(node)}>Edit interaction</button>
          )}
          <hr />
          <strong>Interaction definitions</strong>
          <label>
            Definition ID
            <input
              placeholder="e.g. ValidateOrder"
              value={definition}
              onChange={(e) => setDefinition(e.target.value)}
            />
          </label>
          <button onClick={addDefinition}>Register current SD</button>
          <small>
            Register a copy of the Sequence tab for reuse. Inline Interaction
            places a copy directly on the canvas.
          </small>
        </aside>
      </div>
      <footer role={error ? 'alert' : 'status'}>
        {error ||
          (tool === 'Select' && problems.length
            ? `${problems.length} structure issue(s): ${problems[0]}`
            : '') ||
          (tool === 'Control Flow'
            ? source
              ? 'Choose destination'
              : 'Choose source'
            : tool === 'Select'
              ? 'Drag nodes to move. Double-click an interaction to open it. Drag the background to pan.'
              : 'Selected tool: ' + tool)}
      </footer>
      {editNode?.inlineSd && isActive && (
        <div
          className="iod-inline-editor"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 10,
            background: 'white',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <header className="toolbar">
            <strong>Inline SD: {editNode.label || editNode.id}</strong>
            <button onClick={() => setEditing('')}>Return to IOD</button>
          </header>
          <SequenceWorkspace
            key={editNode.id}
            isActive={isActive}
            inlineModel={editNode.inlineSd}
            onInlineChange={(model) => updateInline(editNode.id, model)}
          />
        </div>
      )}
      {editNode && !editNode.inlineSd && target(editNode) && (
        <SequenceDetail
          model={target(editNode)!}
          active={isActive}
          apply={applySD}
          cancel={() => setEditing('')}
        />
      )}
    </section>
  );
}
