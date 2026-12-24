import { describe, expect, it } from 'vitest';
import example from '../../examples/group-c-libraries/LibraryExample.json';
import { emptyLibrary, exportRecords, libraryIssues, mergeLibrary, readLibrary, splitUsage } from '../../src/shared/libraries/model';
import { migrateProcessRegistry, saveProcessRecord } from '../../src/shared/libraries/process';
import { linkedDefinition, publishInteraction } from '../../src/shared/libraries/interaction';

describe('project library exchange', () => {
  const fixture = () => readLibrary(example);

  it('exports only the dependencies of a selected condition', () => {
    const partial = exportRecords(fixture(), ['C1']);
    expect(partial.processes).toEqual([]);
    expect(partial.structure.map(row => row.id).sort()).toEqual(['B1', 'BOOL', 'enabled']);
    expect(libraryIssues(partial)).toEqual([]);
  });

  it('exports a process with its uses and structural dependencies', () => {
    const result = exportRecords(fixture(), ['P1']);
    expect(result.usages.map(row => row.id).sort()).toEqual(['U1', 'U2']);
    expect(result.structure.map(row => row.id)).toContain('OP1');
    expect(libraryIssues(result)).toEqual([]);
  });

  it('migrates legacy registry text and binds known forward references', () => {
    const migrated = migrateProcessRegistry(emptyLibrary(), { metadata: { modelId: 'original',
      referenceDefinitions: [{ name: 'Main', processAlgebra: 'ref Acquire' },
        { name: 'Acquire', processAlgebra: 'i1' }, { name: 'Unknown', processAlgebra: 'ref Absent' }],
    } });
    expect(migrated.processes[0].references).toMatchObject([{ targetProcessId: migrated.processes[1].id }]);
    expect(migrated.processes[2].expression).toBe('ref Absent');
  });

  it('resolves a published diagram site from the current shared definition', () => {
    const original = publishInteraction(emptyLibrary(), { id: 'read', name: 'Before', guard: 'ready' }, 'smd', 'Transition 1');
    const library = { ...original.library, interactions: [{ ...original.library.interactions[0], name: 'After' }] };
    const local = { id: 'read', name: 'Before', extra: { attributes: { librarySiteId: original.siteId } } };
    expect(linkedDefinition(library, local)).toMatchObject({ id: 'read', name: 'After', guard: 'ready' });
  });

  it('imports atomically and reuses identical records', () => {
    const incoming = fixture();
    const imported = mergeLibrary(emptyLibrary(), incoming, new Map());
    expect(mergeLibrary(imported, incoming, new Map())).toEqual(imported);
    const invalid = { ...incoming, conditions: [{ id: 'broken', triggers: [], guard: null, propertyId: 'missing' }] };
    expect(() => mergeLibrary(imported, invalid, new Map())).toThrow('missing');
    expect(imported.conditions).toHaveLength(2);
    expect(() => readLibrary({ ...incoming, version: 2 })).toThrow('Unsupported');
  });

  it('remaps copied usage and site IDs', () => {
    const current = fixture();
    const incoming = { ...emptyLibrary(), usages: [{ ...current.usages[0], name: 'Alternate' }] };
    const next = mergeLibrary(current, incoming, new Map([['U1', 'copy']]));
    expect(next.usages[2].id).not.toBe('U1');
    expect((next.usages[2].sites as { id: string }[]).map(site => site.id)).not.toContain('S3');
  });

  it('splits only the selected occurrence and retains its ID', () => {
    const before = fixture();
    const after = splitUsage(before, 'U1', 'S3', { conditionId: 'C2', wrapper: null });
    expect(after.usages[0].sites).toMatchObject([{ id: 'S1' }]);
    expect(after.usages[1]).toEqual(before.usages[1]);
    expect(after.usages[2].sites).toMatchObject([{ id: 'S3' }]);
    expect(after.processes[1].expression).toBe('i1 >> i2 >> ' + after.usages[2].id);
  });

  it('renames parser-bound process references while retaining IDs', () => {
    const before = fixture();
    const after = saveProcessRecord(before, { ...before.processes[1], name: 'ReadSensors' });
    expect(after.processes[0].expression).toBe('ref ReadSensors');
    expect(after.processes[0].references).toMatchObject([{ id: 'PR1', targetProcessId: 'P2' }]);
  });

  it('publishes a behavior once and stores separate condition usages', () => {
    const first = publishInteraction(emptyLibrary(), { id: 'read', guard: 'ready' }, 'smd', 'Transition 1');
    const interactionId = first.library.interactions[0].id;
    const second = publishInteraction(first.library, { id: 'read', guard: 'retry' }, 'ad', 'Action 1', interactionId);
    expect(second.library.interactions).toHaveLength(1);
    expect(second.library.conditions).toHaveLength(2);
    expect(second.library.usages.map(row => row.interactionId)).toEqual([interactionId, interactionId]);
  });
});
