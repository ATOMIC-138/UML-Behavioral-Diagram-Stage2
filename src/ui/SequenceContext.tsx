import type { SequenceEditorHandle, SequenceLayoutModel } from '../sequence/types';
import type { Occurrence } from '../shared/namedViews/types';
import { resolveOccurrence, type FrameContext } from '../sequence/editor/occurrence';

interface Props { model: SequenceLayoutModel; path: Occurrence; editor: SequenceEditorHandle | null }

function parentContexts(model: SequenceLayoutModel): FrameContext[] {
  const origin = model.navigationOrigin;
  if (!origin) return [];
  return [...parentContexts(origin.source), ...resolveOccurrence(origin.source, origin.path).contexts];
}

export function SequenceContext({ model, path, editor }: Props) {
  if (path[0][1] !== model.diagramId || (path.length === 1 && !model.navigationContext)) return null;
  let frames: FrameContext[];
  try {
    frames = [...parentContexts(model), ...resolveOccurrence(model, path).contexts];
  } catch (error) {
    return <section className="panel-card" role="alert">{String(error)}</section>;
  }
  const visible = model.navigation?.externalContext !== false;
  const active = frames.at(-1);
  const target = active?.targetId && path.length > 1 ? model.navigation?.localLayouts[active.targetId] : null;
  const legacy = model.navigationContext;
  return <section className="panel-card sd-context" aria-label="引用上下文">
    <h2>Interaction context</h2>
    <label><input type="checkbox" checked={visible}
      onChange={e => editor?.setExternalContext(e.target.checked)} /> Show External Context</label>
    {visible && !model.navigationOrigin && legacy && <>
      <p>Referenced from: {legacy.parentTitle}</p>
      {legacy.fragment && <p>{legacy.fragment}</p>}
      {legacy.bindings.map(([child,parent],i) => <p key={i}>{child} → {parent}</p>)}
    </>}
    {visible && frames.map((frame, index) => <article key={index} data-occurrence={frame.id}>
      <strong>{frame.title}</strong>
      <small>{frame.kind} · {frame.id}</small>
      <p>Referenced from: {frame.parent}</p>
      {frame.bindings.map(([child, parent],i) => <div key={i}>{child} → {parent}</div>)}
    </article>)}
    {target && <>
      <strong>子互動生命線 X</strong>
      {target.lifelines.map(line => <div className="sd-spacing" key={line.id}>
        <span>{line.label || line.id}</span>
        <button type="button" aria-label={'左移 ' + line.id} disabled={line.x <= 40}
          onClick={() => editor?.setLocalX(target.diagramId, line.id, line.x - 20)}>−</button>
        <output>{line.x}</output>
        <button type="button" aria-label={'右移 ' + line.id}
          onClick={() => editor?.setLocalX(target.diagramId, line.id, line.x + 20)}>＋</button>
      </div>)}
      <p className="sd-help">同一子互動的引用共用排版。已儲存的視圖保留原版本。</p>
    </>}
  </section>;
}
