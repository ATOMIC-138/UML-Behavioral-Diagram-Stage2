import {readLibrary, type RecordData} from '../shared/libraries/model';
import {parseProcess, type ProcessNode} from '../conversion/processLanguage';

type Request = {
  action: 'add' | 'replace' | 'remove';
  index?: number;
  scope?: number;
  kind?: string;
  event?: string;
  body?: string;
};
const kinds = ['interrupt','accept','catch'];

// Use source spans rather than searching for a token. Two identical actions
// or events can occupy different scopes in the same expression.
export function handlerPlan(source: string) {
  const parsed = parseProcess(source);
  if (!parsed.ast || parsed.diagnostics.length) throw Error('Expected a single valid Activity expression.');
  const scopes: {start:number;end:number;text:string}[] = [];
  const handlers: {start:number;end:number;innerStart:number;innerEnd:number;
    kind:string;event:string;body:string;count:number;ordinal:number;entries:string[]}[] = [];
  const span = (n: ProcessNode) => ({start:n.span.start.offset,end:n.span.end.offset,
    text:source.slice(n.span.start.offset,n.span.end.offset)});
  function walk(node: ProcessNode) {
    const expr=span(node);
    if (node.kind!=='marker' && node.kind!=='group') scopes.push(expr);
    const attr=node.attributes?.[0];
    if (node.kind==='region' && node.attributes?.length===1 && attr && kinds.includes(attr.text)) {
      const inner=span(node.children[0]);
      const entries=attr.bodies.map((b,i)=>attr.values[i].text+': '+span(b).text);
      attr.bodies.forEach((b,i)=>{
        const token=attr.values[i].text;
        handlers.push({...expr,innerStart:inner.start,innerEnd:inner.end,kind:attr.text,
          event:attr.text==='catch'?JSON.parse(token):token,body:span(b).text,
          count:entries.length,ordinal:i,entries});
      });
    }
    node.children.forEach(walk);
  }
  walk(parsed.ast);
  return {scopes,handlers};
}

export function changeHandler(source:string, request:Request): string {
  const {scopes,handlers}=handlerPlan(source);
  const index=request.index ?? -1;
  const active=request.action==='add'?undefined:handlers[index];
  if (request.action!=='add' && !active) throw Error('Select a handler.');
  const scope=scopes[request.scope ?? -1];
  const wrap=(kind:string,entries:string[],text:string)=>'(['+kind+'['+entries.join(', ')+']]: '+text+')';
  const replace=(from:number,to:number,value:string)=>source.slice(0,from)+value+source.slice(to);
  const body=request.body?.trim() ?? '';
  const event=request.event?.trim() ?? '';
  const kind=request.kind ?? '';
  let entry='';
  if (request.action!=='remove'){
    const parsed=parseProcess(body);
    if (!kinds.includes(kind) || !event || /[\r\n]/.test(event) || !parsed.ast || parsed.diagnostics.length ||
        (kind!=='catch' && !/^[A-Za-z_]\w*$/.test(event))) throw Error('Invalid handler kind, event or body.');
    entry=(kind==='catch'?JSON.stringify(event):event)+': '+body;
  }
  let next:string;
  if (active) {
    const inner=source.slice(active.innerStart,active.innerEnd);
    const remaining=active.entries.filter((_,i)=>i!==active.ordinal);
    if (request.action==='remove') {
      next=replace(active.start,active.end,remaining.length?wrap(active.kind,remaining,inner):inner);
    } else if (!scope || scope.start===active.innerStart && scope.end===active.innerEnd) {
      if (remaining.length && active.kind!==kind) throw Error('Separate sibling handlers before changing kind.');
      remaining.splice(active.ordinal,0,entry);
      next=replace(active.start,active.end,wrap(kind,remaining,inner));
    } else {
      if (remaining.length) throw Error('A sibling shares this scope.');
      if (scope.start>=active.innerStart && scope.end<=active.innerEnd) {
        const moved=source.slice(active.innerStart,scope.start)+wrap(kind,[entry],scope.text)+source.slice(scope.end,active.innerEnd);
        next=replace(active.start,active.end,moved);
      } else if (scope.end<=active.start || scope.start>=active.end) {
        next=source;
        for (const part of [{...active,value:inner},{...scope,value:wrap(kind,[entry],scope.text)}].sort((a,b)=>b.start-a.start))
          next=next.slice(0,part.start)+part.value+next.slice(part.end);
      } else if (scope.start<=active.start && scope.end>=active.end) {
        next=replace(scope.start,scope.end,wrap(kind,[entry],
          source.slice(scope.start,active.start)+inner+source.slice(active.end,scope.end)));
      } else throw Error('Overlapping protected scopes.');
    }
  } else {
    if (!scope) throw Error('Select the protected scope.');
    next=replace(scope.start,scope.end,wrap(kind,[entry],scope.text));
  }
  const result=handlerPlan(next);
  if (result.handlers.length!==handlers.length+(active?request.action==='remove'?-1:0:1))
    throw Error('Unexpected change to handler scope.');
  return next;
}

// Only a private AD snapshot changes. Remap source spans after proving
// that the protected occurrence sequence has not changed.
export function handlerContext(context:Record<string,unknown>, before:string, after:string) {
  const snapshot=structuredClone(context);
  if (!context.library && !context.processId) return snapshot;
  const library=readLibrary(snapshot.library);
  const process=library.processes.find(p=>p.id===context.processId);
  if (!process || process.expression!==before || (process.references as unknown[]).length)
    throw Error('Reload the owner. Process calls require explicit rebinding.');
  function sequence(source:string) {
    const parsed=parseProcess(source);
    if (!parsed.ast || parsed.diagnostics.length) throw Error('Check the Activity expression.');
    const core:ProcessNode[]=[], handlers=new Set<string>();
    function visit(node:ProcessNode,handler:boolean) {
      if (node.kind==='ref') throw Error('Rebind process calls in the Process Library.');
      if (node.kind==='interaction') {
        if (handler) handlers.add(node.operator.text);
        else core.push(node);
      }
      node.children.forEach(c=>visit(c,handler));
      node.attributes?.forEach(a=>{
        a.bodies.forEach(b=>visit(b,true));
        a.values.forEach(v=>handlers.add(v.text));
      });
    }
    visit(parsed.ast,false);
    return {core,handlers};
  }
  const old=sequence(before), next=sequence(after);
  if (old.core.length!==next.core.length || old.core.some((n,i)=>n.operator.text!==next.core[i].operator.text))
    throw Error('Protected occurrences changed. Rebind individual sites.');
  const bound=new Set<ProcessNode>();
  for (const usage of library.usages) for (const site of usage.sites as RecordData[]) {
    if (site.processId!==process.id) continue;
    const index=old.core.findIndex(n=>n.operator.text===site.token &&
      n.operator.span.start.offset===site.start && n.operator.span.end.offset===site.end);
    if (index<0 || bound.has(old.core[index]) || old.handlers.has(String(site.token)) || next.handlers.has(String(site.token)))
      throw Error('Ambiguous handler occurrence. Rebind site '+site.id+' in the Process Library.');
    bound.add(old.core[index]);
    const span=next.core[index].operator.span;
    site.start=span.start.offset;
    site.end=span.end.offset;
  }
  process.expression=after;
  return {...snapshot,library};
}
