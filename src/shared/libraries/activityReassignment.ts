import type { Library, RecordData } from './model';
import { readLibrary, libraryIssues } from './model';
import type { Canvas, Occurrence } from './occurrences';
import { restoreActivity } from '../../activity/semanticPersistence';
import { freshData } from '../../activity/semanticData';
import type { ActivityEditorInput } from '../../activity/semanticIntegration';
import { contextIdentity } from '../../activity/semanticDocument';

type Data = Record<string, unknown>;
type Change = { key: string; before: Data; after: Data };
export type CanvasUpdate = Change;
const object = (x: unknown): Data => x && typeof x === 'object' && !Array.isArray(x) ? x as Data : {};
const rows = (x: unknown): RecordData[] => Array.isArray(x) ? x as RecordData[] : [];
const same = (a: unknown,b: unknown) => contextIdentity(a) === contextIdentity(b);
const guard = (x: unknown) => typeof x === 'string' ? x.trim().replace(/^\[(.*)\]$/s,'$1').trim() : '';
const find = (lib: Library, kind: 'interactions' | 'conditions', id: unknown) => lib[kind].find(r=>r.id===id);

function patchActivity(canvas: Canvas, occurrences: Occurrence[], before: Library, after: Library, usageId: string, sharedEdit=false): Change {
  const original = stableDrawing(canvas.drawing);
  const fail = (why: string): never => { throw Error(canvas.location + ': ' + why); };
  const oldUsage = before.usages.find(u=>u.id===usageId)!;
  const newUsage = after.usages.find(u=>u.id===usageId)!;
  const oldBehavior = find(before,'interactions',oldUsage.interactionId)!;
  const newBehavior = find(after,'interactions',newUsage.interactionId)!;
  const oldCondition = find(before,'conditions',oldUsage.conditionId);
  const newCondition = find(after,'conditions',newUsage.conditionId);

  // Data projections persist both the native layout and a validated semantic graph.
  // Other native paths (handlers, legacy and semantic-only) require their own editor adapters.
  if (!original.activityData) fail('This Activity projection needs a native editor rebind.');
  const oldProjection = restoreActivity(original as ActivityEditorInput);
  if (oldProjection?.path !== 'data') return fail('Unsupported Activity projection.');
  freshData(oldProjection,'smart');
  const next = structuredClone(original);
  const graph = object(object(next.activityData).graph);
  const context = object(object(object(next.meta).source).context);
  const cached = readLibrary(context.library);
  const cacheMatches=(kind:'interactions'|'conditions',old:RecordData|undefined,target:RecordData|undefined,id:unknown)=>
    same(find(cached,kind,id),old) || (sharedEdit && old?.id===target?.id && same(find(cached,kind,id),target));
  // Constraint captures can be published without changing a drawing's action binding.
  // Ignore only these out-of-band site metadata fields in a stale binding check.
  const bindingRow=(u:RecordData|undefined)=>u&&({...u,sites:rows(u.sites).map(({activityInterrupts:_a,sequenceOrderings:_s,...site})=>site)});
  if (cached.libraryId!==before.libraryId || !same(bindingRow(cached.usages.find(u=>u.id===usageId)),bindingRow(oldUsage)) ||
      !cacheMatches('interactions',oldBehavior,newBehavior,oldUsage.interactionId) ||
      !cacheMatches('conditions',oldCondition,newCondition,oldUsage.conditionId))
    fail('The cached Activity library is stale. Reload it before reassignment.');
  if (!same(oldCondition?.triggers ?? [],newCondition?.triggers ?? []))
    fail('Activity event/trigger changes require the native editor.');
  // Preserve unrelated cached records rather than replacing this drawing's entire context.
  const upsert = (items: RecordData[], row: RecordData) => items.some(i=>i.id===row.id)
    ? items.map(i=>i.id===row.id?row:i) : [...items,row];
  const updated = readLibrary({...cached,
    usages:cached.usages.map(u=>u.id===usageId?newUsage:u),
    interactions: upsert(cached.interactions,newBehavior),
    conditions:newCondition?upsert(cached.conditions,newCondition):cached.conditions,
  });
  const issues=libraryIssues(updated);
  if(issues.length) fail(issues.join(', '));
  // Updating an existing target record could silently change other uses in this snapshot.
  for (const [kind,target] of [['interactions',newBehavior],['conditions',newCondition]] as const) {
    if (target && find(cached,kind,target.id) && !same(find(cached,kind,target.id),target) &&
        !(sharedEdit && target.id===(kind==='interactions'?oldBehavior.id:oldCondition?.id) &&
          same(find(cached,kind,target.id),kind==='interactions'?oldBehavior:oldCondition)))
      fail('The replacement record changed in the shared library; reload the diagram.');
  }
  context.library=updated;
  const nodes=rows(next.nodes), semanticNodes=rows(graph.nodes);
  const edges=rows(next.edges), semanticEdges=rows(graph.edges);
  for(const occurrence of occurrences) {
    const node=nodes.find(n=>n.id===occurrence.element);
    const semantic=semanticNodes.find(n=>n.id===occurrence.element);
    if (!node || !semantic) return fail('Activity occurrence is missing.');
    const b=object(node.libraryBinding);
    if(b.libraryId!==before.libraryId || b.usageId!==usageId || b.siteId!==occurrence.id ||
       b.interactionId!==oldUsage.interactionId || b.conditionId!==oldUsage.conditionId ||
       !same(b,semantic.libraryBinding)) fail('Activity occurrence binding is stale.');
    if (oldUsage.interactionId!==newUsage.interactionId && edges.some(e=>
      object(e.handler).triggerNodeId===node.id || e.triggerUsageId===occurrence.id))
      fail('An interrupt or handler trigger requires native event synchronization.');
    const binding={...b,interactionId:newUsage.interactionId,conditionId:newUsage.conditionId};
    node.libraryBinding=structuredClone(binding); semantic.libraryBinding=structuredClone(binding);
    // Preserve explicit per-site names and locally edited labels.
    if (oldBehavior.name!==newBehavior.name && !Object.hasOwn(object(b.bindings),'name') &&
        node.label===(oldBehavior.name ?? node.interaction)) {
      node.label=newBehavior.name ?? node.interaction; semantic.label=node.label;
    }
    const token=String(node.interaction ?? '');
    const defaults=object(object(context.interactions)[token]);
    if (oldBehavior.name!==newBehavior.name && defaults.label===(oldBehavior.name ?? token))
      defaults.label=newBehavior.name ?? token;
    if(guard(oldCondition?.guard)!==guard(newCondition?.guard)) {
      const incoming=edges.filter(e=>e.to===node.id && (e.kind===undefined || e.kind==='control'));
      const edge=incoming[0];
      const semanticEdge=semanticEdges.find(e=>e.id===edge?.id);
      if(incoming.length!==1 || !semanticEdge || edge.decisionInput || edge.triggerEdgeId ||
         (edge.conditionId!==undefined && edge.conditionId!==oldUsage.conditionId) ||
         (guard(edge.label) && guard(edge.label)!==guard(oldCondition?.guard)))
        return fail('Cannot identify an unambiguous entry control flow for the shared guard.');
      const value=guard(newCondition?.guard);
      if(Object.hasOwn(edge,'guard')) {
        if(value) edge.guard=value; else delete edge.guard;
      }
      for(const e of [edge,semanticEdge]) {
        if(value) e.label='['+value+']'; else delete e.label;
        if(e.conditionId!==undefined) {
          if(newUsage.conditionId===null) delete e.conditionId; else e.conditionId=newUsage.conditionId;
        }
      }
    }
  }
  // Restore and validate before any project or editor state can change.
  const projection=restoreActivity(next as ActivityEditorInput);
  if(projection?.path!=='data') return fail('Activity snapshot validation failed.');
  freshData(projection,'smart');
  return {key:canvas.key,before:original,after:next};
}

// The native exporter stamps a new time on every read; it is not content.
export function stableDrawing(drawing: Data) {
  const copy=structuredClone(drawing);
  delete object(copy.meta).savedAt;
  delete copy.savedAt;
  return copy;
}

export function planActivityUpdates(before: Library, after: Library, usageId: string, entries: Occurrence[], sharedEdit=false) {
  const groups=new Map<Canvas,Occurrence[]>();
  for(const e of entries) if(e.canvas?.kind==='activity') groups.set(e.canvas,[...(groups.get(e.canvas)??[]),e]);
  return [...groups].map(([canvas,occurrences])=>patchActivity(canvas,occurrences,before,after,usageId,sharedEdit));
}
