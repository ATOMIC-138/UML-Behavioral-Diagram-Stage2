import { libraryIssues, readLibrary, type Library, type RecordData } from './model';
import { occurrenceIndex, type projectCanvases } from './occurrences';

type Inspection = ReturnType<typeof projectCanvases>;
type Targets = { interactionId: string; conditionId: string | null };
export type Reassignment = {
  usageId: string; before: Targets; after: Targets; sites: unknown;
  impact: { key: string; id: string; location: string; element: string }[];
  fingerprint: string;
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
  if (before.interactionId !== targets.interactionId && !equal(shape(oldInteraction), shape(interaction)))
    throw Error('The replacement interaction has different semantic fields. Rebind it in the owning diagram editor.');
  // A usage is an identity shared by all its sites. Do not split its PA token or change a site ID.
  const sites = usage.sites as RecordData[];
  if (sites.some(s => s.legacy || String(s.diagram).toUpperCase() === 'AD'))
    throw Error('Legacy and Activity Diagram sites need a native editor rebind; no changes were made.');
  const current = occurrenceIndex(library, inspection.canvases).get(usageId);
  const found = current?.entries ?? [];
  const issues = [...inspection.issues, ...(current?.issues ?? [])];
  if (sites.some(s => !found.some(e => e.id === s.id))) issues.push('Not every occurrence has a verified address.');
  if (found.some(e => e.canvas?.kind === 'activity')) issues.push('Activity Diagram projections require native synchronization.');
  if (issues.length) throw Error([...new Set(issues)].join('\n'));
  const candidate = readLibrary({ ...library, usages: library.usages.map(u => u.id === usageId ? { ...u, ...targets } : u) });
  const errors = libraryIssues(candidate);
  if (errors.length) throw Error(errors.join('\n'));
  const next = occurrenceIndex(candidate, inspection.canvases).get(usageId);
  const impact = found.map(({ key, id, location, element }) => ({ key, id, location, element }));
  if (next?.issues.length || !equal(impact.map(e => e.key), (next?.entries ?? []).map(e => e.key)))
    throw Error('At least one diagram would have a stale binding. Rebind it in the owning editor.');
  const transaction: Reassignment = {
    usageId, before, after: targets, sites: structuredClone(sites), impact,
    fingerprint: JSON.stringify([usage, oldInteraction, interaction,
      library.conditions.find(c => c.id === before.conditionId), condition, impact]),
  };
  return { transaction, candidate };
}

export function confirmReassignment(library: Library, preview: Reassignment, inspection: Inspection): Library {
  const fresh = planReassignment(library, preview.usageId, preview.after, inspection);
  if (fresh.transaction.fingerprint !== preview.fingerprint)
    throw Error('The usage, records or affected locations changed. Preview again.');
  return fresh.candidate;
}

// Undo/redo only this transaction's two foreign keys. Other library edits are not rolled back.
export function replayReassignment(library: Library, tx: Reassignment, direction: 'undo' | 'redo', inspection: Inspection): Library {
  const usage = library.usages.find(u => u.id === tx.usageId);
  const expected = direction === 'undo' ? tx.after : tx.before;
  if (!usage || !equal(targetOf(usage), expected) || !equal(usage.sites, tx.sites))
    throw Error('The usage or its occurrences changed. Undo/redo cannot safely overwrite them.');
  const plan = planReassignment(library, tx.usageId, direction === 'undo' ? tx.before : tx.after, inspection);
  if (!equal(plan.transaction.impact, tx.impact))
    throw Error('The affected diagram locations changed. Undo/redo was not applied.');
  return plan.candidate;
}
