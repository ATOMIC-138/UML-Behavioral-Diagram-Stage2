import { describe, expect, it } from 'vitest';
import example from '../../examples/group-c-libraries/LibraryExample.json';
import { emptyLibrary, exportRecords, libraryIssues, mergeLibrary, readLibrary, splitUsage } from '../../src/shared/libraries/model';
import { migrateProcessRegistry, saveProcessRecord } from '../../src/shared/libraries/process';
import { linkedDefinition, publishInteraction } from '../../src/shared/libraries/interaction';
import { activityNodeDefinition, saveActivityNodeDefinition, type ActivityDocLike } from '../../src/shared/interaction/diagrams';
import { checkProcessDocument } from '../../src/conversion/processDocument';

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

  it('renames copied conflicting processes and updates references in the copied batch', () => {
    const current = fixture();
    const incoming = {
      ...fixture(),
      processes: current.processes.map(row =>
        row.id === 'P1'
          ? { ...row, description: 'Copied main' }
          : row.id === 'P2'
            ? { ...row, expression: 'i1' }
            : { ...row }),
    };
    const decisions = new Map<'P1' | 'P2', 'copy'>([['P1', 'copy'], ['P2', 'copy']]);
    const merged = mergeLibrary(current, incoming, decisions);
    const copiedP2 = merged.processes.find(row => row.id !== 'P2' && row.name === 'Acquire_copy');
    const copiedP1 = merged.processes.find(row => row.id !== 'P1' && row.name === 'Main_copy');
    expect(copiedP2).toBeDefined();
    expect(copiedP1).toBeDefined();
    expect(copiedP1?.expression).toBe('ref Acquire_copy');
    expect(copiedP1?.references).toMatchObject([{ token: 'Acquire_copy', targetProcessId: copiedP2?.id }]);
    expect(libraryIssues(merged)).toEqual([]);
  });

  it('handles cross-collection ID conflicts on update without duplicate IDs', () => {
    const current = {
      ...emptyLibrary(),
      interactions: [{ id: 'SHARED', name: 'Old interaction' }],
    };
    const incoming = {
      ...emptyLibrary(),
      conditions: [{ id: 'SHARED', name: 'New condition', triggers: [], guard: 'ok' }],
    };
    const merged = mergeLibrary(current, incoming, new Map([['SHARED', 'update']]));
    expect(merged.interactions).toEqual([]);
    expect(merged.conditions).toMatchObject([{ id: 'SHARED', name: 'New condition', guard: 'ok' }]);
    expect(libraryIssues(merged)).toEqual([]);
  });

  it('renames prefix-attribute references in descending offset order and shifts usage sites', () => {
    const base = readLibrary({
      format: 'uml-sysml-libraries',
      version: 1,
      libraryId: 'attr-rename',
      processes: [
        { id: 'P1', name: 'Main', expression: '([interrupt[e: ref Acquire]]: ref Acquire) >> i1', references: [] },
        { id: 'P2', name: 'Acquire', expression: 'i2', references: [] },
      ],
      interactions: [{ id: 'I1', name: 'Step' }],
      conditions: [],
      structure: [],
      usages: [
        {
          id: 'U1', name: 'i1', interactionId: 'I1', conditionId: null, wrapper: null,
          sites: [{ id: 'S1', processId: 'P1', token: 'i1', start: 46, end: 48, ordinal: 0 }],
        },
        {
          id: 'U2', name: 'i2', interactionId: 'I1', conditionId: null, wrapper: null,
          sites: [{ id: 'S2', processId: 'P2', token: 'i2', start: 0, end: 2, ordinal: 0 }],
        },
      ],
    });
    const bound = saveProcessRecord(base, base.processes[0]);
    const renamed = saveProcessRecord(bound, { ...bound.processes[1], name: 'ReadSensors' });
    const main = renamed.processes.find(row => row.id === 'P1')!;
    expect(main.expression).toBe('([interrupt[e: ref ReadSensors]]: ref ReadSensors) >> i1');
    const u1 = renamed.usages.find(row => row.id === 'U1')!;
    const s1 = (u1.sites as { start: number; end: number; token: string }[])[0];
    expect(String(main.expression).slice(s1.start, s1.end)).toBe(s1.token);
    const afterSplit = splitUsage(renamed, 'U1', 'S1', { conditionId: null, wrapper: null });
    expect(libraryIssues(afterSplit)).toEqual([]);
  });

  it('updates an existing shared interaction in place and preserves single-site usageId', () => {
    const first = publishInteraction(emptyLibrary(), { id: 'read', name: 'Before', guard: 'ready' }, 'smd', 'Transition 1');
    const interactionId = first.library.interactions[0].id;
    const second = publishInteraction(
      first.library,
      { id: 'read', name: 'After', guard: 'ready', extra: { attributes: { librarySiteId: first.siteId } } },
      'smd',
      'Transition 1',
      interactionId,
      first.library.conditions[0].id,
      { updateInteraction: true },
    );
    expect(second.usageId).toBe(first.usageId);
    expect(second.library.interactions).toHaveLength(1);
    expect(second.library.interactions[0].name).toBe('After');
    expect(second.library.usages).toHaveLength(1);
  });

  it('round-trips librarySiteId on unlinked AD nodes', () => {
    const doc: ActivityDocLike = { nodes: [{ id: 'a1', label: 'Act' }] };
    saveActivityNodeDefinition(doc, 'a1', { id: '', name: 'Act', extra: { librarySiteId: 'site-123' } }, (id, props) => {
      const node = doc.nodes.find(item => item.id === id);
      if (node) Object.assign(node, props);
    });
    expect(doc.nodes[0].librarySiteId).toBe('site-123');
    expect(activityNodeDefinition(doc, doc.nodes[0]).extra).toEqual({ librarySiteId: 'site-123' });
  });

  it('checks IOD expressions against SD process library definitions', () => {
    const checked = checkProcessDocument('ref Acquire', 'IOD', {
      definitions: { Acquire: { kind: 'SD', source: 'i1' } },
    });
    expect(checked.validSyntax).toBe(true);
    expect(checked.compatible).toBe(true);
  });

  it('labels split usages with the occurrence ID for disambiguation', () => {
    const before = fixture();
    const after = splitUsage(before, 'U1', 'S3', { conditionId: 'C2', wrapper: null });
    expect(after.usages[2].name).toBe('i1 (S3)');
    expect(after.processes[1].expression).toBe('i1 >> i2 >> ' + after.usages[2].id);
  });
});
