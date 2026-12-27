import { expect, it } from 'vitest';
import example from '../../examples/group-c-libraries/LibraryExample.json';
import { emptyLibrary, exportRecords, libraryIssues, mergeLibrary, previewImport, readLibrary }
  from '../../src/shared/libraries/model';

const fixture = () => readLibrary(example);
const process = (id: string, name: string, scope = '') =>
  ({ id, name, scope, expression: 'i1 . C', references: [] });

it('requires property targets, including on update, without mutating the project', () => {
  const current = fixture();
  for (const propertyId of ['I1', 'B1', 'OP1', 'S1', 'P2', 'absent', 7, '']) {
    const incoming = fixture();
    incoming.conditions[0].propertyId = propertyId;
    expect(libraryIssues(incoming).join()).toContain('C1.propertyId');
    expect(() => mergeLibrary(current, incoming, new Map([['C1', 'update']]))).toThrow('C1.propertyId');
  }
  expect(current).toEqual(fixture());
  for (const kind of ['part', 'reference', 'value', 'property']) {
    const legacy = fixture();
    const property = legacy.structure.find(r => r.id === 'enabled')!;
    delete property.recordFamily;
    property.kind = kind;
    expect(libraryIssues(legacy)).toEqual([]);
  }
});

it('previews exact scoped name conflicts and safely renames only the incoming process', () => {
  const current = fixture();
  const incoming = emptyLibrary();
  incoming.processes = [process('X', 'Main'), process('Y', 'Main', 'sales'), process('Z', 'main'),
    process('W', 'Main_copy'), { ...process('A', 'Caller', 'sales'), expression: 'ref Main',
      references: [{ id: 'call', targetProcessId: 'X', token: 'Main', start: 4, end: 8 }] }];
  const before = structuredClone(incoming);
  const preview = previewImport(current, incoming);
  expect(preview[0]).toMatchObject({ status: 'conflict', nameConflict: { id: 'P1' }, idConflict: false });
  expect(preview.slice(1).every(p => p.status === 'new')).toBe(true);
  expect(() => mergeLibrary(current, incoming, new Map())).toThrow('Choose');
  expect(() => mergeLibrary(current, incoming, new Map([['X', 'update']]))).toThrow('Duplicate');
  const imported = mergeLibrary(current, incoming, new Map([['X', 'copy']]));
  expect(imported.processes.find(p => p.id === 'X')?.name).toBe('Main_copy2');
  expect(imported.processes.find(p => p.id === 'A')).toMatchObject({ expression: 'ref Main_copy2',
    references: [{ id: 'call', token: 'Main_copy2', targetProcessId: 'X', end: 14 }] });
  expect(mergeLibrary(imported, incoming, new Map())).toEqual(imported);
  expect(current).toEqual(fixture());
  expect(incoming).toEqual(before);
  incoming.processes[4].expression = 'ref Pay';
  expect(() => mergeLibrary(current, incoming, new Map([['X', 'copy']]))).toThrow('Stale process reference');
  expect(current).toEqual(fixture());
});

it('checks collisions within a batch and rejects conflicting updates to another process name', () => {
  const batch = emptyLibrary();
  batch.processes = [process('a', 'Buy', 'sales'), process('b', 'Buy', 'sales')];
  expect(previewImport(fixture(), batch)[1]).toMatchObject({ status: 'conflict', nameConflict: { id: 'a' } });
  batch.processes = [process('P2', 'Main')];
  expect(previewImport(fixture(), batch)[0].nameConflict?.id).toBe('P1');
  expect(() => mergeLibrary(fixture(), batch, new Map([['P2', 'update']]))).toThrow('Duplicate');
});

it('tracks identical sources independently, limits selected exports and follows a copied ID after reopen', () => {
  const a = fixture();
  const b = { ...fixture(), libraryId: 'second' };
  const first = mergeLibrary(emptyLibrary(), a, new Map());
  expect(previewImport(first, b).every(p => p.status === 'identical' && !p.tracked)).toBe(true);
  const both = mergeLibrary(first, b, new Map());
  expect(both.conditions).toEqual(a.conditions);
  expect(both.importSources?.filter(s => s.recordId === 'C1').map(s => s.libraryId)).toEqual(['StationLab', 'second']);
  expect(exportRecords(both, ['C1']).importSources?.some(s => s.localId === 'P1')).toBe(false);
  expect(mergeLibrary(both, b, new Map())).toEqual(both);
  b.conditions[0].guard = 'different';
  expect(mergeLibrary(both, b, new Map([['C1', 'keep']]))).toEqual(both);
  const copied = mergeLibrary(both, b, new Map([['C1', 'copy']]));
  const restored = readLibrary(JSON.parse(JSON.stringify(copied)));
  const localId = restored.conditions[2].id;
  expect(localId).not.toBe('C1');
  expect(mergeLibrary(restored, b, new Map())).toEqual(restored);
  b.conditions[0].guard = 'updated';
  const updated = mergeLibrary(restored, b, new Map([['C1', 'update']]));
  expect(updated.conditions[2]).toMatchObject({ id: localId, guard: 'updated' });
  expect(updated.conditions[0]).toEqual(a.conditions[0]);
  expect(mergeLibrary(updated, a, new Map())).toEqual(updated);
});

it('remembers copied process and occurrence identities when importing the same batch again', () => {
  const incoming = { ...fixture(), libraryId: 'other' };
  incoming.processes[0].description = 'new';
  incoming.processes[1].description = 'new';
  incoming.usages[0].name = 'alternate';
  const merged = mergeLibrary(fixture(), incoming, new Map([['P1','copy'], ['P2','copy'], ['U1','copy']]));
  expect(merged.processes[2].references).toMatchObject([{ targetProcessId: merged.processes[3].id }]);
  expect(mergeLibrary(merged, incoming, new Map())).toEqual(merged);
});
