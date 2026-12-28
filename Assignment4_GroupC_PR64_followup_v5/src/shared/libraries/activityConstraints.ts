import { readLibrary, type Library, type RecordData } from './model';
import { restoreActivity } from '../../activity/semanticPersistence';
import { freshData } from '../../activity/semanticData';
import type { ActivityEditorInput } from '../../activity/semanticIntegration';
type Data=Record<string,unknown>;
const obj=(v:unknown):Data=>v && typeof v==='object' && !Array.isArray(v)?v as Data:{};
const rows=(v:unknown):RecordData[]=>Array.isArray(v)?v:[];
const sites=(lib:Library)=>lib.usages.flatMap(usage=>rows(usage.sites).map(site=>({site,usage})));

/** Capture a native data-path interrupt whose trigger, region members and exit
 * endpoints are verified IUT sites. Unbound native cases stay native. */
export function captureActivityConstraints(library:Library,drawing:Data){
  const warnings:string[]=[];
  const context=obj(obj(obj(drawing.meta).source).context);
  const processId=context.processId;
  const edges=rows(drawing.edges).filter(e=>e.kind==='interrupt');
  if(!drawing.activityData || obj(context.library).libraryId!==library.libraryId || typeof processId!=='string'){
    if(edges.length && obj(context.library).libraryId===library.libraryId)warnings.push('AD interrupt capture requires a linked data projection.');
    return {library,warnings};
  }
  try{
    const p=restoreActivity(drawing as ActivityEditorInput);
    if(p?.path!=='data')throw Error('Unsupported AD snapshot');
    freshData(p,'smart');
    const nodes=rows(p.graph.nodes), regions=rows(p.graph.regions), index=sites(library);
    function siteFor(nodeId:unknown){
      const hits=nodes.filter(n=>n.id===nodeId);
      if(hits.length!==1)throw Error('Missing or ambiguous AD node '+nodeId);
      const node=hits[0],b=obj(node.libraryBinding);
      const entry=index.find(x=>x.site.id===b.siteId);
      if(!entry || b.libraryId!==library.libraryId || b.usageId!==entry.usage.id || b.interactionId!==entry.usage.interactionId ||
        b.conditionId!==entry.usage.conditionId || node.usageId!==entry.site.id || entry.site.processId!==processId)
        throw Error('Unverified AD occurrence '+nodeId);
      return entry.site.id;
    }
    const found=new Map<string,Data[]>();
    for(const e of rows(p.graph.edges).filter(e=>e.kind==='interrupt')){
      const region=regions.find(r=>r.id===e.interruptRegionId && r.kind==='interruptible');
      const trigger=nodes.filter(n=>n.usageId===e.triggerUsageId);
      const observer=e.triggerEdgeId===undefined?undefined:rows(p.graph.edges).find(x=>x.id===e.triggerEdgeId);
      if((e.triggerEdgeId!==undefined ? !observer : trigger.length!==1) || !region || !Array.isArray(region.members))
        throw Error('Unsupported or ambiguous AD interrupt '+e.id);
      const occurrenceId=siteFor(observer?observer.from:trigger[0].id);
      const observation=observer?{observedSourceOccurrenceId:occurrenceId,observedTargetOccurrenceId:siteFor(observer.to),observedEdgeId:observer.id}:{};
      const item={processId,occurrenceId,regionId:region.id,exitEdgeId:e.id,...observation,
        memberOccurrenceIds:region.members.map(siteFor),sourceOccurrenceId:siteFor(e.from),targetOccurrenceId:siteFor(e.to)};
      found.set(occurrenceId,[...(found.get(occurrenceId)??[]),item]);
    }
    const usages=library.usages.map(u=>({...u,sites:rows(u.sites).map(site=>{
      if(site.processId!==processId)return site;
      // Never clear a historical constraint if its occurrence is absent.
      if(!nodes.some(n=>obj(n.libraryBinding).siteId===site.id))return site;
      siteFor(nodes.find(n=>obj(n.libraryBinding).siteId===site.id)!.id);
      const next=found.get(site.id); const {activityInterrupts:_old,...rest}=site;
      return next?.length?{...rest,activityInterrupts:next}:rest;
    })}));
    return {library:JSON.stringify(usages)===JSON.stringify(library.usages)?library:readLibrary({...library,usages}),warnings};
  }catch(e){warnings.push('AD: '+(e instanceof Error?e.message:String(e)));return {library,warnings};}
}

/** Restore on a generated AD before the existing native data validator/layout.
 * All endpoint/region membership matches use stable occurrence IDs, not labels
 * or the old ordinal. Refuse conflicting native regions or ambiguous edges. */
export function restoreActivityConstraints(input:ActivityEditorInput,context:Data){
  if(!context.library || typeof context.processId!=='string')return false;
  const library=readLibrary(context.library);
  const selected=sites(library).flatMap(({site})=>rows(site.activityInterrupts)).filter(r=>r.processId===context.processId);
  if(!selected.length)return false;
  const next=structuredClone(input);
  const regions=rows(next.regions); next.regions=regions;
  function nodeFor(siteId:unknown){
    const hits=next.nodes.filter(n=>n.usageId===siteId && obj(n.libraryBinding).siteId===siteId && obj(n.libraryBinding).libraryId===library.libraryId);
    if(hits.length!==1)throw Error('Missing or ambiguous AD occurrence '+siteId);
    return hits[0].id;
  }
  const seen=new Set<string>();
  for(const r of selected){
    const from=nodeFor(r.sourceOccurrenceId),to=nodeFor(r.targetOccurrenceId),trigger=nodeFor(r.occurrenceId);
    const members=(r.memberOccurrenceIds as string[]).map(nodeFor);
    const scope=regions.find(x=>x.id===r.regionId);
    if(scope){
      if(scope.kind!=='interruptible'||!Array.isArray(scope.members)||JSON.stringify([...scope.members].sort())!==JSON.stringify([...members].sort()))
        throw Error('Conflicting native AD region '+r.regionId);
    }else regions.push({id:String(r.regionId),kind:'interruptible',members});
    if(!members.includes(trigger)||!members.includes(from)||members.includes(to))throw Error('Invalid AD interrupt scope '+r.regionId);
    const matches=next.edges.filter(e=>e.from===from && e.to===to && ['control','interrupt'].includes(String(e.kind??'control')));
    if(matches.length!==1)throw Error('Missing or ambiguous AD interrupt exit '+r.exitEdgeId);
    const edge=matches[0];
    if(seen.has(edge.id))throw Error('Duplicate AD interrupt exit '+edge.id);
    seen.add(edge.id);
    let binding:Data={triggerUsageId:r.occurrenceId};
    if(r.observedSourceOccurrenceId!==undefined){
      const a=nodeFor(r.observedSourceOccurrenceId),b=nodeFor(r.observedTargetOccurrenceId);
      const observers=next.edges.filter(e=>e.from===a && e.to===b && !e.decisionInput && ['control','interrupt'].includes(String(e.kind??'control')));
      if(observers.length!==1)throw Error('Missing or ambiguous AD observed edge '+r.observedEdgeId);
      binding={triggerEdgeId:observers[0].id};
    }
    if(edge.kind==='interrupt' && (edge.interruptRegionId!==r.regionId||edge.triggerUsageId!==binding.triggerUsageId||edge.triggerEdgeId!==binding.triggerEdgeId))
      throw Error('Conflicting native AD interrupt '+edge.id);
    Object.assign(edge,{kind:'interrupt',interruptRegionId:r.regionId,...binding});
  }
  Object.assign(input,next);
  return true;
}
