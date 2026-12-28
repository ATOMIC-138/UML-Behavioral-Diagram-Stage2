import type { Library, RecordData } from './model';
import { libraryIssues } from './model';
import { occurrenceIndex, type projectCanvases } from './occurrences';
import { planActivityUpdates, stableDrawing, type CanvasUpdate } from './activityReassignment';
import { planBehaviorUpdates } from './behaviorReassignment';
import { same } from '../namedViews/store';

type Kind='interactions'|'conditions';
type Inspection=ReturnType<typeof projectCanvases>;
const object=(v:unknown):Record<string,unknown>=>v && typeof v==='object'?v as Record<string,unknown>:{};

/** A central edit changes the definition once, across every verified use.
 * Native changes that require a projection rebuild are refused before commit. */
export function planSharedDefinitionEdit(before:Library,after:Library,kind:Kind,id:string,inspection:Inspection) {
  const old=before[kind].find(r=>r.id===id), target=after[kind].find(r=>r.id===id);
  if(!old || !target) throw Error('Missing shared definition.');
  const affected=before.usages.filter(u=>(kind==='interactions'?u.interactionId:u.conditionId)===id);
  const originalIndex=occurrenceIndex(before,inspection.canvases);
  const allowed=kind==='interactions'?['name']:['name','guard','triggers'];
  const unsupported=Object.keys({...old,...target}).some(k=>!allowed.includes(k) && !same(old[k],target[k]));
  const working=new Map(inspection.canvases.map(c=>[c.key,{...c}]));
  const updates=new Map<string,CanvasUpdate>();
  const impact:string[]=[];
  if(affected.length && inspection.issues.length) throw Error(inspection.issues.join('\n'));
  for(const usage of affected) {
    const sites=usage.sites as RecordData[];
    const result=originalIndex.get(usage.id);
    if(sites.some(s=>s.legacyConflict) || result?.issues.length)
      throw Error('Resolve stale or conflicting occurrences first: '+[...(result?.issues??[]),usage.id].join('; '));
    const entries=result?.entries??[];
    const owners=new Set(sites.map(s=>s.processId).filter(Boolean));
    if(inspection.canvases.some(c=>{
      const meta=object(c.drawing.meta),ctx=object(meta.context),ad=object(object(meta.source).context),link=object(ctx.libraryLink);
      return ((link.libraryId===before.libraryId && owners.has(link.processId)) ||
        (object(ad.library).libraryId===before.libraryId && owners.has(ad.processId))) &&
        !entries.some(e=>e.canvas?.key===c.key);
    })) throw Error('A linked process projection has no verified occurrence.');
    if(sites.some(s=>!entries.some(e=>e.id===s.id))) throw Error('Missing verified occurrence: '+usage.id);
    if(unsupported && entries.some(e=>e.canvas)) throw Error('This shared semantic edit requires rebuilding the native projection. Use the owning editor.');
    const current=entries.map(e=>e.canvas?{...e,canvas:working.get(e.canvas.key)!}:e);
    for(const e of entries) impact.push(e.location+' · '+e.element+' · '+e.id);
    const changes=[...planActivityUpdates(before,after,usage.id,current,true),
      ...planBehaviorUpdates(before,after,usage.id,current,true)];
    for(const change of changes) {
      const first=updates.get(change.key);
      if(first && !same(first.after,change.before)) throw Error('Overlapping native changes.');
      updates.set(change.key,{...change,before:first?.before??stableDrawing(change.before)});
      working.get(change.key)!.drawing=change.after;
    }
  }
  const issues=libraryIssues(after);
  if(issues.length) throw Error(issues.join('\n'));
  const nextIndex=occurrenceIndex(after,[...working.values()]);
  for(const u of affected) if(nextIndex.get(u.id)?.issues.length) throw Error('The edit would leave a stale occurrence: '+u.id);
  return {impact,canvasUpdates:[...updates.values()],candidate:after};
}
