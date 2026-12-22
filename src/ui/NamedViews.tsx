import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { DiagramWorkspaceHandle } from '../shared/diagramContract';
import type { Kind, NamedView, Session, Snapshot, Working } from '../shared/namedViews/types';
import {
  capture, cleanName, deleteView, materialize, renameView, resolveRevision, saveView, switchWork,
} from '../shared/namedViews/store';
import './namedViews.css';
import { downloadFile } from '../shared/download';
import { exportView } from '../shared/namedViews/portable';

interface Props {
  kind: Kind;
  session: Session;
  setSession: (s: Session) => void;
  editor: () => DiagramWorkspaceHandle | null;
  saveProject: () => void;
  pickView: () => void;
}

type Action =
  | { type: 'create'; snap: Snapshot }
  | { type: 'update'; snap: Snapshot; view: NamedView }
  | { type: 'rename' | 'delete' | 'export'; view: NamedView }
  | { type: 'switch'; target: Working; name: string; current: Snapshot; resumeId?: string };

const labels = { 'state-machine': 'SMD', sequence: 'SD', activity: 'AD' };
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const short = (id: string) => id.slice(0, 8);

// Key by the actual parked record. Reopening a project never replays another session's undo history.
const checkpoints = new WeakMap<Working, () => void>();

export function applyWorking(s: Session, handle: DiagramWorkspaceHandle | null, current: Snapshot | null, target: Working, resumeId?: string) {
  if (!handle?.prepareProjectSnapshot) throw new Error('無法開啟此視圖。');
  const data = materialize(resolveRevision(s, target), target);
  const next = switchWork(s, current, target, resumeId);
  const parked = current && next.parked.find(slot => slot.work === current.work);
  const checkpoint = parked && handle.captureEditorState?.();
  if (current?.work.revisionId === target.revisionId && target.camera && handle.applyPresentation) {
    handle.applyPresentation(data, target);
  } else {
    const restore = handle.prepareProjectSnapshot(data, target);
    restore();
  }
  if (parked && checkpoint) checkpoints.set(parked.work, checkpoint);
  if (resumeId) checkpoints.get(target)?.();
  return next;
}

export function Modal({ close, children }: { close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>('input:not([type=file])')?.select();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return <dialog className="nv-dialog" ref={ref} aria-labelledby="nv-title"
    onCancel={e => { e.preventDefault(); close(); }} onKeyDown={e => e.stopPropagation()}>
    {children}
  </dialog>;
}

export function NamedViews({ kind, session: s, setSession, editor, saveProject, pickView }: Props) {
  const [visible, setVisible] = useState(false);
  const [options, setOptions] = useState<string>();
  const [action, setAction] = useState<Action>();
  const [name, setName] = useState('');
  const [duplicate, setDuplicate] = useState<NamedView>();
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const diagramId = s.ids[kind];
  const selected = s.selected[kind];
  const list = s.views.filter(v => v.kind === kind && v.diagramId === diagramId);
  const others = s.views.filter(v => v.kind === kind && v.diagramId !== diagramId);
  const parked = s.parked.filter(p => p.work.kind === kind).slice().reverse();
  const current = list.find(v => v.id === selected);
  const close = () => { setAction(undefined); setError(''); setDuplicate(undefined); };
  const hide = () => { setVisible(false); setOptions(undefined); trigger.current?.focus(); };

  useEffect(() => { close(); setOptions(undefined); }, [kind, diagramId, s.projectId]);

  function snapshot(allowClosed = false) {
    const handle = editor();
    if (!handle?.exportProjectSnapshot || !handle.getLiveView) throw new Error('編輯器尚未就緒。');
    const raw = handle.exportProjectSnapshot();
    if (allowClosed && raw.closed) return null;
    const live = handle.getLiveView();
    if (!raw.closed && !live.camera) throw new Error('請等畫布顯示完成後再操作。');
    return capture(s, kind, raw, live);
  }

  function prompt(type: 'create' | 'rename' | 'update' | 'delete', view?: NamedView) {
    close();
    setName(view?.name ?? '');
    try {
      if (type === 'create') setAction({ type, snap: snapshot()! });
      else if (view && type === 'update') setAction({ type, view, snap: snapshot()! });
      else if (view && (type === 'delete' || type === 'rename')) setAction({ type, view });
    } catch (e) { setError(message(e)); }
  }

  function apply(current: Snapshot | null, target: Working, resumeId?: string) {
    setSession(applyWorking(s, editor(), current, target, resumeId));
    setOptions(undefined);
  }

  function open(target: Working, title: string, resumeId?: string) {
    close();
    try {
      const current = snapshot(true);
      if (current && current.work.revisionId !== target.revisionId) {
        setAction({ type: 'switch', current, target, name: title, resumeId });
      } else apply(current, target, resumeId);
    } catch (e) { setError(message(e)); }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!action) return;
    try {
      if (action.type === 'create') {
        const value = cleanName(name);
        const match = list.find(v => v.name === value);
        if (match && !duplicate) { setDuplicate(match); setError(''); return; }
        setSession(saveView(s, action.snap, value, duplicate?.id));
      } else if (action.type === 'export') {
        const view = action.view;
        const base = view.name.replace(/[<>:"/\\|?*]/g, '_').slice(0, 90);
        downloadFile(base + '.view.json', exportView(s, view), 'application/json');
      } else if (action.type === 'rename') setSession(renameView(s, action.view.id, name));
      else if (action.type === 'delete') setSession(deleteView(s, action.view.id));
      else if (action.type === 'update') setSession(saveView(s, action.snap, action.view.name, action.view.id));
      else if (action.type === 'switch') apply(action.current, action.target, action.resumeId);
      setOptions(undefined);
      close();
      requestAnimationFrame(() => (document.querySelector<HTMLElement>('.nv-panel [aria-current=true]')
        ?? document.querySelector<HTMLElement>('.nv-create'))?.focus());
    } catch (err) { setError(message(err)); }
  }

  function row(v: NamedView) {
    const active = selected === v.id;
    const other = v.diagramId !== diagramId;
    const historical = s.heads[kind]?.revisionId !== v.revisionId;
    return <li key={v.id} className={active ? 'nv-row nv-selected' : 'nv-row'}>
      <button type="button" aria-current={active} className="nv-open" aria-label={'Open View · ' + v.name}
        onClick={() => open(v, v.name)}>
        <span>{v.name}</span>
        <small>{active ? '目前視圖 · ' : ''}{other ? '圖形 ' + short(v.diagramId) + ' · ' : ''}
          {historical ? '歷史版本 ' : '版本 '}{short(v.revisionId)} · {Math.round(v.camera.scale * 100)}%</small>
      </button>
      <button type="button" className="nv-more" aria-label={'管理 ' + v.name}
        aria-expanded={options === v.id} onClick={() => setOptions(options === v.id ? undefined : v.id)}>•••</button>
      {options === v.id && <div className="nv-actions">
        {!other && <button type="button" onClick={() => prompt('update', v)}>Update View</button>}
        <button type="button" onClick={() => prompt('rename', v)}>Rename</button>
        <button type="button" onClick={() => { close(); setAction({ type: 'export', view: v }); }}>Export View</button>
        <button type="button" className="nv-danger" onClick={() => prompt('delete', v)}>Delete</button>
      </div>}
    </li>;
  }

  const verb = action?.type === 'switch' ? (action.resumeId ? '返回暫存工作' : '開啟可編輯副本')
    : action?.type === 'update' ? 'Update View' : action?.type === 'delete' ? 'Delete View'
    : action?.type === 'export' ? '下載視圖檔'
    : action?.type === 'rename' ? 'Rename View' : duplicate ? '取代同名視圖' : 'Save View As…';
  const status = { clean: '視圖已同步', dirty: '尚未儲存至專案', downloaded: '已匯出，請確認下載' }[s.status];

  return <>
    <button type="button" ref={trigger} className="btn-smart-open nv-trigger" aria-expanded={visible}
      aria-controls="named-views-panel" title={current ? current.name + ' · ' + status : status}
      onClick={() => visible ? hide() : setVisible(true)}>
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M5 3h10v14l-5-3.6L5 17z" strokeLinejoin="round" />
      </svg>
      Views <span>{list.length}</span>{s.status === 'dirty' && <i aria-label="尚未儲存" />}
    </button>
    {visible && <aside id="named-views-panel" aria-label="Named Views" className="nv-panel"
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') hide(); }}>
      <div className="nv-head"><strong>Named Views</strong><span>{labels[kind]}</span>
        <button type="button" aria-label="關閉視圖清單" onClick={hide}>×</button>
      </div>
      <div className="nv-tools">
        <button type="button" className="nv-primary nv-create" onClick={() => prompt('create')}>＋ Save View As…</button>
        <button type="button" onClick={() => { hide(); pickView(); }}>Import View…</button>
      </div>
      <div className="nv-scroll">
        {parked.map(({ id, work }) => <button type="button" key={id} className="nv-return"
          onClick={() => open(work, '版本 ' + short(work.revisionId), id)}>↶ 返回暫存工作 · {short(work.revisionId)}</button>)}
        {list.length ? <ul>{list.map(row)}</ul> :
          <p className="nv-empty">這張圖還沒有視圖。<br />調整畫面後，按上方按鈕保存。</p>}
        {others.length > 0 && <details><summary>其他{labels[kind]} 圖形（{others.length}）</summary>
          <ul>{others.map(row)}</ul></details>}
      </div>
      {!action && error && <p className="nv-error" role="alert">{error}</p>}
      <div className="nv-footer"><span role="status" data-state={s.status}>{status}</span>
        <button type="button" aria-label="儲存專案" onClick={saveProject}>Save Project</button>
      </div>
    </aside>}
    {action && <Modal close={close}>
      <form onSubmit={submit}>
        <h2 id="nv-title">{verb}</h2>
        {action.type === 'switch' && <p>「{action.name}」使用版本 {short(action.target.revisionId)}。
          目前圖形和未儲存的修改會保留在「暫存工作」，可隨時返回。切換後請儲存專案。</p>}
        {(action.type === 'create' || action.type === 'rename') && <label>視圖名稱
          <input value={name} autoComplete="off" onChange={e => { setName(e.target.value); setDuplicate(undefined); setError(''); }} />
        </label>}
        {duplicate && <p role="alert">「{duplicate.name}」已存在。請改用其他名稱，或確認取代其內容。</p>}
        {action.type === 'update' && <p>用目前畫面取代「{name}」原先的視圖？其他視圖會保持不變。</p>}
        {action.type === 'delete' && <p>確定刪除「{name}」？其他視圖和目前畫布會保留。若已匯出視圖檔，請保留含此版本的專案。</p>}
        {action.type === 'export' && <>
          <p>「{action.view.name}」只含視圖設定，展示時請一併攜帶含版本 {short(action.view.revisionId)} 的專案。</p>
          {s.status === 'dirty' && <p>變更尚未存入專案。<button type="button" onClick={saveProject}>先儲存專案</button></p>}
        </>}
        {error && <p className="nv-error" role="alert">{error}</p>}
        <div className="nv-buttons">
          <button type="button" onClick={close}>取消</button>
          <button type="submit" className={action.type === 'delete' ? 'nv-remove' : 'nv-primary'}>
            {action.type === 'create' && !duplicate ? '儲存視圖' : verb}
          </button>
        </div>
      </form>
    </Modal>}
  </>;
}
