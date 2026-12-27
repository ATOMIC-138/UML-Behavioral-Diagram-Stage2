import { expect, it } from 'vitest';
import fixture from '../../fixtures/rs-order-conversion.smd.json';
import { migrateInteractions } from '../../src/shared/libraries/interactionMigration';
import { emptyLibrary } from '../../src/shared/libraries/model';
import { AmbiguousReferences, insertProcessReference, saveProcessRecord } from '../../src/shared/libraries/process';
import { projectInput, refreshActivityReferences, resolveActivityReferences } from '../../src/activity/sharedSync';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { editData } from '../../src/activity/semanticData';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const source = 'ref Prepare >> ref Prepare';
const put = (lib, id, name, expression, scope) => saveProcessRecord(lib, {
  references: [], ...lib.processes.find(p => p.id === id), id, name, expression, ...(scope && { scope }),
});
const initial = () => put(emptyLibrary(), 'P', 'Prepare', 'i1 . C');
const nested = lib => put(put(lib, 'Q', 'Check', 'i2 . C'), 'P', 'Prepare', 'ref Check');
function generate(lib, pa = source, local = {}) {
  const context = resolveActivityReferences(pa, { ...fixture.meta.context, ...local }, lib);
  return generateActivityProjection({ name: 'Main', source: pa, context }, 'smart', uml).projection;
}
const context = p => JSON.parse(p.contextKey);
const targets = p => p.graph.nodes.filter(n => n.ref).map(n => [n.id, n.ref, n.targetProcessId, n.referenceId]);
function refresh(previous, lib) {
  const original = structuredClone({ previous, lib });
  try {
    const next = refreshActivityReferences(previous, lib);
    expect(next.graph).toEqual(original.previous.graph);
    expect(targets(next)).toEqual(targets(previous));
    const definitions = Object.values(context(next).definitions);
    const ids = definitions.map(def => def.origin).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
    return next;
  } finally {
    expect({ previous, lib }).toEqual(original);
  }
}

it('discovers Check when Prepare changes after the diagram was generated', () => {
  const base = initial();
  const saved = generate(base);
  const current = nested(base);
  const rebuilt = generate(current);
  expect(context(rebuilt).definitions.Check).toMatchObject({ origin: 'Q', source: 'i2 . C' });
  const updated = refresh(saved, current);
  expect(context(updated).definitions).toEqual(context(rebuilt).definitions);
  expect(context(updated).definitions.Prepare).toMatchObject({ origin: 'P', source: 'ref Check' });
  expect(targets(updated).map(t => t[2])).toEqual(['P', 'P']);
});

function owned(lib, id = 'Main') {
  return generateActivityProjection({ name: id, ...projectInput(lib, id) }, 'smart', uml).projection;
}
function roundTrip(p) {
  const input = freshActivity(p, 'smart', uml);
  const doc = model.prepare(input).doc;
  const file = saveActivity(model.serialize(doc), p);
  return restoreActivity(JSON.parse(JSON.stringify(file)), uml);
}
function edited(p) {
  const input = freshActivity(p, 'smart', uml);
  const call = input.nodes.find(n => n.ref);
  call.label = 'Edited first call';
  input.notes = [{ id: 'note', text: 'Keep me', attachTo: call.id }];
  return editData(p, input);
}
function rejects(p, invalid, message, valid) {
  expect(() => refresh(p, invalid)).toThrow(message);
  expect(targets(roundTrip(p))).toEqual(targets(p));
  expect(targets(refresh(p, valid))).toEqual(targets(p));
}

it('updates a direct definition by stable id', () => {
  const lib = initial();
  const updated = refresh(generate(lib), put(lib, 'P', 'Prepare', 'i2 . C'));
  expect(context(updated).definitions).toEqual({ Prepare: { kind: 'AD', origin: 'P', source: 'i2 . C' } });
});

it('resolves three levels without importing unrelated processes', () => {
  const base = initial();
  const lib = put(put(nested(base), 'R', 'Validate', 'i3 . C'), 'T', 'Other', 'i4 . C');
  const updated = refresh(generate(base), put(lib, 'Q', 'Check', 'ref Validate'));
  expect(context(updated).definitions).toEqual({
    Prepare: { kind: 'AD', origin: 'P', source: 'ref Check' },
    Check: { kind: 'AD', origin: 'Q', source: 'ref Validate' },
    Validate: { kind: 'AD', origin: 'R', source: 'i3 . C' },
  });
});

it('keeps separate formal usage ids for the two Prepare calls', () => {
  const base = put(initial(), 'Main', 'Main', source);
  const updated = refresh(owned(base), nested(base));
  const calls = targets(updated);
  expect(calls.map(t => t[2])).toEqual(['P', 'P']);
  expect(calls.map(t => t[3])).toEqual(base.processes[1].references.map(r => r.id));
  expect(new Set(calls.map(t => t[3])).size).toBe(2);
  expect(context(updated).definitions.Check.origin).toBe('Q');
});

it('stores a diamond dependency only once', () => {
  const base = put(initial(), 'S', 'Ship', 'i3 . C');
  const updated = refresh(generate(base, 'ref Prepare >> ref Ship'), put(nested(base), 'S', 'Ship', 'ref Check'));
  const defs = context(updated).definitions;
  expect(Object.keys(defs)).toEqual(['Check', 'Prepare', 'Ship']);
  expect([defs.Prepare.source, defs.Ship.source]).toEqual(['ref Check', 'ref Check']);
  expect(defs.Check.origin).toBe('Q');
});

it('replaces an obsolete dependency and ignores its subsequent removal', () => {
  const base = nested(initial());
  const current = put(put(base, 'R', 'Validate', 'i3 . C'), 'P', 'Prepare', 'ref Validate');
  current.processes = current.processes.filter(p => p.id !== 'Q');
  const defs = context(refresh(generate(base), current)).definitions;
  expect(Object.keys(defs)).toEqual(['Prepare', 'Validate']);
  expect(defs.Validate.origin).toBe('R');
});

it('rejects an unresolved new dependency and allows retry', () => {
  const base = initial();
  const broken = structuredClone(base);
  broken.processes[0].expression = 'ref Missing';
  rejects(edited(generate(base)), broken, /Missing/, nested(base));
});

it('follows a nested rename rewritten by the library and rejects stale top-level calls', () => {
  const base = nested(initial());
  const saved = generate(base);
  const renamed = put(base, 'Q', 'Verify', 'i2 . C');
  const defs = context(refresh(saved, renamed)).definitions;
  expect(defs.Verify).toMatchObject({ origin: 'Q', source: 'i2 . C' });
  expect(defs.Prepare.source).toBe('ref Verify');
  expect(defs.Check).toBeUndefined();
  rejects(saved, put(base, 'P', 'Renamed', 'ref Check'), /renamed/, renamed);
});

it('rejects deleted dependencies and same-name replacements with different ids', () => {
  const base = nested(initial());
  const saved = edited(generate(base));
  const missing = { ...base, processes: base.processes.filter(p => p.id !== 'Q') };
  rejects(saved, missing, /unresolved target Q/, base);
  const replacement = put(missing, 'R', 'Check', 'i2 . C');
  // Reassignment must be explicit. The unchanged spelling cannot repair a deleted ID.
  expect(() => put(replacement, 'P', 'Prepare', 'ref Check')).toThrow(/Unknown process reference/);
  const { pick } = insertProcessReference('', replacement.processes.find(p => p.id === 'R'));
  const reassigned = saveProcessRecord(replacement, replacement.processes.find(p => p.id === 'P'), false, [pick]);
  expect(reassigned.processes.find(p => p.id === 'P').references[0].targetProcessId).toBe('R');
  rejects(saved, reassigned, /deleted process: Check/, base);
});

it('uses the owner scope for both levels even if a global namesake comes first', () => {
  let lib = nested(initial());
  lib = put(put(lib, 'p', 'Prepare', 'i1 . C', 'sales'), 'Main', 'Main', source, 'sales');
  const saved = owned(lib);
  const updated = put(put(lib, 'q', 'Check', 'i3 . C', 'sales'), 'p', 'Prepare', 'ref Check', 'sales');
  const next = refresh(saved, updated);
  expect(targets(next).map(t => t[2])).toEqual(['p', 'p']);
  expect(context(next).definitions.Check).toMatchObject({ origin: 'q', source: 'i3 . C' });
  expect(context(next).definitions.Prepare.origin).toBe('p');
});

it('rejects self-recursion and multi-process cycles without changing the saved projection', () => {
  const base = initial();
  const p = generate(base);
  rejects(p, put(base, 'P', 'Prepare', 'ref Prepare'), /Recursive reference/, nested(base));
  rejects(p, put(nested(base), 'Q', 'Check', 'ref Prepare'), /Recursive reference/, nested(base));
});

it('ignores unrelated processes and a different library with coinciding ids', () => {
  const lib = initial();
  const p = generate(lib);
  expect(refresh(p, put(lib, 'S', 'Ship', 'i3 . C'))).toBe(p);
  expect(refresh(p, nested(initial()))).toBe(p);
});

it('keeps local edits and an attached note through refresh and Fresh', () => {
  const lib = initial();
  const p = edited(generate(lib));
  const input = freshActivity(refresh(p, nested(lib)), 'structured', uml);
  const calls = input.nodes.filter(n => n.ref);
  expect(calls.map(n => n.label)).toEqual(['Edited first call', 'Prepare']);
  expect(input.notes).toEqual([{ id: 'note', text: 'Keep me', attachTo: calls[0].id }]);
});

it('reopens a saved diagram before and after refresh', () => {
  const lib = initial();
  const saved = roundTrip(edited(generate(lib)));
  const next = refresh(saved, nested(lib));
  expect(roundTrip(next)).toEqual(next);
  expect(context(next).definitions.Check.origin).toBe('Q');
});

it('projects both layouts from semantics alone after refresh', () => {
  const lib = initial();
  const next = refresh(generate(lib), nested(lib));
  for (const layout of ['smart', 'structured']) {
    const input = freshActivity(next, layout, uml);
    expect(input.nodes.every(n => n.x === undefined && n.y === undefined)).toBe(true);
    expect(input.meta.source.context.definitions.Check.origin).toBe('Q');
    const doc = model.prepare(input).doc;
    expect(doc.nodes.filter(n => n.ref).map(n => n.targetProcessId)).toEqual(['P', 'P']);
    expect(uml.exportSVG(model.toDrawing(doc))).toContain('Prepare');
  }
});

it('is idempotent through consecutive updates and serialization', () => {
  const base = initial();
  const first = nested(base);
  const p = refresh(generate(base), first);
  expect(refresh(p, structuredClone(first))).toBe(p);
  const next = put(first, 'Q', 'Check', 'i3 . C');
  const q = refresh(roundTrip(p), next);
  expect(context(q).definitions.Check).toMatchObject({ origin: 'Q', source: 'i3 . C' });
  expect(refresh(q, next)).toBe(q);
});

it('preserves local definitions, metadata and overrides with library namesakes', () => {
  const base = put(initial(), 'S', 'Ship', 'i3 . C');
  const Ship = { kind: 'AD', source: 'i1 . C', context: { local: true } };
  const p = generate(base, 'ref Ship >> ref Prepare', { definitions: { Ship } });
  const next = refresh(p, nested(base));
  expect(context(next).definitions.Ship).toEqual(Ship);
  expect(targets(next).map(t => t[2])).toEqual([undefined, 'P']);
});

it('rejects two names in the same scope and a changed owner', () => {
  const lib = put(initial(), 'Main', 'Main', source);
  const saved = owned(lib);
  const ambiguous = { ...lib, processes: [...lib.processes, { ...lib.processes[0], id: 'Z' }] };
  rejects(saved, ambiguous, /Duplicate process name/, nested(lib));
  expect(() => put(lib, 'Main', 'Main', 'ref Prepare')).toThrow(AmbiguousReferences);
  const changed = saveProcessRecord(lib, { ...lib.processes.find(p => p.id === 'Main'), expression: 'ref Prepare' }, true);
  rejects(saved, changed, /calling process changed/, nested(lib));
});

it('rejects a nested binding with the right name but the wrong scoped target id', () => {
  const lib = initial();
  const invalid = put(nested(lib), 'Other', 'Check', 'i3 . C', 'other');
  invalid.processes[0].references[0].targetProcessId = 'Other';
  rejects(generate(lib), invalid, /Invalid process reference/, nested(lib));
});

it('follows locally rebound calls instead of re-reading the original PA', () => {
  const base = put(put(initial(), 'S', 'Ship', 'i3 . C'), 'Main', 'Main', source);
  const p = owned(base);
  const input = freshActivity(p, 'smart', uml);
  Object.assign(input.nodes.find(n => n.ref), { ref: 'Ship', label: 'Ship', targetProcessId: 'S' });
  const updated = put(put(base, 'Q', 'Check', 'i2 . C'), 'S', 'Ship', 'ref Check');
  const next = refresh(editData(p, input), updated);
  expect(targets(next).map(t => t[2])).toEqual(['S', 'P']);
  expect(context(next).definitions.Check.origin).toBe('Q');
});

it('does not invalidate an owner-backed projection when only a sibling process changes', () => {
  const lib = put(put(initial(), 'S', 'Ship', 'i3 . C'), 'Main', 'Main', source);
  const p = owned(lib);
  expect(refresh(p, put(lib, 'S', 'Ship', 'i2 . C'))).toBe(p);
});

it('keeps non-library definition origins and metadata during a nested update', () => {
  const base = initial();
  const Local = { kind: 'AD', source: 'i1 . C', origin: 'diagram-local', context: { notes: [] } };
  const p = generate(base, 'ref Prepare >> ref Local', { definitions: { Local } });
  expect(context(refresh(p, nested(base))).definitions.Local).toEqual(Local);
});

it('rejects malformed and incompatible nested expressions before committing', () => {
  const lib = initial();
  const p = edited(generate(lib));
  const malformed = nested(lib);
  malformed.processes[1].expression = 'ref';
  rejects(p, malformed, /identifier|name|reference/i, nested(lib));
  rejects(p, put(nested(lib), 'Q', 'Check', '(opt[ok]: i2 . C)'), /opt/, nested(lib));
});

it('does not accept a stale site when an owner is recreated with different reference ids', () => {
  const lib = put(initial(), 'Main', 'Main', source);
  const changed = saveProcessRecord(lib, { ...lib.processes[1], references: [] });
  rejects(owned(lib), changed, /changed process reference/, nested(lib));
});

it('refreshes a dependency reached only through a document-local call', () => {
  const base = initial();
  const Wrapper = { kind: 'AD', source: 'ref Prepare' };
  const p = generate(base, 'ref Wrapper', { definitions: { Wrapper } });
  expect(context(p).definitions.Prepare.origin).toBe('P');
  const next = refresh(roundTrip(p), nested(base));
  expect(context(next).definitions).toEqual({
    Wrapper, Prepare: { kind: 'AD', source: 'ref Check', origin: 'P' },
    Check: { kind: 'AD', source: 'i2 . C', origin: 'Q' },
  });
  expect(targets(next)).toEqual(targets(p));
});

it('looks up shared references without binding an earlier drawing’s migrated sites', () => {
  const { library } = migrateInteractions(initial(), { activity: {
    nodes: [{ id: 'n1', type: 'action', interaction: 'i1' },
            { id: 'previous-only', type: 'action', interaction: 'i2' }],
  } });
  const before = structuredClone(library);
  const projection = generate(library);
  expect(targets(projection).map(row => row[2])).toEqual(['P', 'P']);
  expect(projection.graph.nodes.some(n => n.libraryBinding)).toBe(false);
  expect(library).toEqual(before);
  expect(library.usages.length).toBeGreaterThan(0);
  // A caller that explicitly supplies the drawing library must still validate its sites.
  expect(() => generate(library, source, {library})).toThrow(/Invalid library site/);
});
