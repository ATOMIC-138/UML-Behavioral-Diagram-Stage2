import { weakControl, type WeakControl } from './weakControl';
import { verifyOrder, weakOperands } from './weakPlan';
import type { ProcessNode } from '../conversion/processLanguage';

import type { ProcessCheck } from '../conversion/processCompatibility';
import type { ActivityEditorInput } from './semanticIntegration';

// Activity-only, whole occurrences. Indices identify occurrences in this exact source, never token names.
// Participant overlap alone does not authorize ordering an entire interaction.
export interface WeakSequence {
  source: string;
  sites: { siteId?:string; usageId?:string; processId?:string; libraryId?:string; callPath?:string[]; token: string; participants: string[] }[];
  dependencies: [number, number][];
}

export function weakGraph(source: string, binding: WeakSequence, context:Record<string,unknown>={}) {
  const {root,ast,paths,returns} = weakOperands(source,context);
  if (!binding || binding.source !== source || !Array.isArray(binding.sites) ||
      !Array.isArray(binding.dependencies)) throw Error('Missing or stale dependency table');
  const sites: {id:string; token:string; start:number; end:number; participants:string[]}[] = [];
  const allowed = new Set<string>(), arcs = new Set<string>();
  const controls=new Map<number, {control:WeakControl; members:number[]}>();
  let weak = 0;
  let exposed: number | undefined;
  function visit(n: ProcessNode): number[] {
    const control=weakControl(n,source);
    if (control) {
      if (paths.has(n)) throw Error('Weak ordering needs local control boundaries outside calls.');
      const members=control.actions.flatMap(visit);
      controls.set(members[0],{control,members});
      return members;
    }
    if (n.attributes?.length || n.details?.length || n.guards?.length || n.reference)
      throw Error('Unsupported weak operand annotations');
    if (n.kind === 'group' && n.children.length === 1) return visit(n.children[0]);
    if (n.kind === 'interaction' && !n.children.length) {
      const i = sites.length, site = binding.sites[i];
      if (!site || JSON.stringify(site.callPath)!==JSON.stringify(paths.get(n)) || site.token !== n.operator.text || !Array.isArray(site.participants) ||
          !site.participants.length || new Set(site.participants).size !== site.participants.length ||
          site.participants.some(p => typeof p !== 'string' || !p.trim() || p !== p.trim()))
        throw Error('Missing participant or mismatched occurrence');
      if (returns.has(n)) exposed=i;
      sites.push({id:'a'+i, token:site.token, start:n.span.start.offset, end:n.span.end.offset,
        participants:[...site.participants]});
      return [i];
    }
    if (!['seq','par','strict'].includes(n.kind)) throw Error('Unspecified operand semantics: '+n.kind);
    if (n.kind === 'seq') weak++;
    const groups = n.children.map(visit);
    if (n.kind === 'par') return groups.flat();
    for (const [k, group] of groups.entries()) {
      const following = groups.slice(k + 1).flat();
      for (const i of group) for (const j of following) {
        (n.kind === 'seq' ? allowed : arcs).add(i + ',' + j);
      }
    }
    return groups.flat();
  }
  visit(root);
  if (!weak || sites.length !== binding.sites.length) throw Error('Expected a weak expression and exact site list');
  for (const pair of binding.dependencies) {
    if (!Array.isArray(pair) || pair.length!==2 || !pair.every(Number.isInteger) || !allowed.has(pair.join(',')))
      throw Error('Dependency must connect ordered weak operands');
    const [i,j] = pair;
    if (!sites[i].participants.some(p=>sites[j].participants.includes(p))) throw Error('Unrelated participants');
    if (arcs.has(pair.join(','))) throw Error('Duplicate dependency');
    arcs.add(pair.join(','));
  }
  // A missing explicit dependency between shared participants is ambiguous at action granularity.
  // Edges only point to later occurrences. Compute reachability once in reverse order.
  const reach = sites.map(() => new Set<number>());
  for (let i = sites.length - 1; i >= 0; i--) {
    for (let j = i + 1; j < sites.length; j++) if (arcs.has(i+','+j)) {
      reach[i].add(j);
      for (const k of reach[j]) reach[i].add(k);
    }
  }
  for (const pair of allowed) {
    const [i,j]=pair.split(',').map(Number);
    if (sites[i].participants.some(p=>sites[j].participants.includes(p)) && !reach[i].has(j))
      throw Error('Incomplete participant dependency');
  }
  // Fork only for fan-out and join only the immediate predecessors of this
  // occurrence. Independent sinks terminate locally, never at an activity final.
  const input: ActivityEditorInput = {
    nodes: sites.map(({id, token}) => ({
      id, type:'action', lane:'main', label:token, interaction:token, usageId:id,
    })),
    edges: [],
    lanes: [{id:'main', name:'', implicit:true}],
  };
  function add(id: string, type: string) {
    input.nodes.push({id, type, lane:'main'});
    return id;
  }
  function link(from:string, to:string, data:Record<string,unknown>={}) {
    input.edges.push({id:'e'+input.edges.length,kind:'control',from,to,...data});
  }

  // A choice produces one token. Never synchronize mutually exclusive arms.
  // For an initial choice with a single dependent successor, an unrelated
  // arm starts in parallel with that successor. The bypass into the merge
  // supplies the token that would otherwise come from the selected action.
  const bypass=new Set<number>();
  const connections=[...arcs].map(a=>a.split(',').map(Number));
  for (const {control,members} of controls.values()) {
    if (control.kind!=='alt') continue;
    const arms=new Set(members);
    if (connections.some(([,b])=>arms.has(b))) continue;
    const targets=new Set(connections.filter(([a])=>arms.has(a)).map(([,b])=>b));
    if (targets.size!==1) continue;
    const [target]=targets;
    for (const index of members)
      if (!arcs.has(index+','+target)) bypass.add(index);
  }
  const owner=sites.map((_,i)=>i);
  const entry=sites.map(s=>s.id), exit=[...entry];
  const exits=new Map<string,string>();
  for (const [i,{control,members}] of controls) {
    const decision=add('d'+i,'decision'), merge=add('m'+i,'merge');
    if (control.kind==='alt') {
      entry[i]=decision;
      exit[i]=merge;
      members.forEach((index,k)=>{
        owner[index]=i;
        const guard={label:'['+control.labels[k]+']'};
        if (bypass.has(index)) {
          const split=add('b'+index,'fork');
          link(decision,split,guard);
          link(split,merge);
          link(split,sites[index].id);
          link(sites[index].id,add('end'+index,'flowFinal'));
        } else {
          link(decision,sites[index].id,guard);
          link(sites[index].id,merge);
        }
      });
    } else {
      entry[i]=merge;
      exit[i]=decision;
      link(merge,decision);
      link(decision,sites[i].id,{label:'['+control.label+']',
        ...(control.bounds && {loopBounds:control.bounds})});
      link(sites[i].id,merge);
      exits.set(decision,'[else]');
    }
  }
  const units=sites.map((_,i)=>i).filter(i=>owner[i]===i);
  const incoming=sites.map(()=>0), outgoing=sites.map(()=>0);
  const pairs=new Map<string,[number,number]>();
  for (const [a,b] of connections) {
    const i=owner[a], j=owner[b];
    if (pairs.has(i+','+j)) continue;
    for (const left of controls.get(i)?.members??[i])
      for (const right of controls.get(j)?.members??[j])
        if (!bypass.has(left) && !arcs.has(left+','+right))
          throw Error('Weak ordering needs branch-specific dependencies. A global barrier is unsafe.');
    pairs.set(i+','+j,[i,j]);
    outgoing[i]++;
    incoming[j]++;
  }
  function connect(from:string,to:string) {
    const label=exits.get(from);
    link(from,to,label?{label}:{});
  }
  const starts=entry.map((id,i)=>incoming[i]>1?add('j'+i,'join'):id);
  const ends=exit.map((id,i)=>outgoing[i]>1?add('f'+i,'fork'):id);
  const roots=units.filter(i=>incoming[i]===0);
  const init=add('start','initial');
  const first=roots.length>1?add('startFork','fork'):init;
  if (first!==init) link(init,first);
  roots.forEach(i=>link(first,entry[i]));
  for (const i of units) {
    if (starts[i]!==entry[i]) link(starts[i],entry[i]);
    if (ends[i]!==exit[i]) connect(exit[i],ends[i]);
    if (i===exposed) {
      input.nodes.push({id:'return',type:'connector',lane:'main',label:'C',continuation:true});
      connect(exit[i],'return');
    } else if (outgoing[i]===0) connect(exit[i],add('end'+i,'flowFinal'));
  }
  for (const [i,j] of pairs.values()) connect(ends[i],starts[j]);
  return {ast, sites, input};
}

// This only adapts AD generation with an explicit table. It does not alter
// the parser's capabilities or enable cross-diagram conversion.
export function activityCheck(result: ProcessCheck, context: Record<string,unknown>): ProcessCheck {
  if (result.target !== 'AD' || !result.validSyntax) return result;
  if (context.weakSequence === undefined) {
    if (!result.diagnostics.some(d=>d.code==='PROCESS_UNSUPPORTED' && d.text==='seq')) return result;
    return {...result,diagnostics:result.diagnostics.map(d=>d.code==='PROCESS_UNSUPPORTED' && d.text==='seq'
      ? {...d,message:'AD seq needs occurrence dependencies. 請先使用「設定 seq 弱序」確認每個動作的參與者及相依關係。'}
      : d)};
  }
  const diagnostics = result.diagnostics.filter(d => !(d.code === 'PROCESS_UNSUPPORTED' && d.text === 'seq'));
  if (diagnostics.some(d => d.severity !== 'warning')) return result;
  weakGraph(result.source, context.weakSequence as WeakSequence,context);
  return {...result, diagnostics, compatible:true};
}

// The expression and exact table are saved as source data. Re-parse to check
// operand spans, repeated occurrences and every arc on restore and model edits.
export function verifyWeak(input: ActivityEditorInput, source: string, context: Record<string,unknown>) {
  if (context.weakSequence === undefined) return;
  const {input:expected} = weakGraph(source, context.weakSequence as WeakSequence,context);
  verifyOrder(source,context);
  const sites = (context.weakSequence as WeakSequence).sites;
  const nodes = new Map(input.nodes.map(n=>[n.id,n]));
  const edges = new Map(input.edges.map(e=>[e.id,e]));
  if (input.nodes.length !== expected.nodes.length || input.edges.length !== expected.edges.length ||
    expected.nodes.some((n,i)=>{
      const v=nodes.get(n.id);
      return !v || v.type!==n.type ||
        (n.type==='connector' && (v.label!==n.label || v.continuation!==true)) || v.interaction!==n.interaction || v.usageId!==(sites[i]?.siteId ?? n.usageId) ||
        (sites[i]?.siteId !== undefined && (v.libraryBinding as {siteId?:string})?.siteId !== sites[i].siteId);
    }) || expected.edges.some(e=>{
      const v=edges.get(e.id);
      return !v || v.kind!==e.kind || v.from!==e.from || v.to!==e.to ||
        (e.label!==undefined && v.label!==e.label) ||
        JSON.stringify(v.loopBounds)!==JSON.stringify(e.loopBounds);
    })) throw Error('Weak sequence changed. Update its occurrence table and regenerate.');
}
