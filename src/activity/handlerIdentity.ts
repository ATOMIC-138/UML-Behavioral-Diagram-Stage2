import type { ActivityEditorInput, ActivityProjection } from './semanticIntegration';

type Row = Record<string,unknown> & {id:string};
type Identity = {source:string;ids:Record<string,string>;usages:Record<string,string>};
const regions=(d:ActivityEditorInput):Row[]=>Array.isArray(d.regions)?d.regions:[];
const all=(d:ActivityEditorInput)=>[...d.nodes,...regions(d),...d.edges];

// Only a verified library site can disambiguate repeated tokens.
// The local identity table never supplies site IDs.
export function handlerIdentity(before:ActivityEditorInput, after:ActivityEditorInput, source:string):Identity {
  const ids:Record<string,string>={}, usages:Record<string,string>={};
  const input=(n:Row)=>JSON.stringify([n.type,n.interaction,(n.libraryBinding as Row|undefined)?.siteId]);
  function match(prev:Row[],next:Row[],key:(n:Row)=>string){
    for(const n of next){
      const candidates=prev.filter(old=>key(n)===key(old));
      const unique=next.filter(other=>key(other)===key(n)).length===1;
      if(n.interaction && candidates.length && (!unique||candidates.length!==1))
        throw Error('Repeated interaction. Bind individual occurrences in the source before restructuring.');
      const old=unique&&candidates.length===1?candidates[0]:undefined;
      const id=ids[n.id]=old?.id??crypto.randomUUID();
      if(n.interaction && !n.libraryBinding) usages[id]=typeof old?.usageId==='string'?old.usageId:crypto.randomUUID();
    }
  }
  match(before.nodes,after.nodes,input);
  const regionKey=(r:Row)=>JSON.stringify([r.kind,(r.members as string[]).slice().sort()]);
  const mappedRegions=regions(after).map(r=>({...r,members:(r.members as string[]).map(m=>ids[m])}));
  match(regions(before),mappedRegions,regionKey);
  const edgeKey=(e:Row)=>JSON.stringify([e.kind,e.from,e.to,(e.handler as Row|undefined)?.event]);
  match(before.edges,after.edges.map(e=>({...e,from:ids[String(e.from)],to:ids[String(e.to)]})),edgeKey);
  return {source,ids,usages};
}

function map(value:unknown):value is Record<string,string>{
  return !!value && typeof value==='object' && !Array.isArray(value) &&
    Object.values(value).every(v=>typeof v==='string' && /^(?:[ner][1-9]\d*|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(v));
}
export function verifyHandlerIdentity(input:ActivityEditorInput,source:string,raw:unknown) {
  if(raw===undefined)return;
  const {ids,usages,source:owner}=(raw||{}) as Identity;
  if(!map(ids)||!map(usages)||owner!==source)throw Error('Invalid handler identity table.');
  const entities=all(input);
  const keys=[...Object.values(ids),...Object.values(usages),
    ...input.nodes.filter(n=>n.libraryBinding).map(n=>String(n.usageId))];
  if(Object.keys(ids).length!==entities.length || new Set(keys).size!==keys.length ||
     Object.keys(usages).length!==input.nodes.filter(n=>n.interaction && !n.libraryBinding).length)
    throw Error('Stale or duplicate handler identities.');
  for(const [prefix,rows] of [['n',input.nodes],['r',regions(input)],['e',input.edges]] as const) {
    const expected=new Set(rows.map((_,i)=>ids[prefix+(i+1)]));
    if(rows.some(n=>!expected.delete(n.id)))throw Error('Inconsistent handler identities.');
  }
  for(const n of input.nodes)if(n.interaction && !n.libraryBinding){
    if(!Object.hasOwn(usages,n.id))throw Error('Missing handler occurrence.');
    n.usageId=usages[n.id];
  }
}

// Removing the final wrapper switches back to the ordinary semantic model.
// Rekey both its graph and the PA baseline, leaving text and definitions alone.
export function restorePlainIdentity(p:Extract<ActivityProjection,{path:'semantic'}>,identity:Identity){
  const {ids,usages}=identity,d=p.document;
  if(d.paBaseline?.usagePins.length || d.interruptBindings?.length || d.interruptibleRegions?.length)
    throw Error('Reconcile typed bindings in the source first.');
  const usage=new Map(d.nodes.flatMap(n=>n.kind==='action'?[[n.occurrence.usageId,usages[ids[n.id]]] as const]:[]));
  p.bindings=p.bindings.map(b=>({...b,usageId:usage.get(b.usageId)!,
    ...(b.nodeId && {nodeId:ids[b.nodeId]})}));
  p.document={...d,
    nodes:d.nodes.map(n=>n.kind==='action'?{...n,id:ids[n.id],
      occurrence:{...n.occurrence,usageId:usages[ids[n.id]]}}:{...n,id:ids[n.id]}),
    edges:d.edges.map(e=>{
      if(e.kind!=='control')throw Error('Keep typed flow endpoints in the source.');
      return {...e,id:ids[e.id],source:{...e.source,nodeId:ids[e.source.nodeId]},
        target:{...e.target,nodeId:ids[e.target.nodeId]}};
    }),
    ...(d.paBaseline && {paBaseline:{...d.paBaseline,controlEdges:d.paBaseline.controlEdges.map(e=>({
      ...e,id:ids[e.id],sourceNodeId:ids[e.sourceNodeId],targetNodeId:ids[e.targetNodeId]}))}})
  };
}
