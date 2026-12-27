import { weakControl } from './weakControl';
import { parseProcess, type ProcessNode } from '../conversion/processLanguage';
import { readLibrary, type RecordData } from '../shared/libraries/model';
import type { WeakSequence } from './weakSequence';

type Context = Record<string,unknown>;
const row = (value: unknown): Context =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Context : {};

// Only expand local, unconditional actions for ordering. Keep every
// call site distinct. Shared references need per-invocation IUT identity.
export function weakOperands(source:string, context:Context) {
  const returns = new Set<ProcessNode>();
  const paths = new Map<ProcessNode, string[]>();
  const {ast, diagnostics} = parseProcess(source);
  if (!ast || diagnostics.length) throw Error('Check the process syntax first.');
  let budget = 1024;
  function expand(node:ProcessNode, path:string[], active:string[], tail:boolean):ProcessNode {
    if (--budget<0 || active.length>32) throw Error('Weak ordering expansion limit exceeded.');
    if (node.kind==='ref' && node.reference && !node.attributes?.length &&
        !node.guards?.length && !node.details?.length) {
      const name=node.reference.text;
      const def=row(row(context.definitions)[name]);
      if (context.library || def.kind!=='AD' || typeof def.source!=='string' ||
          Object.keys(def).some(k=>!['kind','source'].includes(k)) || active.includes(name))
        throw Error('Weak ordering requires a non-recursive local action definition for '+name);
      const body=parseProcess(def.source);
      if (!body.ast || body.diagnostics.length) throw Error('Weak ordering cannot parse '+name);
      const key=JSON.stringify([name,node.reference.span.start.offset,def.source]);
      return expand(body.ast,[...path,key],[...active,name],tail);
    }
    // Only a local call at the exposed end of the expression can return
    // straight to C here. In a par, earlier operand or compound body the
    // enclosing continuation would need a separate binding.
    const [action,marker]=node.children;
    if (tail && path.length && node.kind==='strict' && node.operator.text==='.' &&
        node.children.length===2 && action.kind==='interaction' &&
        marker.kind==='marker' && ['C','©'].includes(marker.operator.text) &&
        !node.guards?.length && !node.attributes?.length && !node.details?.length) {
      const result=expand(action,path,active,false);
      returns.add(result);
      return result;
    }
    const result={...node, children:node.children.map((child,i)=>expand(child,path,active,
      tail && (node.kind==='group' || node.kind==='seq') && i===node.children.length-1))};
    if (path.length) paths.set(result,path);
    return result;
  }
  return {ast, root:expand(ast,[],[],true),paths,returns};
}

export function weakPlan(source: string, context: Context) {
  const {root,paths}=weakOperands(source,context);
  const library = context.library && context.processId ? readLibrary(context.library) : undefined;
  if (library && !library.processes.some(p => p.id === context.processId && p.expression === source))
    throw Error('Reload the selected process. The expression has changed.');
  const records = library?.usages.flatMap(usage => (usage.sites as RecordData[])
    .filter(site => site.processId === context.processId)
    .map(site => ({site, usage}))) ?? [];
  const candidates: [number, number][] = [];
  const sites: WeakSequence['sites'] = [];
  let hasWeak = false;
  function visit(n: ProcessNode): number[] {
    const control=weakControl(n,source);
    if (control) {
      if (paths.has(n)) throw Error('Weak ordering needs local control boundaries outside calls.');
      return control.actions.flatMap(visit);
    }
    if (n.attributes?.length || n.guards?.length || n.details?.length || n.reference)
      throw Error('Weak ordering needs explicit occurrence boundaries for ' + n.kind);
    if (n.kind === 'interaction') {
      const {text:token, span} = n.operator;
      const matching = records.filter(({site}) => site.token === token &&
        site.start === span.start.offset && site.end === span.end.offset);
      if (matching.length > 1) throw Error('Ambiguous interaction usage at ' + span.start.offset);
      const match = matching[0];
      if (library && !match) throw Error('Missing IUT site for ' + token + ' at ' + span.start.offset);
      const def = row(row(context.interactions)[token]);
      const record = row(library?.interactions.find(r => r.id === match?.usage.interactionId));
      const bindings = row(match?.site.bindings);
      const ids = [bindings.caller ?? record.caller ?? def.caller ?? def.from,
        bindings.callee ?? record.callee ?? def.callee ?? def.to]
        .filter((id): id is string => typeof id === 'string' && !!id.trim());
      const index = sites.length;
      sites.push({token, participants:[...new Set(ids)], ...(paths.has(n) && {callPath:paths.get(n)}),
        ...(match && {siteId:String(match.site.id),usageId:String(match.usage.id),
          processId:String(context.processId),libraryId:library!.libraryId})});
      return [index];
    }
    if (!['group','par','seq','strict'].includes(n.kind))
      throw Error('Weak ordering requires a separate occurrence model for ' + n.kind);
    const groups = n.children.map(visit);
    if (n.kind === 'seq') {
      hasWeak = true;
      groups.forEach((left,k) => {
        for (const i of left) for (const j of groups.slice(k+1).flat()) candidates.push([i,j]);
      });
    }
    return groups.flat();
  }
  visit(root);
  if (!hasWeak) throw Error('Enter an expression containing seq.');
  return {source, sites, candidates};
}

// Participant strings are IDs, not display names. Only the user can confirm
// that they represent whole actions rather than separate send/receive events.
export function confirmOrder(plan: ReturnType<typeof weakPlan>, values: string[]): WeakSequence {
  const sites = plan.sites.map((s,i) => {
    const participants = values[i].split(',').map(p=>p.trim());
    if (participants.some(p=>!p) || new Set(participants).size !== participants.length)
      throw Error('Enter distinct participant IDs for occurrence ' + (i+1));
    if (s.participants.some(p => !participants.includes(p)))
      throw Error('A recorded endpoint cannot be removed from occurrence ' + (i+1));
    return {...s, participants};
  });
  const dependencies = plan.candidates.filter(([a,b]) =>
    sites[a].participants.some(id => sites[b].participants.includes(id)));
  return {source:plan.source,sites,dependencies};
}

export function verifyOrder(source: string, context: Context) {
  const binding = context.weakSequence as WeakSequence;
  const plan = weakPlan(source,context);
  if (!Array.isArray(binding?.sites) || binding.sites.length!==plan.sites.length ||
      binding.sites.some(site=>!Array.isArray(site?.participants)) || plan.sites.some(({siteId,participants,callPath,processId,libraryId,usageId},i) =>
      siteId !== binding.sites[i]?.siteId ||
      JSON.stringify(callPath)!==JSON.stringify(binding.sites[i]?.callPath) ||
      // Older site-only tables omit all three IDs. Missing usageId must not
      // suppress checks of an explicitly supplied process or library identity.
      (binding.sites[i]?.processId !== undefined && processId !== binding.sites[i].processId) ||
      (binding.sites[i]?.libraryId !== undefined && libraryId !== binding.sites[i].libraryId) ||
      (binding.sites[i]?.usageId !== undefined && (usageId!==binding.sites[i].usageId ||
        processId!==binding.sites[i].processId || libraryId!==binding.sites[i].libraryId)) ||
      participants.some(p=>!binding.sites[i]?.participants.includes(p))))
    throw Error('Participant or IUT binding changed. Review weak dependencies again.');
}
