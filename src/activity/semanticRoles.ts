// Local AD adaptation of open Interaction.ad.kind values. No new PA operators.
type Row = {id:string; [key:string]:unknown};
type Action = Row & {pins?:Row[]};
const directions = new Map([
  ['createObject','out'], ['destroyObject','in'], ['valueSpecification','out'],
  ['readVariable','out'], ['writeVariable','in'], ['addVariableValue','in'],
  ['removeVariableValue','in'], ['clearVariableValue','']
]);

export const specialKinds = Array.from(directions.keys());

export function validateSpecial(n:Action) {
  if (n.specialAction === undefined) return;
  const a = n.specialAction as Record<string,unknown>;
  const dir = directions.get(String(a?.kind));
  if (n.type !== 'action' || !n.interaction || !a || !directions.has(String(a.kind)) ||
      typeof a.target !== 'string' || !a.target.trim() || a.libraryId !== n.interaction ||
      a.usageId !== n.id || (dir ? !n.pins?.some(p=>p.id===a.pinId && p.dir===dir &&
        typeof p.type==='string' && p.type.trim()) : a.pinId !== undefined))
    throw Error('Invalid specialized action target, identity or typed pin');
}

export function validateInputs(nodes:Row[], edges:Row[]) {
  const decisions = new Set();
  for (const e of edges) {
    if (e.decisionInput === undefined) continue;
    if (e.decisionInput !== true || e.kind !== 'object' || e.targetPin || decisions.has(e.to) ||
        !nodes.some(n=>n.id===e.to && n.type==='decision') ||
        !edges.some(other=>other.to===e.to && other.kind==='control'))
      throw Error('Expected a unique additional decision input');
    decisions.add(e.to);
  }
}

export function validateEntries(nodes:Row[],edges:Row[],regions:(Row & {members:string[]})[]) {
  const scopes = new Set();
  for (const n of nodes.filter(n=>n.type==='initial')) {
    const owner = regions.find(r=>r.members.includes(n.id));
    if (scopes.has(owner?.id) || edges.some(e=>e.to===n.id)) throw Error('Duplicate or invalid initial node');
    scopes.add(owner?.id);
    if (owner?.entry !== undefined && !edges.some(e=>e.kind==='control' && e.from===n.id && e.to===owner.entry))
      throw Error('Missing nested entry flow');
  }
  for (const r of regions) if (r.entry !== undefined && (!scopes.has(r.id) ||
    !r.members.includes(String(r.entry)) || !nodes.some(n=>n.id===r.entry && n.type!=='initial')))
    throw Error('Invalid nested activity entry');
}
