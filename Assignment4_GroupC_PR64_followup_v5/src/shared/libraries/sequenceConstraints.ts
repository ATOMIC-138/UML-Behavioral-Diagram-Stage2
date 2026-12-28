import { readLibrary, type Library, type RecordData } from './model';
import { resolve } from '../../sequence/contracts/foundation.js';
import { checkOrdering } from '../../sequence/features/ordering/index.js';

type Data = Record<string, unknown>;
const object = (v: unknown): Data => v && typeof v === 'object' && !Array.isArray(v) ? v as Data : {};
const list = (v: unknown): RecordData[] => Array.isArray(v) ? v : [];

/**
 * Capture native SD GeneralOrdering constraints between published message ends.
 * A message site is not itself an event: preserve send/receive separately.
 * Native IDs are addresses, not exchange IDs, and must not be remapped on import.
 * Other native endpoints remain in the SD snapshot; report them instead of
 * inventing an executable message or guessing a link by label.
 */
export function captureSequenceConstraints(library: Library, drawing: Data) {
  const diagramId = drawing.diagramId;
  if (typeof diagramId !== 'string' || !diagramId || !Array.isArray(drawing.messages))
    return {library, warnings: [] as string[]};
  const warnings: string[] = [];
  const sites = library.usages.flatMap(usage => list(usage.sites).map(site => ({site, usage})));
  const byOwner = new Map<string, Data[]>();
  function endpoint(raw: unknown) {
    const target = object(raw);
    if (target.kind !== 'message' || !['send','receive'].includes(String(target.end))) return;
    const messages = list(drawing.messages).filter(m => m.id === target.id);
    if (messages.length !== 1) return;
    const message = messages[0];
    // A found/lost message may not have both native ends.
    if (!Array.isArray(drawing.lifelines) || !resolve(drawing, target)) return;
    const candidates = sites.filter(({site,usage}) => {
      if (message.siteId) {
        if (site.id !== message.siteId || (site.diagramId && site.diagramId !== diagramId) ||
            (site.element && site.element !== message.id)) return false;
        const link=object(object(object(drawing.meta).context).libraryLink);
        return site.processId
          ? link.libraryId === library.libraryId && link.processId === site.processId && usage.interactionId === message.interaction
          : String(site.diagram).toUpperCase() === 'SD';
      }
      return site.legacy && String(site.diagram).toUpperCase() === 'SD' &&
        site.diagramId === diagramId && site.element === message.id &&
        site.localId === (message.interaction ?? message.id);
    });
    if (candidates.length !== 1) return;
    return {siteId:candidates[0].site.id, end:target.end, element:message.id};
  }
  const records = list(object(object(drawing.meta).afo).records).filter(r => r.kind === 'ordering');
  // Only an identified owner from this drawing may replace its saved metadata.
  const owned = new Set(list(drawing.messages).flatMap(message =>
    ['send','receive'].flatMap(end => { const hit=endpoint({kind:'message',id:message.id,end}); return hit?[hit.siteId]:[]; })));
  const seen = new Set<string>();
  for (const row of records) {
    if (!row.id || seen.has(row.id)) { warnings.push('Duplicate native SD ordering: '+row.id); continue; }
    seen.add(row.id);
    const targets = Array.isArray(row.targets) ? row.targets : [];
    const before = endpoint(targets[0]), after = endpoint(targets[1]);
    const scope = object(row.scope);
    if (targets.length !== 2 || !before || !after ||
        (row.scope != null && (!['frame','operand'].includes(String(scope.kind)) || !resolve(drawing,scope)))) {
      warnings.push('SD '+diagramId+' ordering '+row.id+': unresolved or unsupported native endpoint/scope');
      continue;
    }
    const item = { nativeOrderingId:row.id, diagramId,
      beforeOccurrenceId:before.siteId, beforeEnd:before.end, beforeElement:before.element,
      afterOccurrenceId:after.siteId, afterEnd:after.end, afterElement:after.element,
      scope:row.scope == null ? null : {kind:scope.kind, element:scope.id} };
    const existing = byOwner.get(before.siteId) ?? [];
    existing.push(item);
    byOwner.set(before.siteId,existing);
  }
  // Do not erase previously published constraints if the current native revision
  // cannot be resolved. The caller reports the incomplete capture.
  if (warnings.length) return {library,warnings};
  const usages=library.usages.map(usage=>({...usage,sites:list(usage.sites).map(site=>{
    if (!owned.has(site.id)) return site;
    const retained = Array.isArray(site.sequenceOrderings)
      ? site.sequenceOrderings.filter(item=>object(item).diagramId!==diagramId) : [];
    const next=[...retained,...(byOwner.get(site.id)??[])];
    if (!next.length && site.sequenceOrderings===undefined) return site;
    const {sequenceOrderings:_old,...rest}=site;
    return next.length?{...rest,sequenceOrderings:next}:rest;
  })}));
  return {library:JSON.stringify(usages)===JSON.stringify(library.usages)?library:readLibrary({...library,usages}),warnings};
}

/** Apply portable message-end orderings to a native drawing. No executable
 * message is synthesized. A copied process can use the remapped site IDs;
 * a scoped record requires the same explicitly identified native scope. */
export function restoreSequenceConstraints(library:Library,drawing:Data,portable=false):Data {
  const diagramId=drawing.diagramId;
  const link=object(object(object(drawing.meta).context).libraryLink);
  const sites=library.usages.flatMap(u=>list(u.sites).map(site=>({site,usage:u})));
  const messages=list(drawing.messages);
  const rows=sites.flatMap(({site})=>list(site.sequenceOrderings));
  const exact=rows.filter(r=>r.diagramId===diagramId && (messages.some(m=>m.siteId===r.beforeOccurrenceId)||
    sites.some(({site})=>site.id===r.beforeOccurrenceId && site.diagramId===diagramId)));
  const candidates=portable && link.libraryId===library.libraryId && typeof link.processId==='string'
    ? rows.filter(r=>sites.some(({site})=>site.id===r.beforeOccurrenceId && site.processId===link.processId)) : [];
  const selected=exact.length?exact:candidates;
  if(!selected.length)return drawing;
  if(!exact.length && new Set(selected.map(r=>r.diagramId)).size>1)
    throw Error('Several SD source diagrams contain orderings; select the original diagram.');
  function target(siteId:unknown,end:unknown) {
    const entry=sites.find(({site})=>site.id===siteId);
    if(!entry)throw Error('Missing SD occurrence '+siteId);
    const {site,usage}=entry;
    const matches=messages.filter(m=>{
      if(m.siteId===siteId) return site.processId
        ? link.libraryId===library.libraryId && link.processId===site.processId && m.interaction===usage.interactionId
        : site.diagramId===diagramId && site.element===m.id;
      return !m.siteId && site.legacy && site.diagramId===diagramId && site.element===m.id && site.localId===(m.interaction??m.id);
    });
    if(matches.length!==1)throw Error('Missing or ambiguous SD occurrence '+siteId);
    const t={kind:'message',id:matches[0].id,end};
    if(!resolve(drawing,t))throw Error('Missing native message end '+siteId+' '+end);
    return t;
  }
  const next=structuredClone(drawing), meta=object(next.meta); next.meta=meta;
  const afo=object(meta.afo); meta.afo=afo;
  afo.version??=1; afo.records??=[];
  const records=list(afo.records);
  const seen=new Set();
  for(const row of selected){
    if(seen.has(row.nativeOrderingId))throw Error('Duplicate portable SD ordering '+row.nativeOrderingId);
    seen.add(row.nativeOrderingId);
    const scope=object(row.scope);
    const resolvedScope=row.scope===null?null:{kind:scope.kind,id:scope.element};
    if(resolvedScope && !resolve(next,resolvedScope))throw Error('Missing native SD scope '+scope.element);
    const r={id:row.nativeOrderingId,kind:'ordering',targets:[target(row.beforeOccurrenceId,row.beforeEnd),target(row.afterOccurrenceId,row.afterEnd)],...(resolvedScope?{scope:resolvedScope}:{})};
    const existing=records.find(x=>x.kind==='ordering' && x.id===r.id);
    if(existing){
      if(JSON.stringify(existing.targets)!==JSON.stringify(r.targets)||JSON.stringify(existing.scope??null)!==JSON.stringify(resolvedScope))
        throw Error('Conflicting native SD ordering '+r.id);
    }else records.push(r as RecordData);
  }
  checkOrdering(next);
  return next;
}
