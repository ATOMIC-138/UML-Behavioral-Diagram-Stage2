import type { CanvasUpdate } from './activityReassignment';
import { stableDrawing } from './activityReassignment';
import { asWork, capture, compact, materialize, remember, resolveRevision, same } from '../namedViews/store';
import type { Kind, LiveView, Session } from '../namedViews/types';

type Data = Record<string,unknown>;
/** Stage every affected revision and validate the live editor before publishing anything. */
type Live = {
  drawing:Data; view:LiveView; prepare:(drawing:Data, work:ReturnType<typeof capture>['work'])=>()=>void;
};
export function stageNativeReassignment(session:Session, updates:CanvasUpdate[], lives:Partial<Record<Kind,Live>>) {
  let next=session;
  const commits:(()=>void)[]=[];
  const checked=new Set<string>();
  // Preserve view IDs, camera and work presentation; only replace revision pointers.
  for(const update of updates) {
    if(checked.has(update.key)) throw Error('Duplicate native update.');
    checked.add(update.key);
    if(['activity','sequence','state-machine'].includes(update.key)) {
      const kind=update.key as Kind;
      const live=lives[kind];
      if(!live || !same(stableDrawing(live.drawing),update.before)) throw Error('The live '+kind+' drawing changed. Preview again.');
      const snap=capture(next,kind,update.after,live.view);
      commits.push(live.prepare(update.after,snap.work));
      next=remember(next,snap);
      continue;
    }
    const view=session.views.find(v=>'view:'+v.id===update.key);
    const parked=session.parked.find(p=>'parked:'+p.id===update.key);
    const work=view?asWork(view):parked?.work;
    if(!work) throw Error('Saved diagram location changed.');
    const kind=work.kind;
    const rev=resolveRevision(session,work);
    if(!same(stableDrawing(materialize(rev,work)),update.before)) throw Error('Saved diagram changed. Preview again.');
    // Capture against the saved revision, not the currently visible drawing.
    const base={...next,ids:{...next.ids,[kind]:work.diagramId},heads:{...next.heads,[kind]:work}};
    const presentation=work.kind==='sequence'?{camera:work.camera,focusPath:work.display.focusPath,returnViews:work.display.returnViews}:{camera:work.camera,hierarchy:work.display};
    const snap=capture(base,kind,update.after,presentation);
    const newWork={...work,revisionId:snap.revision.revisionId};
    next={
      ...next,
      revisions: next.revisions.some(r=>r.revisionId===snap.revision.revisionId)?next.revisions:[...next.revisions,snap.revision],
      views:next.views.map(v=>view && v.id===view.id?{...v,revisionId:newWork.revisionId}:v),
      parked:next.parked.map(p=>parked && p.id===parked.id?{...p,work:newWork}:p),
      heads:next.heads[kind]?.revisionId===work.revisionId?{...next.heads,[kind]:{...next.heads[kind],revisionId:newWork.revisionId}}:next.heads,
    };
  }
  return {session:compact({...next,status:'dirty'}),commit:()=>commits.forEach(commit=>commit())};
}

// Compatibility entry point for existing Activity callers and regression tests.
export function stageActivityReassignment(session:Session,updates:CanvasUpdate[],live?:Live) {
  return stageNativeReassignment(session,updates,live?{activity:live}:{});
}
