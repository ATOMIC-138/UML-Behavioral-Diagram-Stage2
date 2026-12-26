import { parseProcess, type ProcessNode } from '../conversion/processLanguage';
import { readLibrary, type RecordData } from '../shared/libraries/model';
import type { WeakSequence } from './weakSequence';

type Context = Record<string,unknown>;
const row = (value: unknown): Context =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Context : {};

export function weakPlan(source: string, context: Context) {
  const {ast, diagnostics} = parseProcess(source);
  if (!ast || diagnostics.length) throw Error('Check the process syntax first.');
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
      sites.push({token, participants:[...new Set(ids)], ...(match && {siteId:String(match.site.id)})});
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
  visit(ast);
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
  if (plan.sites.some(({siteId,participants},i) => siteId !== binding.sites[i]?.siteId ||
      participants.some(p=>!binding.sites[i]?.participants.includes(p))))
    throw Error('Participant or IUT binding changed. Review weak dependencies again.');
}
