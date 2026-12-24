/**
 * Shared IBD editor (IBD task, Groups Q / T / L) on the canonical structure library.
 *
 * The diagram is generated: generateIbd(toIbdModel(lib), contextView(ibdContext)). Structural edits go
 * through the canonical APIs (src/ibd/canonical.ts) and the shared StructureProvider history, so the
 * BDD and every view of a type see them; view edits are stored on the ibdContexts entry.
 */
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import * as B from '../../bdd/integration.mjs';
import { fitViewport, screenToWorld, zoomAt, type Viewport } from '../../editor/geometry';
import {
  addConnector,
  addFlowProperty,
  addItemFlow,
  addPort,
  addProperty,
  contextView,
  createView,
  deletePort,
  reconnectEnd,
  removeConnector,
  removeItemFlow,
  removeRole,
  renameDeclaration,
  saveView,
  setDefaultValue,
  setMultiplicity,
  setPortKind,
  splitConnectorId,
  toIbdModel,
  updateConnector,
  updateFeature,
  updateItemFlow,
  wouldContainItself,
} from '../../ibd/canonical';
import {
  commonContainer,
  containerType,
  dragBend,
  hideInView,
  movePart,
  movePort,
  moveLabel,
  pinLayout,
  resizePart,
  setBends,
  setCompartment,
  setExpanded,
  setPortSide,
  showInView,
} from '../../ibd/derived/edits';
import { effectiveFeatureLines, generateIbd, sceneCounts } from '../../ibd/derived/generate';
import { exportIbdSvg, IbdSceneDrawing, sceneBounds, type IbdElementKind } from '../../ibd/derived/IbdSceneDrawing';
import { effectiveFlows, impactOf, multiplicityText, nameOf, parseMultiplicity, qualifiedName, typeLabel, usagesOf, type Impact } from '../../ibd/derived/queries';
import type { FlowDirection, Id, IbdModel, PortKind, PropertyKind } from '../../ibd/derived/types';
import { keyPath, PART_COMPARTMENTS, PORT_COMPARTMENTS, PORT_SIDES, withoutGeometry, type CompartmentKind, type IbdView, type PortSide } from '../../ibd/derived/view';
import { downloadFile } from '../../shared/download';
import type { Point } from '../../types/graph';
import { removeNote } from '../../ibd/declarations';
import { AssociationEndSelect, BindingPanel, BoundReferenceForm, ConnectorPropertyPanel, DirectedFeatures, LegacyPanel, NoteForm, NotePanel, SpecificTypePanel, TypeDetails } from './IbdPanels';
import { StructureContext } from './structureContext';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lib = Record<string, any>;
type Mode = 'select' | 'part' | 'reference' | 'value' | 'connector' | 'reconnect';
const TOOLS: Array<[Mode, string, string]> = [
  ['select', 'Select', '選取'],
  ['part', 'Add Part', '新增 Part'],
  ['reference', 'Add Reference', '新增 Reference'],
  ['value', 'Add Value', '新增 Value'],
  ['connector', 'Add Connector', '新增 Connector'],
];
/** Classifiers an item flow can convey. */
const CONVEYABLE = ['block', 'valueType', 'primitiveType', 'dataType', 'enumeration', 'signal'];
const byId = (list: any[] | undefined, id: unknown) => (list ?? []).find((x) => x.id === id);

function localPoint(el: Element, event: { clientX: number; clientY: number }): Point {
  const r = el.getBoundingClientRect();
  return { x: event.clientX - r.left, y: event.clientY - r.top };
}

function Field({ label, zh, children }: { label: string; zh?: string; children: ReactNode }) {
  return (
    <label className="ibd-field">
      <span>{label}{zh && <span className="ibd-zh">（{zh}）</span>}</span>
      {children}
    </label>
  );
}

function Btn({ label, zh, onClick, disabled, pressed, danger }: { label: string; zh?: string; onClick: () => void; disabled?: boolean; pressed?: boolean; danger?: boolean }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} disabled={disabled} aria-pressed={pressed} className={danger ? 'ibd-danger' : undefined}>
      {label}{zh && <span className="ibd-zh">（{zh}）</span>}
    </button>
  );
}

/** A text field committed on blur / Enter (names cannot be empty in the library). */
function CommitInput({ label, value, onCommit, placeholder }: { label: string; value: string; onCommit: (v: string) => void; placeholder?: string }) {
  return (
    <input aria-label={label} key={value} defaultValue={value} placeholder={placeholder}
      onBlur={(e) => e.target.value !== value && onCommit(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}

interface Gesture {
  pointerId: number;
  start: Point;
  view: Viewport;
  base: IbdView;
  baseScene?: ReturnType<typeof generateIbd>;
  next?: IbdView;
  target?: { kind: IbdElementKind; key: string; origin: Point };
  moved: boolean;
}

export function SharedIbdEditor({ isActive, fitRef }: { isActive: boolean; fitRef?: { current: (() => boolean) | null } }) {
  const ctx = useContext(StructureContext)!;
  const lib = ctx.lib as Lib;
  const [chosen, setChosen] = useState('');
  const [subject, setSubject] = useState('');
  const [viewport, setViewport] = useState<Viewport>({ x: 24, y: 24, scale: 1 });
  const [mode, setMode] = useState<Mode>('select');
  const [selected, setSelected] = useState<{ kind: IbdElementKind; key: string } | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [reconnect, setReconnect] = useState<{ key: string; end: 0 | 1 } | null>(null);
  const [newPartType, setNewPartType] = useState('');
  const [pending, setPending] = useState<{ title: string; impact: Impact; apply: () => void } | null>(null);
  const [preview, setPreview] = useState<IbdView | null>(null);
  const [notice, setNoticeState] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  /** Plain notices are status messages; failures use `fail` so they are announced as alerts. */
  const setNotice = (text: string) => setNoticeState({ text, error: false });
  const fail = (text: string) => setNoticeState({ text, error: true });
  const canvas = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const fitPending = useRef(true);

  const context = byId(lib.ibdContexts, chosen) ?? lib.ibdContexts?.[0];
  const model: IbdModel = useMemo(() => toIbdModel(lib), [lib]);
  const storedView = useMemo(() => (context ? contextView(context) : null), [context]);
  const view = preview && preview.id === context?.id ? preview : storedView;
  const scene = useMemo(() => (view ? generateIbd(model, view) : null), [model, view]);
  const blocks = (lib.definitions ?? []).filter((d: any) => d.kind === 'block');
  const block = byId(lib.definitions, subject) ?? byId(lib.definitions, context?.subjectId) ?? blocks[0];

  /** Runs a canonical edit through the shared history; a rejected edit leaves everything unchanged. */
  const run = (change: (l: Lib) => Lib, message = ''): boolean => {
    try {
      ctx.update(change);
      setNotice(message);
      return true;
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
      return false;
    }
  };
  const changeView = (change: (v: IbdView) => IbdView, message = '') => view && run((l) => saveView(l, change(view)), message);

  const fitToView = useCallback(() => {
    const el = canvas.current;
    if (!el || !scene || !isActive) return false;
    const { width, height } = el.getBoundingClientRect();
    if (!width || !height) return false;
    setViewport(fitViewport([sceneBounds(scene)], width, height, 30));
    return true;
  }, [isActive, scene]);
  if (fitRef) fitRef.current = fitToView;
  // "Open internal structure" in the BDD names the IBD to show.
  useEffect(() => { if (ctx.ibdRequest) { setChosen(ctx.ibdRequest.contextId); setSelected(null); setNoticeState({ text: '', error: false }); } }, [ctx.ibdRequest]);
  // Fit once when the context or tab opens (this effect must run before the one that fits), not on every edit.
  useEffect(() => { fitPending.current = true; }, [context?.id, isActive]);
  useEffect(() => { if (fitPending.current && fitToView()) fitPending.current = false; }, [fitToView]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !isActive) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (gesture.current) return;
      setViewport((cur) => zoomAt(cur, localPoint(el, event), event.deltaY < 0 ? 1.12 : 1 / 1.12));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isActive, scene !== null]);

  const pickMode = (next: Mode) => {
    setMode(next);
    setSource(null);
    setReconnect(null);
  };

  const part = selected?.kind === 'part' && scene ? scene.parts.find((p) => p.key === selected.key) : undefined;
  const portOcc = selected?.kind === 'port' && scene ? scene.ports.find((p) => p.key === selected.key) : undefined;
  const conn = selected?.kind === 'connector' && scene ? scene.connectors.find((c) => c.key === selected.key) : undefined;
  const noteSel = selected?.kind === 'note' && scene ? scene.notes.find((n) => n.id === selected.key) : undefined;
  const panel = { lib, model, run };
  const flowSel = selected?.kind === 'flow' && scene ? scene.connectors.flatMap((c) => c.flows.map((f) => ({ c, f }))).find(({ f }) => f.key === selected.key) : undefined;

  const ask = (title: string, ids: Id[], apply: (l: Lib) => Lib) => {
    setPending({
      title,
      impact: impactOf(model, ids),
      apply: () => {
        if (run(apply, `${title} — done.（已完成）`)) setSelected(null);
        setPending(null);
      },
    });
  };
  const requestDelete = () => {
    if (noteSel) ask('Delete note（刪除註解）', [noteSel.id], (l) => removeNote(l, noteSel.id));
    else if (part) ask(`Remove role ${part.label}（移除此 role）`, [part.property.id], (l) => removeRole(l, part.property.id));
    else if (portOcc) ask(`Delete port declaration ${portOcc.port.name}（刪除 port 宣告）`, [portOcc.port.id], (l) => deletePort(l, portOcc.port.id));
    else if (conn) ask(`Delete connector ${conn.label || conn.connector.id}（刪除 connector）`, [conn.connector.id], (l) => removeConnector(l, conn.connector.id));
    else if (flowSel) ask(`Delete item flow ${flowSel.f.label}`, [flowSel.f.flow.id], (l) => removeItemFlow(l, flowSel.f.flow.id));
  };

  useEffect(() => {
    if (!isActive) return;
    const onKey = (event: KeyboardEvent) => {
      const t = event.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      if (event.key === 'Escape') {
        setPending(null);
        setSelected(null);
        pickMode('select');
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selected && mode === 'select') {
        event.preventDefault();
        requestDelete();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ----------------------------------------------------------------------------------------------
  // Canvas
  // ----------------------------------------------------------------------------------------------
  const containerAt = (point: Point) =>
    scene?.parts
      .filter((p) => p.expanded && point.x >= p.box.x && point.x <= p.box.x + p.box.width && point.y >= p.box.y && point.y <= p.box.y + p.box.height)
      .sort((a, b) => b.depth - a.depth)[0]?.key ?? '';

  function addPropertyAt(kind: PropertyKind, point: Point) {
    if (!view || !scene) return;
    const container = containerAt(point);
    const ownerId = containerType(model, view, container);
    if (!ownerId) return fail('That part has no type.（此 part 沒有型別）');
    const typeId = kind === 'value'
      ? (newPartType && !['block', 'actor'].includes(byId(lib.definitions, newPartType)?.kind) ? newPartType : lib.definitions.find((d: any) => ['valueType', 'primitiveType', 'dataType'].includes(d.kind))?.id)
      : (newPartType && ['block', 'actor'].includes(byId(lib.definitions, newPartType)?.kind)
        ? newPartType
        // Default: the first block that does not make the owner contain itself (a reference may point anywhere).
        : blocks.find((d: any) => kind === 'reference' ? d.id !== ownerId : !wouldContainItself(lib, ownerId, d.id))?.id);
    if (!typeId) return fail('Choose a part type first (a block cannot contain itself).（請先選擇 part 型別）');
    const prefix = kind === 'value' ? 'value' : kind === 'reference' ? 'ref' : 'part';
    const name = `${prefix}${model.properties.filter((p) => p.ownerId === ownerId).length + 1}`;
    let key = '';
    const ok = run((l) => {
      const made = addProperty(l, ownerId, kind, name, typeId);
      key = [...keyPath(container), made.id].join('/');
      const v = contextView(byId(made.lib.ibdContexts, view.id));
      return saveView(made.lib, movePart(v, generateIbd(toIbdModel(made.lib), v), key, point));
    }, `Added ${kind} ${name}.（已新增）`);
    if (ok) setSelected({ kind: 'part', key });
    pickMode('select');
  }

  function onCanvasDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || gesture.current || !view) return;
    const point = screenToWorld(viewport, localPoint(event.currentTarget, event));
    if (mode === 'part' || mode === 'reference' || mode === 'value') return addPropertyAt(mode, point);
    if (mode !== 'select') return setSource(null);
    setSelected(null);
    gesture.current = { pointerId: event.pointerId, start: localPoint(event.currentTarget, event), view: viewport, base: view, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onElement(kind: IbdElementKind, key: string, event?: PointerEvent<SVGGElement>) {
    if ((event && event.button !== 0) || gesture.current || !scene || !view) return;
    if (mode === 'part' || mode === 'reference' || mode === 'value') return;
    event?.stopPropagation();
    if ((kind === 'label' || kind === 'property') && mode !== 'select') return;
    if (mode === 'connector') {
      if (kind !== 'part' && kind !== 'port') return;
      if (!source) {
        setSource(key);
        setNotice('Choose the other end.（請選另一端）');
        return;
      }
      const container = commonContainer(scene, source, key);
      const ownerId = containerType(model, view, container);
      const skip = keyPath(container).length;
      if (!ownerId) return fail('The containing part has no type.（所在 part 沒有型別）');
      let made = '';
      if (run((l) => {
        const r = addConnector(l, ownerId, keyPath(source).slice(skip), keyPath(key).slice(skip), view.id);
        made = r.id;
        return r.lib;
      }, 'Connector added.（已新增 connector）')) setSelected({ kind: 'connector', key: `${container}#${made}` });
      pickMode('select');
      return;
    }
    if (mode === 'reconnect' && reconnect) {
      if (kind !== 'part' && kind !== 'port') return;
      const occ = scene.connectors.find((c) => c.key === reconnect.key);
      if (!occ) return;
      const target = keyPath(key);
      if (target.slice(0, occ.prefix.length).join('/') !== occ.prefix.join('/') || target.length === occ.prefix.length) {
        return fail('The new end must be inside the same structure.（新端點必須在同一結構內）');
      }
      if (run((l) => reconnectEnd(l, occ.connector.id, reconnect.end, target.slice(occ.prefix.length)), 'End reconnected; the connector keeps its ID.（已重接，ID 不變）')) {
        setSelected({ kind: 'connector', key: reconnect.key });
      }
      pickMode('select');
      return;
    }
    setSelected({ kind: kind === 'resize' ? 'part' : kind === 'label' || kind === 'property' ? 'connector' : kind, key });
    setPending(null);
    if (!event || !canvas.current) return;
    const origin = kind === 'part'
      ? (() => { const b = scene.parts.find((p) => p.key === key)!.box; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()
      : kind === 'port' ? scene.ports.find((p) => p.key === key)!.point : { x: 0, y: 0 };
    gesture.current = { pointerId: event.pointerId, start: localPoint(canvas.current, event), view: viewport, base: view, baseScene: scene, target: { kind, key, origin }, moved: false };
    canvas.current.setPointerCapture?.(event.pointerId);
  }

  function onMove(event: PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const pt = localPoint(event.currentTarget, event);
    const dx = (pt.x - g.start.x) / g.view.scale;
    const dy = (pt.y - g.start.y) / g.view.scale;
    if (!g.moved && Math.hypot(dx, dy) < 3) return;
    g.moved = true;
    if (!g.target) return setViewport({ ...g.view, x: g.view.x + (pt.x - g.start.x), y: g.view.y + (pt.y - g.start.y) });
    const baseScene = g.baseScene ?? generateIbd(model, g.base);
    const next = g.target.kind === 'part'
      ? movePart(g.base, baseScene, g.target.key, { x: g.target.origin.x + dx, y: g.target.origin.y + dy })
      : g.target.kind === 'port'
        ? movePort(g.base, baseScene, g.target.key, { x: g.target.origin.x + dx, y: g.target.origin.y + dy })
        : g.target.kind === 'connector'
          ? dragBend(g.base, baseScene, g.target.key, screenToWorld(g.view, g.start), screenToWorld(g.view, pt))
          : g.target.kind === 'resize'
            ? (() => {
              const box = baseScene.parts.find((p) => p.key === g.target!.key)!.box;
              return resizePart(g.base, baseScene, g.target!.key, box.width + dx, box.height + dy);
            })()
            : (() => {
              const labelKey = g.target.kind === 'property' ? `${g.target.key}!property` : g.target.key;
              // Defaults as drawn before anything is moved.
              const old = g.base.labels[labelKey] ?? (g.target.kind === 'property' ? { dx: 0, dy: -64 } : { dx: 0, dy: 0 });
              return moveLabel(g.base, labelKey, old.dx + dx, old.dy + dy);
            })();
    g.next = next;
    setPreview(next);
  }

  function endGesture(event: PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    gesture.current = null;
    const next = g.next;
    setPreview(null);
    if (g.moved && g.target && next) run((l) => saveView(l, next));
  }

  // ----------------------------------------------------------------------------------------------
  // Inspector helpers
  // ----------------------------------------------------------------------------------------------
  const defs = (kinds: string[]) => (lib.definitions ?? []).filter((d: any) => kinds.includes(d.kind));
  const typeSelect = (label: string, kinds: string[], value: Id | null, onChange: (id: Id) => void) => (
    <select aria-label={label} value={value ?? ''} onChange={(e) => e.target.value && onChange(e.target.value)}>
      {!value && <option value="">(untyped)</option>}
      {defs(kinds).map((d: any) => <option key={d.id} value={d.id}>{qualifiedName(model, d.id)}</option>)}
      {value && !defs(kinds).some((d: any) => d.id === value) && <option value={value}>{typeLabel(model, value) || value}</option>}
    </select>
  );
  const multiplicityField = (id: Id, m: { lower: number; upper: number | '*' } | undefined, label: string) => (
    <Field label={label} zh="多重性">
      <CommitInput label={label} value={multiplicityText(m).replace(/^\[|\]$/g, '')} placeholder="1, 0..1, 1..*"
        onCommit={(text) => {
          const parsed = parseMultiplicity(text);
          if (!parsed) return setNotice('Use n, n..m or n..*.（格式：n、n..m、n..*）');
          run((l) => setMultiplicity(l, id, parsed));
        }} />
    </Field>
  );
  const usesList = (id: Id) => {
    const uses = usagesOf(model, id);
    return uses.length
      ? <ul className="ibd-list" aria-label="Interaction uses">{uses.map((u) => <li key={u.id}>{u.interactionId}{u.callSite ? ` @ ${u.callSite}` : ''} → {u.rolePath.map((r) => nameOf(model, r)).join('.')}{u.operationId ? `.${nameOf(model, u.operationId)}()` : ''} <span className="ibd-muted">declared on {qualifiedName(model, model.operations.find((o) => o.id === u.operationId)?.ownerId ?? '')}</span> <button type="button" aria-label={`Remove use ${u.id}`} onClick={() => run((l) => B.removeInteractionBinding(l, u.id), 'Use removed; the declarations stay.（只移除使用，宣告保留）')}>✕</button></li>)}</ul>
      : <p className="ibd-muted">No interaction uses.（沒有互動使用）</p>;
  };
  const compartments = (key: string, kinds: CompartmentKind[] = PART_COMPARTMENTS) => view && (
    <fieldset className="ibd-compartments">
      <legend>Compartments（區格）</legend>
      {kinds.map((c) => (
        <label key={c} className="ibd-check">
          <input type="checkbox" aria-label={`Show ${c}`} checked={(view.compartments[key] ?? []).includes(c)} onChange={(e) => changeView((v) => setCompartment(v, key, c, e.target.checked))} />
          {c}
        </label>
      ))}
    </fieldset>
  );

  const counts = scene ? sceneCounts(scene) : null;
  const hint = mode === 'part' || mode === 'reference' || mode === 'value'
    ? 'Click inside the frame (or an expanded part) to place it.（點擊放置）'
    : mode === 'connector' ? (source ? 'Choose the other part or port.（選另一端）' : 'Choose the first part or port.（選第一端）')
      : mode === 'reconnect' ? 'Choose the new part or port for this end.（選新端點）'
        : counts ? `${counts.parts} parts, ${counts.ports} port occurrences of ${counts.portDeclarations} declarations, ${counts.connectors} connectors, ${counts.itemFlows} item flows. Drag to move; Delete asks first.` : '';

  return (
    <section className="mns-editor ibd-shared" aria-label="Shared IBD workspace">
      <div className="mns-tools toolbar">
        <Field label="Context block" zh="情境 block">
          <select aria-label="Context block" value={block?.id ?? ''} onChange={(e) => setSubject(e.target.value)}>
            {blocks.map((d: any) => <option key={d.id} value={d.id}>{qualifiedName(model, d.id)}</option>)}
          </select>
        </Field>
        <button type="button" disabled={!block} onClick={() => {
          let made = '';
          if (run((l) => { const r = createView(l, block.id); made = r.id; return r.lib; }, `Generated the IBD of ${block.name}.（已產生）`)) {
            setChosen(made);
            setSelected(null);
          }
        }}>Generate shared IBD</button>
        <Field label="IBD view" zh="檢視">
          <select aria-label="IBD view" value={context?.id ?? ''} onChange={(e) => { setChosen(e.target.value); setSelected(null); }}>
            {(lib.ibdContexts ?? []).map((c: any) => <option key={c.id} value={c.id}>{byId(lib.definitions, c.subjectId)?.name}{c.name ? ` — ${c.name}` : ''}</option>)}
          </select>
        </Field>
        {TOOLS.map(([id, label, zh]) => <Btn key={id} label={label} zh={zh} pressed={mode === id} disabled={!scene} onClick={() => pickMode(id)} />)}
        <Field label="New part type" zh="新 part 型別">
          <select aria-label="New part type" value={newPartType} onChange={(e) => setNewPartType(e.target.value)}>
            <option value="">(automatic / 自動)</option>
            {defs(['block', 'actor', 'valueType', 'primitiveType', 'dataType']).map((d: any) => <option key={d.id} value={d.id}>{qualifiedName(model, d.id)}</option>)}
          </select>
        </Field>
        <button type="button" disabled={!ctx.canUndo()} onClick={() => { ctx.undo(); setSelected(null); setNotice('Undone.（已復原）'); }}>Undo shared edit</button>
        <button type="button" disabled={!ctx.canRedo()} onClick={() => { ctx.redo(); setSelected(null); setNotice('Redone.（已重做）'); }}>Redo shared edit</button>
        <Btn label="Regenerate Layout" zh="重新排版" disabled={!view} onClick={() => {
          if (!window.confirm('Discard this view\'s positions, port sides and bends?（捨棄此檢視的版面？）')) return;
          changeView(withoutGeometry, 'Layout regenerated; structure unchanged.（已重新排版，結構不變）');
          fitPending.current = true;
        }} />
        <Btn label="Pin Layout" zh="固定版面" disabled={!scene} onClick={() => scene && changeView((v) => pinLayout(v, scene), 'Positions stored in this view.（已固定）')} />
        <button type="button" onClick={fitToView} disabled={!scene}>Fit to View</button>
        <button type="button" data-save-json disabled={!context} onClick={() => context && downloadFile('derived-ibd.json', JSON.stringify(B.projectIBD(lib, context.id), null, 2), 'application/json')}>Save derived IBD JSON</button>
        <Btn label="Export IBD SVG" zh="匯出 SVG" disabled={!scene} onClick={() => scene && downloadFile('internal-block.svg', exportIbdSvg(scene), 'image/svg+xml')} />
      </div>
      <p className="mns-hint">Drag parts and ports, click to inspect, scroll to zoom, drag the background to pan.</p>
      {notice.text && (notice.error
        ? <p role="alert" className="ibd-notice ibd-notice-error">{notice.text}</p>
        : <p role="status" className="ibd-notice">{notice.text}</p>)}
      {!context && <p>No IBD yet: choose a block and press <strong>Generate shared IBD</strong>.</p>}
      {scene && view && (
        <div className="mns-ibd">
          <svg ref={canvas} className={`ibd-canvas mode-${mode}`} aria-label="Shared IBD canvas"
            onPointerDown={onCanvasDown} onPointerMove={onMove} onPointerUp={endGesture} onPointerCancel={endGesture}>
            <IbdSceneDrawing scene={scene} view={viewport} selected={selected?.key ?? null} source={source ?? reconnect?.key ?? null} onElement={onElement} />
          </svg>
          <aside className="ibd-inspector" aria-label="IBD properties">
            {pending && (
              <section className="ibd-impact" role="alertdialog" aria-label="Confirm removal">
                <h3>{pending.title}</h3>
                <ul className="ibd-list">
                  {pending.impact.removed.map((r) => <li key={r.id}>removed: {r.collection} {r.name}</li>)}
                  {pending.impact.changed.map((r, i) => <li key={`${r.id}-${i}`}>changed: {r.collection} {r.name} — {r.change}</li>)}
                </ul>
                <div className="ibd-row">
                  <Btn label="Confirm" zh="確認" danger onClick={pending.apply} />
                  <Btn label="Cancel" zh="取消" onClick={() => setPending(null)} />
                </div>
              </section>
            )}
            {scene.warnings.map((w) => <p key={w} className="ibd-warning">{w}</p>)}

            <LegacyPanel {...panel} />

            {!selected && (
              <>
                <h3>Context（情境）</h3>
                <Field label="Diagram name" zh="圖名稱">
                  <CommitInput label="Diagram name" value={view.name} onCommit={(name) => changeView((v) => ({ ...v, name }))} />
                </Field>
                <div className="ibd-row">
                  <Btn label="Add Boundary Port" zh="新增邊界 port" onClick={() => {
                    const typeId = defs(['interfaceBlock', 'interface', 'block'])[0]?.id;
                    if (!typeId) return fail('Create an interface block first.（請先建立 interface block）');
                    let made = '';
                    if (run((l) => { const r = addPort(l, view.contextId, `port${model.ports.filter((p) => p.ownerId === view.contextId).length + 1}`, typeId); made = r.id; return r.lib; }, 'Boundary port added.（已新增）')) setSelected({ kind: 'port', key: made });
                  }} />
                </div>
                {compartments('')}
                <BoundReferenceForm key={view.contextId} {...panel} ownerId={view.contextId} />
                <NoteForm key={`note-${view.id}`} {...panel} contextId={view.id} onAdded={(key) => setSelected({ kind: 'note', key })} />
                {view.hidden.length > 0 && (
                  <>
                    <h3>Hidden in this view（此檢視隱藏）</h3>
                    <ul className="ibd-list">
                      {view.hidden.map((k) => <li key={k}>{keyPath(k).map((id) => nameOf(model, id) || id).join('.')} <button type="button" aria-label={`Show ${k}`} onClick={() => changeView((v) => showInView(v, k), 'Shown again.（已重新顯示）')}>Show</button></li>)}
                    </ul>
                  </>
                )}
              </>
            )}

            {part && (() => {
              const p = part.property;
              const isValue = p.kind === 'value';
              return (
                <>
                  <h3>{p.boundTo ? 'Bound reference（綁定參照）' : p.kind === 'reference' ? 'Reference（參照）' : isValue ? 'Value（值）' : 'Part（零件）'}</h3>
                  <p className="ibd-muted">Owned by {qualifiedName(model, p.ownerId)}{part.inheritedFrom ? ' (inherited)' : ''} · path {part.key}</p>
                  <Field label="Part name" zh="role 名稱"><CommitInput label="Part name" value={p.name} onCommit={(name) => run((l) => renameDeclaration(l, p.id, name))} /></Field>
                  {!p.boundTo && <Field label="Part type" zh="型別">{typeSelect('Part type', isValue ? ['valueType', 'primitiveType', 'dataType', 'enumeration'] : ['block', 'actor'], p.specificType?.baseTypeId ?? p.typeId, (typeId) => run((l) => updateFeature(l, p.id, { typeId, ...(p.specificType ? { localTypeId: undefined } : {}) })))}</Field>}
                  {part.type && <Field label="Type name" zh="型別名稱，所有使用處一起變"><CommitInput label="Type name" value={part.type.name} onCommit={(name) => run((l) => renameDeclaration(l, part.type!.id, name))} /></Field>}
                  {multiplicityField(p.id, p.multiplicity, 'Multiplicity')}
                  {isValue && <Field label="Default value" zh="預設值"><CommitInput label="Default value" value={p.defaultValue ?? ''} onCommit={(v) => run((l) => setDefaultValue(l, p.id, v))} /></Field>}
                  {p.redefines && <p className="ibd-muted">redefines {nameOf(model, p.redefines)} of {qualifiedName(model, model.properties.find((x) => x.id === p.redefines)?.ownerId ?? '')}</p>}
                  <BindingPanel key={`bind-${p.id}`} {...panel} property={p} />
                  <SpecificTypePanel key={`type-${p.id}`} {...panel} property={p} />
                  {!isValue && (
                    <div className="ibd-row">
                      {(['width', 'height'] as const).map((side) => (
                        <Field key={side} label={side === 'width' ? 'Width' : 'Height'} zh={side === 'width' ? '寬' : '高'}>
                          <CommitInput label={`Part ${side}`} value={String(Math.round(part.box[side]))} onCommit={(text) => {
                            const size = Number(text);
                            if (!(size > 0)) return fail('Enter a positive number.（請輸入正數）');
                            changeView((v) => resizePart(v, scene, part.key, side === 'width' ? size : part.box.width, side === 'height' ? size : part.box.height));
                          }} />
                        </Field>
                      ))}
                    </div>
                  )}
                  <div className="ibd-row">
                    {part.hasInternals && !part.recursive && <Btn label={part.expanded ? 'Collapse' : 'Expand'} zh={part.expanded ? '收合' : '展開內部'} onClick={() => changeView((v) => setExpanded(v, part.key, !part.expanded))} />}
                    {part.type && !isValue && <Btn label="Add Part Port" zh="在型別新增 port" onClick={() => {
                      const typeId = defs(['interfaceBlock', 'interface', 'block'])[0]?.id;
                      if (!typeId) return fail('Create an interface block first.（請先建立 interface block）');
                      let made = '';
                      if (run((l) => { const r = addPort(l, part.type!.id, `port${model.ports.filter((x) => x.ownerId === part.type!.id).length + 1}`, typeId); made = r.id; return r.lib; },
                        `Port declared on ${part.type!.name}: every ${part.type!.name} shows it.（已宣告於型別）`)) setSelected({ kind: 'port', key: `${part.key}/${made}` });
                    }} />}
                    {part.type && <Btn label="Open Type IBD" zh="開啟型別 IBD" onClick={() => {
                      const existing = (lib.ibdContexts ?? []).find((c: any) => c.subjectId === part.type!.id);
                      if (existing) { setChosen(existing.id); setSelected(null); return; }
                      let made = '';
                      if (run((l) => { const r = createView(l, part.type!.id); made = r.id; return r.lib; })) { setChosen(made); setSelected(null); }
                    }} />}
                  </div>
                  {compartments(part.key)}
                  {part.type && !isValue && <TypeDetails {...panel} typeId={part.type.id} onOpenBehavior={ctx.navigateToDiagram} />}
                  <NoteForm key={`note-${part.key}`} {...panel} contextId={view.id} anchor={part.key} />
                  <h4>Interaction uses（互動使用）</h4>
                  {usesList(p.id)}
                  <div className="ibd-row">
                    <Btn label="Hide in View" zh="在此檢視隱藏" onClick={() => { changeView((v) => hideInView(v, part.key), 'Hidden in this view; the declaration and connections remain.（只隱藏）'); setSelected(null); }} />
                    <Btn label="Remove Role" zh="移除此 role" danger onClick={() => ask(`Remove role ${part.label}（移除此 role）`, [p.id], (l) => removeRole(l, p.id))} />
                  </div>
                </>
              );
            })()}

            {portOcc && (() => {
              const p = portOcc.port;
              const flows = effectiveFlows(model, p);
              const features = effectiveFeatureLines(model, p);
              const shown = scene.ports.filter((x) => x.port.id === p.id).length;
              return (
                <>
                  <h3>{portOcc.boundary ? 'Boundary port（邊界 port）' : 'Port'}</h3>
                  <p className="ibd-muted">Declared on {qualifiedName(model, p.ownerId) || nameOf(model, p.ownerId)} · shown {shown}× here · path {portOcc.key}</p>
                  <Field label="Port name" zh="名稱，所有使用處一起變"><CommitInput label="Port name" value={p.name} onCommit={(name) => run((l) => renameDeclaration(l, p.id, name))} /></Field>
                  <Field label="Port type" zh="型別">{typeSelect('Port type', ['interfaceBlock', 'interface', 'block', 'valueType', 'signal', 'dataType'], p.typeId, (typeId) => run((l) => updateFeature(l, p.id, { typeId })))}</Field>
                  <Field label="Port kind" zh="種類">
                    <select aria-label="Port kind" value={p.kind} onChange={(e) => run((l) => setPortKind(l, p.id, e.target.value as PortKind))}>
                      <option value="ordinary">ordinary</option><option value="proxy">«proxy»</option><option value="full">«full»</option>
                    </select>
                  </Field>
                  <label className="ibd-check">
                    <input type="checkbox" aria-label="Conjugated" checked={!!p.isConjugated} onChange={(e) => run((l) => updateFeature(l, p.id, { conjugated: e.target.checked || undefined }))} />
                    Conjugated ~（共軛，方向反轉）
                  </label>
                  {multiplicityField(p.id, p.multiplicity, 'Port multiplicity')}
                  <Field label="Port side" zh="只影響此檢視的這個位置">
                    <select aria-label="Port side" value={portOcc.side} disabled={!!portOcc.parentPortKey} onChange={(e) => changeView((v) => setPortSide(v, portOcc.key, e.target.value as PortSide))}>
                      {PORT_SIDES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </Field>
                  <InterfaceList label="Provided interfaces" zh="提供（ball）" ids={p.provided ?? []} model={model} lib={lib}
                    onChange={(ids) => run((l) => updateFeature(l, p.id, { providedInterfaceIds: ids.length ? ids : undefined }))} />
                  <InterfaceList label="Required interfaces" zh="需要（socket）" ids={p.required ?? []} model={model} lib={lib}
                    onChange={(ids) => run((l) => updateFeature(l, p.id, { requiredInterfaceIds: ids.length ? ids : undefined }))} />
                  <h4>Effective flows（有效方向）</h4>
                  {flows.length ? <ul className="ibd-list">{flows.map(({ flow, direction }) => <li key={flow.id}>{direction} {flow.name}{flow.typeId ? ` : ${typeLabel(model, flow.typeId)}` : ''}</li>)}</ul> : <p className="ibd-muted">No flow properties.</p>}
                  {features.length > 0 && <ul className="ibd-list">{features.map((f) => <li key={f}>{f}</li>)}</ul>}
                  <DirectedFeatures {...panel} port={p} />
                  {!portOcc.parentPortKey && compartments(portOcc.key, PORT_COMPARTMENTS)}
                  <NoteForm key={`note-${portOcc.key}`} {...panel} contextId={view.id} anchor={portOcc.key} />
                  {p.typeId && byId(lib.definitions, p.typeId)?.kind === 'interfaceBlock' && (
                    <FlowPropertyForm lib={lib} model={model} onAdd={(name, direction, typeId) => run((l) => addFlowProperty(l, p.typeId!, name, direction, typeId), 'Flow property added to the interface.（已新增）')} />
                  )}
                  <h4>Interaction uses（互動使用）</h4>
                  {usesList(p.id)}
                  <div className="ibd-row">
                    {portOcc.hasNested && !portOcc.parentPortKey && <Btn label={portOcc.expanded ? 'Collapse Ports' : 'Expand Ports'} zh="子 port" onClick={() => changeView((v) => setExpanded(v, portOcc.key, !portOcc.expanded))} />}
                    <Btn label="Hide in View" zh="在此檢視隱藏" onClick={() => { changeView((v) => hideInView(v, portOcc.key), 'Hidden in this view only.（只在此檢視隱藏）'); setSelected(null); }} />
                    <Btn label="Delete Declaration" zh="刪除共用宣告" danger onClick={() => ask(`Delete port declaration ${p.name}（刪除 port 宣告）`, [p.id], (l) => deletePort(l, p.id))} />
                  </div>
                </>
              );
            })()}

            {conn && (() => {
              const c = conn.connector;
              const stored = byId(byId(lib.ibdContexts, splitConnectorId(c.id).contextId)?.connectors, splitConnectorId(c.id).connectorId) ?? {};
              const endKey = (i: number) => (i === 0 ? 'source' : 'target');
              return (
                <>
                  <h3>Connector</h3>
                  <p className="ibd-muted">{conn.role} · owned by {qualifiedName(model, c.ownerId)} · ID {splitConnectorId(c.id).connectorId}</p>
                  <Field label="Connector name" zh="名稱"><CommitInput label="Connector name" value={c.name} onCommit={(name) => run((l) => updateConnector(l, c.id, (k) => ({ ...k, name: name || undefined })))} /></Field>
                  <Field label="Connector kind" zh="種類">
                    <select aria-label="Connector kind" value={c.kind ?? 'normal'} onChange={(e) => run((l) => updateConnector(l, c.id, (k) => ({ ...k, kind: e.target.value === 'binding' ? 'binding' : undefined })))}>
                      <option value="normal">connector</option><option value="binding">binding «equal»</option>
                    </select>
                  </Field>
                  <Field label="Association type" zh="association 型別">
                    <select aria-label="Association type" value={stored.typeId ?? ''} onChange={(e) => run((l) => updateConnector(l, c.id, (k) => ({ ...k, typeId: e.target.value || undefined, source: { ...k.source, associationEndId: undefined }, target: { ...k.target, associationEndId: undefined } })))}>
                      <option value="">(none)</option>
                      {(lib.relationships ?? []).filter((r: any) => r.kind === 'association').map((r: any) => <option key={r.id} value={r.id}>{r.name || r.id}</option>)}
                      {defs(['associationBlock']).map((d: any) => <option key={d.id} value={d.id}>{d.name} (association block)</option>)}
                    </select>
                  </Field>
                  <label className="ibd-check">
                    <input type="checkbox" aria-label="Directed" checked={!!c.directed} onChange={(e) => run((l) => updateConnector(l, c.id, (k) => ({ ...k, directed: e.target.checked || undefined })))} />
                    Declared direction end 1 → end 2（宣告方向）
                  </label>
                  {c.ends.map((end, i) => (
                    <fieldset key={end.id} className="ibd-end">
                      <legend>End {i + 1}: {conn.ends[i].path.map((id) => nameOf(model, id) || id).join('.')}{conn.ends[i].exact ? '' : ' (collapsed)'}</legend>
                      <Field label={`End ${i + 1} role`} zh="角色"><CommitInput label={`End ${i + 1} role`} value={end.role ?? ''} onCommit={(role) => run((l) => updateConnector(l, c.id, (k) => ({ ...k, [endKey(i)]: { ...k[endKey(i)], role: role || undefined } })))} /></Field>
                      <Field label={`End ${i + 1} multiplicity`} zh="多重性"><CommitInput label={`End ${i + 1} multiplicity`} value={multiplicityText(end.multiplicity).replace(/^\[|\]$/g, '')}
                        onCommit={(text) => {
                          const m = text.trim() ? parseMultiplicity(text) : undefined;
                          if (text.trim() && !m) return setNotice('Use n, n..m or n..*.');
                          run((l) => updateConnector(l, c.id, (k) => ({ ...k, [endKey(i)]: { ...k[endKey(i)], multiplicity: m } })));
                        }} /></Field>
                      <AssociationEndSelect {...panel} connector={c} index={i as 0 | 1} />
                      <Btn label={`Reconnect End ${i + 1}`} zh="重接" pressed={mode === 'reconnect' && reconnect?.end === i} onClick={() => { setMode('reconnect'); setReconnect({ key: conn.key, end: i as 0 | 1 }); setNotice('Choose the new part or port.（選新端點）'); }} />
                    </fieldset>
                  ))}
                  <ConnectorPropertyPanel key={`prop-${c.id}`} {...panel} occ={conn} />
                  <NoteForm key={`note-${c.id}`} {...panel} contextId={view.id} anchor={c.id} />
                  <h4>Item flows（傳遞項目）</h4>
                  <ul className="ibd-list">
                    {conn.flows.map((f) => <li key={f.flow.id}>{f.flow.sourceEnd === 0 ? '1 → 2' : '2 → 1'} {f.label} <button type="button" aria-label={`Delete flow ${f.flow.id}`} onClick={() => run((l) => removeItemFlow(l, f.flow.id))}>✕</button></li>)}
                  </ul>
                  <ItemFlowForm lib={lib} model={model} onAdd={(sourceEnd, conveyed) => run((l) => addItemFlow(l, c.id, sourceEnd, [conveyed]), 'Item flow added to this connector only.（只加在此 connector）')} />
                  <div className="ibd-row">
                    {view.bends[conn.key] && <Btn label="Clear Bends" zh="清除折點" onClick={() => changeView((v) => setBends(v, conn.key, null))} />}
                    <Btn label="Remove selected connector" zh="刪除 connector" danger onClick={() => ask(`Delete connector ${conn.label || splitConnectorId(c.id).connectorId}（刪除 connector）`, [c.id], (l) => removeConnector(l, c.id))} />
                  </div>
                </>
              );
            })()}

            {noteSel && <NotePanel key={noteSel.id} {...panel} scene={scene} note={noteSel} onRemoved={() => setSelected(null)} />}

            {flowSel && (
              <>
                <h3>Item flow（傳遞項目）</h3>
                <p>{flowSel.f.label} on {flowSel.c.label || splitConnectorId(flowSel.c.connector.id).connectorId}</p>
                <Field label="Flow direction" zh="方向">
                  <select aria-label="Flow direction" value={flowSel.f.flow.sourceEnd} onChange={(e) => run((l) => updateItemFlow(l, flowSel.f.flow.id, { sourceEnd: Number(e.target.value) }))}>
                    <option value={0}>end 1 → end 2</option><option value={1}>end 2 → end 1</option>
                  </select>
                </Field>
                <Field label="Item property" zh="item property 名稱">
                  <CommitInput label="Item property" value={flowSel.f.flow.itemProperty?.name ?? ''} onCommit={(name) => run((l) => updateItemFlow(l, flowSel.f.flow.id, {
                    itemProperty: name ? { name, typeId: flowSel.f.flow.itemProperty?.typeId ?? flowSel.f.flow.conveyed[0] ?? null } : undefined,
                  }))} />
                </Field>
                {flowSel.f.flow.itemProperty && (
                  <Field label="Item property type" zh="item property 型別">
                    {typeSelect('Item property type', CONVEYABLE, flowSel.f.flow.itemProperty.typeId, (typeId) => run((l) => updateItemFlow(l, flowSel.f.flow.id, { itemProperty: { ...flowSel.f.flow.itemProperty, typeId } })))}
                  </Field>
                )}
                <fieldset className="ibd-form">
                  <legend>Conveyed classifiers（傳遞的型別，可多個）</legend>
                  {defs(CONVEYABLE).map((d: any) => {
                    const conveyed = flowSel.f.flow.conveyed;
                    const on = conveyed.includes(d.id);
                    return (
                      <label key={d.id} className="ibd-check">
                        <input type="checkbox" aria-label={`Conveys ${qualifiedName(model, d.id)}`} checked={on} disabled={on && conveyed.length === 1}
                          onChange={() => run((l) => updateItemFlow(l, flowSel.f.flow.id, { conveyedIds: on ? conveyed.filter((x) => x !== d.id) : [...conveyed, d.id] }))} />
                        {qualifiedName(model, d.id)}
                      </label>
                    );
                  })}
                </fieldset>
                <Btn label="Delete Selected" zh="刪除" danger onClick={() => ask(`Delete item flow ${flowSel.f.label}`, [flowSel.f.flow.id], (l) => removeItemFlow(l, flowSel.f.flow.id))} />
              </>
            )}
          </aside>
        </div>
      )}
      <footer className="status-bar"><span role="status">{hint}</span></footer>
    </section>
  );
}

function InterfaceList({ label, zh, ids, model, lib, onChange }: { label: string; zh: string; ids: Id[]; model: IbdModel; lib: Lib; onChange: (ids: Id[]) => void }) {
  const candidates = (lib.definitions ?? []).filter((d: any) => (d.kind === 'interface' || d.kind === 'interfaceBlock') && !ids.includes(d.id));
  return (
    <fieldset className="ibd-interfaces">
      <legend>{label}（{zh}）</legend>
      <ul className="ibd-list">{ids.map((id) => <li key={id}>{typeLabel(model, id)} <button type="button" aria-label={`Remove ${label} ${id}`} onClick={() => onChange(ids.filter((x) => x !== id))}>✕</button></li>)}</ul>
      {candidates.length > 0 && (
        <select aria-label={`Add ${label}`} value="" onChange={(e) => e.target.value && onChange([...ids, e.target.value])}>
          <option value="">+ add…</option>
          {candidates.map((d: any) => <option key={d.id} value={d.id}>{qualifiedName(model, d.id)}</option>)}
        </select>
      )}
    </fieldset>
  );
}

function FlowPropertyForm({ lib, model, onAdd }: { lib: Lib; model: IbdModel; onAdd: (name: string, direction: FlowDirection, typeId: Id) => void }) {
  const [name, setName] = useState('');
  const [direction, setDirection] = useState<FlowDirection>('out');
  const types = (lib.definitions ?? []).filter((d: any) => d.kind !== 'block' && d.kind !== 'unit' && d.kind !== 'quantityKind');
  const [typeId, setTypeId] = useState(types[0]?.id ?? '');
  return (
    <fieldset className="ibd-form">
      <legend>Add flow property（新增 flow property）</legend>
      <input aria-label="Flow property name" placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
      <select aria-label="Flow property direction" value={direction} onChange={(e) => setDirection(e.target.value as FlowDirection)}>
        <option value="in">in</option><option value="out">out</option><option value="inout">inout</option>
      </select>
      <select aria-label="Flow property type" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
        {types.map((d: any) => <option key={d.id} value={d.id}>{qualifiedName(model, d.id)}</option>)}
      </select>
      <button type="button" aria-label="Add flow property" disabled={!name.trim() || !typeId} onClick={() => { onAdd(name.trim(), direction, typeId); setName(''); }}>Add</button>
    </fieldset>
  );
}

function ItemFlowForm({ lib, model, onAdd }: { lib: Lib; model: IbdModel; onAdd: (sourceEnd: 0 | 1, conveyed: Id) => void }) {
  const [sourceEnd, setSourceEnd] = useState<0 | 1>(0);
  const [conveyed, setConveyed] = useState('');
  return (
    <fieldset className="ibd-form">
      <legend>Add item flow（新增）</legend>
      <select aria-label="New flow direction" value={sourceEnd} onChange={(e) => setSourceEnd(Number(e.target.value) as 0 | 1)}>
        <option value={0}>end 1 → end 2</option><option value={1}>end 2 → end 1</option>
      </select>
      <select aria-label="Conveyed type" value={conveyed} onChange={(e) => setConveyed(e.target.value)}>
        <option value="">conveyed type…</option>
        {(lib.definitions ?? []).filter((d: any) => d.kind !== 'unit' && d.kind !== 'quantityKind').map((d: any) => <option key={d.id} value={d.id}>{qualifiedName(model, d.id)}</option>)}
      </select>
      <button type="button" aria-label="Add item flow" disabled={!conveyed} onClick={() => onAdd(sourceEnd, conveyed)}>Add</button>
    </fieldset>
  );
}
