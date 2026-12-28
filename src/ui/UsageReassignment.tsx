import { useEffect, useState } from 'react';
import type { Library, RecordData } from '../shared/libraries/model';
import type { CanvasUpdate } from '../shared/libraries/activityReassignment';
import type { projectCanvases } from '../shared/libraries/occurrences';
import { confirmReassignmentPlan, planReassignment, replayReassignmentPlan, type Reassignment } from '../shared/libraries/reassignment';

export function UsageReassignment({ library, usage, read, onChange, onReassign, disabled }: {
  library: Library; usage?: RecordData; read: () => ReturnType<typeof projectCanvases>;
  onChange: (library: Library) => void; onReassign?: (library: Library, updates: CanvasUpdate[]) => void; disabled: boolean;
}) {
  const [interactionId, setInteraction] = useState('');
  const [conditionId, setCondition] = useState('');
  const [preview, setPreview] = useState<Reassignment>();
  const [past, setPast] = useState<Reassignment[]>([]);
  const [future, setFuture] = useState<Reassignment[]>([]);
  const [message, setMessage] = useState('');
  useEffect(() => {
    setInteraction(String(usage?.interactionId ?? ''));
    setCondition(String(usage?.conditionId ?? ''));
    setPreview(undefined);
  }, [usage?.id, usage?.interactionId, usage?.conditionId]);
  function apply(plan: ReturnType<typeof planReassignment>) {
    if (plan.canvasUpdates.length) {
      if (!onReassign) throw Error('Native diagram update is unavailable.');
      onReassign(plan.candidate,plan.canvasUpdates);
    } else onChange(plan.candidate);
  }
  function attempt(f: () => void) {
    try { f(); setMessage(''); }
    catch (e) { setMessage(e instanceof Error ? e.message : String(e)); setPreview(undefined); }
  }
  if (!usage && !past.length && !future.length) return null;
  return <section aria-label="Usage reassignment">
    {usage && <>
      <h3>Reassign entire usage</h3>
      <p>Review all occurrences before changing their shared interaction or condition. The existing usage and site IDs are retained.</p>
      <label>Replacement interaction <select value={interactionId} onChange={e=>{setInteraction(e.target.value);setPreview(undefined);}}>
        {library.interactions.map(i=><option key={i.id} value={i.id}>{i.name || i.id}</option>)}
      </select></label>
      <label>Replacement condition <select value={conditionId} onChange={e=>{setCondition(e.target.value);setPreview(undefined);}}>
        <option value="">No condition</option>
        {library.conditions.map(c=><option key={c.id} value={c.id}>{c.name || c.id}</option>)}
      </select></label>
      <button type="button" disabled={disabled} onClick={()=>attempt(()=>{
        setPreview(planReassignment(library, usage.id, {interactionId, conditionId:conditionId || null}, read()).transaction);
      })}>Preview reassignment</button>
      {preview && <section aria-label="Reassignment impact">
        <p>{preview.impact.length} verified locations will use the new shared records.</p>
        <p>Interaction: {preview.before.interactionId} → {preview.after.interactionId}; condition: {preview.before.conditionId ?? 'none'} → {preview.after.conditionId ?? 'none'}</p>
        {!!preview.canvasUpdates?.length && <p>Activity layouts and saved views will be synchronized. The current Activity editor history is reset; use the reassignment Undo/Redo buttons to reverse this shared transaction.</p>}
        <ul>{preview.impact.map(e=><li key={e.key}>{e.location} — {e.id} — {e.element}</li>)}</ul>
        <button type="button" disabled={disabled} onClick={()=>attempt(()=>{
          apply(confirmReassignmentPlan(library,preview,read()));
          setPast(p=>[...p,preview]);setFuture([]);setPreview(undefined);
        })}>Confirm reassignment</button>
        <button type="button" onClick={()=>setPreview(undefined)}>Cancel reassignment</button>
      </section>}
    </>}
    <div className="process-inspector-actions">
      <button type="button" disabled={!past.length || disabled} onClick={()=>attempt(()=>{
        const tx=past.at(-1)!;
        apply(replayReassignmentPlan(library,tx,'undo',read()));
        setPast(p=>p.slice(0,-1));setFuture(f=>[...f,tx]);setPreview(undefined);
      })}>Undo reassignment</button>
      <button type="button" disabled={!future.length || disabled} onClick={()=>attempt(()=>{
        const tx=future.at(-1)!;
        apply(replayReassignmentPlan(library,tx,'redo',read()));
        setFuture(f=>f.slice(0,-1));setPast(p=>[...p,tx]);setPreview(undefined);
      })}>Redo reassignment</button>
    </div>
    {message && <p role="alert" style={{whiteSpace:'pre-wrap'}}>{message}</p>}
  </section>;
}
