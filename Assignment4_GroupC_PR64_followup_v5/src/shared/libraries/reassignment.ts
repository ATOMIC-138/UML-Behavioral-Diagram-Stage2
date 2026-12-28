import { libraryIssues, readLibrary, type Library, type RecordData } from './model';
import { same } from '../namedViews/store';
import { planActivityUpdates, type CanvasUpdate } from './activityReassignment';
import { occurrenceIndex, type projectCanvases } from './occurrences';
import { planBehaviorUpdates } from './behaviorReassignment';

type Inspection = ReturnType<typeof projectCanvases>;
type Targets = { interactionId: string; conditionId: string | null };
export type Reassignment = {
  usageId: string; before: Targets; after: Targets; sites: unknown;
  impact: { key: string; id: string; location: string; element: string }[];
  fingerprint: string;
  canvasUpdates?: CanvasUpdate[];
  targetRecords?: unknown;
};
const targetOf = (row: RecordData): Targets => ({
  interactionId: String(row.interactionId), conditionId: row.conditionId as string | null,
});
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const shape = (row: RecordData) => {
  // Changing an operation, signal, message sort or action shape may require rebuilding native diagrams.
  // Keep those changes in the owning editor instead of silently rewriting a serialized graph.
  const { id: _id, name: _name, ...semantic } = row;
  return semantic;
};

export function planReassignment(library: Library, usageId: string, targets: Targets, inspection: Inspection) {
  const usage = library.usages.find(u => u.id === usageId);
  if (!usage) throw Error('Usage no longer exists.');
  const before = targetOf(usage);
  if (equal(before, targets)) throw Error('Select a different interaction or condition.');
  const oldInteraction = library.interactions.find(i => i.id === before.interactionId);
  const interaction = library.interactions.find(i => i.id === targets.interactionId);
  const condition = library.conditions.find(c => c.id === targets.conditionId);
  if (!oldInteraction || !interaction || targets.conditionId !== null && !condition)
    throw Error('A selected library record no longer exists.');
  // A usage is an identity shared by all its sites. Do not split its PA token or change a site ID.
  const sites = usage.sites as RecordData[];
  if (sites.some(s => s.legacyConflict))
    throw Error('Unresolved legacy conflicts need a native editor rebind; no changes were made.');
  const current = occurrenceIndex(library, inspection.canvases).get(usageId);
  const found = current?.entries ?? [];
  const issues = [...inspection.issues, ...(current?.issues ?? [])];
  // Only unmapped PA records can change their semantic shape without a native rebuild.
  // A usage with no sites is also safe: it has not been placed in a diagram.
  const processIds = new Set(sites.map(s => s.processId).filter(Boolean));
  const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object'
    ? value as Record<string, unknown> : {};
  const ownerProjections = inspection.canvases.filter(({drawing}) => {
    const meta = object(drawing.meta);
    const context = object(meta.context);
    const sourceContext = object(object(meta.source).context);
    return [context, sourceContext].some(ctx => {
      const link = object(ctx.libraryLink);
      return (processIds.has(link.processId) && link.libraryId === library.libraryId) ||
        (processIds.has(ctx.processId) && object(ctx.library).libraryId === library.libraryId);
    });
  });
  const libraryOnly = sites.every(s => typeof s.processId === 'string' && !s.diagram) &&
    found.every(e => !!e.source && !e.canvas) && !ownerProjections.length;
  if (before.interactionId !== targets.interactionId && !equal(shape(oldInteraction), shape(interaction)) && !libraryOnly)
    throw Error('The replacement interaction has different semantic fields. Rebind it in the owning diagram editor.');
  if (sites.some(s => s.legacy && (!s.diagramId || !s.element || !s.localId)))
    issues.push('Legacy address is incomplete; use the native editor to rebind it.');
  if (ownerProjections.some(canvas => !found.some(e => e.canvas?.key === canvas.key)))
    issues.push('A linked process projection has no verified occurrence. Reload it before reassignment.');
  if (sites.some(s => !found.some(e => e.id === s.id))) issues.push('Not every occurrence has a verified address.');
  if (sites.some(s=>String(s.diagram).toUpperCase()==='AD' && !found.some(e=>e.id===s.id && e.canvas?.kind==='activity')))
    issues.push('Activity site needs a native editor rebind.');
  if (issues.length) throw Error([...new Set(issues)].join('\n'));
  const candidate = readLibrary({ ...library, usages: library.usages.map(u => u.id === usageId ? { ...u, ...targets } : u) });
  // The Activity builder resolves defaults by token, so a reassignment must not
  // make the same token refer to two different behaviors within one process.
  // This also protects future projections of previously unplaced usages.
  const touched = new Set(sites.filter(s => s.processId).map(s => JSON.stringify([s.processId, s.token])));
  const definitions = new Map<string, Set<unknown>>();
  for (const row of candidate.usages) for (const site of row.sites as RecordData[]) {
    const key = JSON.stringify([site.processId, site.token]);
    if (!touched.has(key)) continue;
    const ids = definitions.get(key) ?? new Set();
    ids.add(row.interactionId);
    definitions.set(key, ids);
  }
  if ([...definitions.values()].some(ids => ids.size > 1))
    throw Error('Conflicting interaction definitions for the same PA token. Split the occurrence first.');
  const errors = libraryIssues(candidate);
  if (errors.length) throw Error(errors.join('\n'));
  const canvasUpdates = [...planActivityUpdates(library,candidate,usageId,found), ...planBehaviorUpdates(library,candidate,usageId,found)];
  const canvases = inspection.canvases.map(c=>({...c,drawing:canvasUpdates.find(u=>u.key===c.key)?.after ?? c.drawing}));
  const next = occurrenceIndex(candidate, canvases).get(usageId);
  const impact = found.map(({ key, id, location, element }) => ({ key, id, location, element }));
  if (next?.issues.length || !equal(impact.map(e => e.key), (next?.entries ?? []).map(e => e.key)))
    throw Error('At least one diagram would have a stale binding. Rebind it in the owning editor.');
  const transaction: Reassignment = {
    usageId, before, after: targets, sites: structuredClone(sites), impact,
    fingerprint: JSON.stringify([usage, oldInteraction, interaction,
      library.conditions.find(c => c.id === before.conditionId), condition, impact,
      found.map(e => e.source ?? null),canvasUpdates]),
    ...(canvasUpdates.length && {canvasUpdates, targetRecords:structuredClone([oldInteraction,interaction,library.conditions.find(c=>c.id===before.conditionId),condition])}),
  };
  return { transaction, candidate, canvasUpdates };
}

export function confirmReassignmentPlan(library: Library, preview: Reassignment, inspection: Inspection) {
  const fresh = planReassignment(library, preview.usageId, preview.after, inspection);
  if (fresh.transaction.fingerprint !== preview.fingerprint)
    throw Error('The usage, records or affected locations changed. Preview again.');
  return fresh;
}
export function confirmReassignment(library: Library, preview: Reassignment, inspection: Inspection): Library {
  const fresh=confirmReassignmentPlan(library,preview,inspection);
  if(fresh.canvasUpdates.length) throw Error('Native editor transaction required.');
  return fresh.candidate;
}

// Undo/redo only this transaction's two foreign keys. Other library edits are not rolled back.
export function replayReassignmentPlan(library: Library, tx: Reassignment, direction: 'undo' | 'redo', inspection: Inspection) {
  const usage = library.usages.find(u => u.id === tx.usageId);
  const expected = direction === 'undo' ? tx.after : tx.before;
  if (!usage || !equal(targetOf(usage), expected) || !equal(usage.sites, tx.sites))
    throw Error('The usage or its occurrences changed. Undo/redo cannot safely overwrite them.');
  const plan = planReassignment(library, tx.usageId, direction === 'undo' ? tx.before : tx.after, inspection);
  if (!equal(plan.transaction.impact, tx.impact))
    throw Error('The affected diagram locations changed. Undo/redo was not applied.');
  // For native diagrams, replay only when their content still matches the
  // transaction. Restore the exact old snapshot, including a previously absent guard.
  if (tx.canvasUpdates?.length) {
    const reversed=tx.canvasUpdates.map(u=>direction==='undo'?{key:u.key,before:u.after,after:u.before}:u);
    const old=plan.canvasUpdates;
    if(reversed.length!==old.length || reversed.some(u=>!old.some(v=>v.key===u.key && same(v.before,u.before))))
      throw Error('A native drawing changed since reassignment. Undo/redo cannot overwrite it.');
    // Both sides must still be the same definitions that the original operation
    // captured. This applies to all three native editors, not just Activity.
    const record=(kind:'interactions'|'conditions',id:unknown)=>library[kind].find(r=>r.id===id);
    const current=[record('interactions',tx.before.interactionId),record('interactions',tx.after.interactionId),
      record('conditions',tx.before.conditionId),record('conditions',tx.after.conditionId)];
    if (!same(tx.targetRecords,current)) throw Error('The native target records changed. Preview again.');
    return {...plan,canvasUpdates:reversed};
  }
  return plan;
}
export function replayReassignment(library: Library, tx: Reassignment, direction: 'undo' | 'redo', inspection: Inspection): Library {
  const plan=replayReassignmentPlan(library,tx,direction,inspection);
  if(plan.canvasUpdates.length) throw Error('Native editor transaction required.');
  return plan.candidate;
}
