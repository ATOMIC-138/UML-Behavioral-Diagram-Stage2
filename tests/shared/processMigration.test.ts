import { expect, it, vi } from 'vitest';
import { emptyLibrary, readLibrary, type RecordData } from '../../src/shared/libraries/model';
import { copyProcessGraph, saveProcessRecord } from '../../src/shared/libraries/process';
import { migrateProcesses } from '../../src/shared/libraries/processMigration';
import { readProcessWorkspace, snapshotDraft, type ProcessDraft } from '../../src/shared/libraries/processWorkspace';

const entry = (name: string, processAlgebra: string) => ({ name, processAlgebra });
const snapshot = (...referenceDefinitions: ReturnType<typeof entry>[]) =>
  ({ metadata: { modelId: 'A / B', referenceDefinitions } });
const calls = (p: RecordData) => p.references as RecordData[];

it('migrates both sources in two passes and keeps exact source, provenance and IDs on rerun', () => {
  const text = 'Main =  ref Fetch >> ref Fetch  ';
  const doc = snapshot(entry('Main', text));
  const read = vi.fn(() => [entry('Fetch', '  i1 . C  ')]);
  const base = emptyLibrary();
  const result = migrateProcesses(base, doc, read);
  expect(base.processes).toHaveLength(0);
  expect(read).toHaveBeenCalledWith('A / B');
  expect(result.issues).toEqual([]);
  const [main, fetch] = result.library.processes;
  expect(main.legacyOrigins).toMatchObject([{ source: text, from: 'snapshot' }]);
  expect(fetch).toMatchObject({ expression: '  i1 . C  ', legacyOrigins: [{ from: 'browser' }] });
  expect(calls(main).map(r => r.targetProcessId)).toEqual([fetch.id, fetch.id]);
  expect(new Set(calls(main).map(r => r.id)).size).toBe(2);
  expect(migrateProcesses(readLibrary(JSON.parse(JSON.stringify(result.library))), doc, read)).toEqual(result);
});

it('reports conflicts and partial resolution, retains unsupported text and never overwrites an existing record', () => {
  const l = saveProcessRecord(emptyLibrary(), { id: 'user', name: 'Existing', expression: 'a . C', references: [] });
  const result = migrateProcesses(l, snapshot(entry('Existing', 'b . C'), entry('Known', 'k . C'),
    entry('Caller', 'ref Existing >> ref Known >> ref Missing'), entry('Bad', '??')),
    () => [entry('Existing', 'c . C')]);
  expect(result.library.processes[0]).toEqual(l.processes[0]);
  expect(result.library.processes[3].expression).toBe('??');
  expect(calls(result.library.processes[2]).map(r => r.targetProcessId))
    .toEqual([null, result.library.processes[1].id, null]);
  for (const message of ['b . C', 'c . C', 'Unresolved ref Missing', 'Unsupported PA'])
    expect(result.issues.join(' ')).toContain(message);
});

it('recovers missing definitions with the same occurrence ID and reports inaccessible storage', () => {
  const doc = snapshot(entry('Caller', 'ref Later'));
  const first = migrateProcesses(emptyLibrary(), doc, () => { throw Error('blocked'); });
  expect(first.issues.join(' ')).toContain('blocked');
  const second = migrateProcesses(first.library, doc, () => [entry('Later', 'i1 . C')]);
  expect(calls(second.library.processes[0])[0]).toMatchObject({
    id: calls(first.library.processes[0])[0].id, targetProcessId: second.library.processes[1].id,
  });
  expect(calls(first.library.processes[0])[0].targetProcessId).toBeNull();
});

it('copies a cyclic graph once per reachable record and keeps all copied edges independent', () => {
  const { library } = migrateProcesses(emptyLibrary(), snapshot(entry('Main', 'ref Child >> ref Child'),
    entry('Child', 'ref Main'), entry('Unused', 'i1 . C')));
  const copied = copyProcessGraph(library, library.processes[0].id);
  const [root, child] = copied.library.processes.slice(3);
  expect(copied.library.processes).toHaveLength(5);
  expect(root.expression).toBe('ref Child_copy >> ref Child_copy');
  expect(calls(root).map(r => r.targetProcessId)).toEqual([child.id, child.id]);
  expect(calls(child)[0].targetProcessId).toBe(root.id);
  const edited = saveProcessRecord(copied.library, { ...child, name: 'Different', expression: 'i2 . C' });
  expect(edited.processes.slice(0, 3)).toEqual(library.processes);
  expect(edited.processes[3].expression).toBe('ref Different >> ref Different');
});

it('keeps existing project IDs, occurrence data and later user edits when importing matching legacy definitions', () => {
  let library = saveProcessRecord(emptyLibrary(), { id: 'saved-child', name: 'Child', expression: 'i1 . C', references: [] });
  library = saveProcessRecord(library, { id: 'saved-main', name: 'Main', expression: 'ref Child', references: [] });
  calls(library.processes[1])[0].arguments = ['x'];
  const doc = snapshot(entry('Child', 'i1 . C'), entry('Main', 'ref Child'));
  const first = migrateProcesses(library, doc);
  expect(first.library.processes.map(row => row.id)).toEqual(['saved-child', 'saved-main']);
  expect(calls(first.library.processes[1])).toEqual(calls(library.processes[1]));
  const edited = saveProcessRecord(first.library, { ...first.library.processes[0], expression: 'changed . C' });
  const result = migrateProcesses(edited, doc);
  expect(result.issues.join(' ')).toContain('Conflict for Child');
  expect(result.library.processes).toEqual(edited.processes);
});

it('rejects an unresolved graph atomically and handles self-calls', () => {
  const { library } = migrateProcesses(emptyLibrary(), snapshot(entry('Self', 'ref Self'), entry('Lost', 'ref Missing')));
  expect(() => copyProcessGraph(library, library.processes[1].id)).toThrow(/Resolve/);
  const { root } = copyProcessGraph(library, library.processes[0].id);
  expect(calls(root)[0].targetProcessId).toBe(root.id);
  expect(library.processes).toHaveLength(2);
});

it('round trips unfinished text but rejects malformed workspace structure before restore', () => {
  const draft: ProcessDraft = { processId: '', processName: 'work', referenceId: '', source: 'ref ', target: 'IOD',
    contextText: '{"unfinished":', project: null };
  const state = { version: 1, issues: [], draft };
  expect(readProcessWorkspace(state)).toEqual(state);
  expect(readProcessWorkspace(undefined).draft).toBeUndefined();
  expect(() => readProcessWorkspace({ ...state, draft: { ...draft, source: 4 } })).toThrow(/draft/);
  expect(() => readProcessWorkspace({ ...state, version: 2 })).toThrow(/workspace/);
  const detached = { ...draft, processId: 'deleted' };
  expect(() => readProcessWorkspace({ ...state, draft: detached }, emptyLibrary())).toThrow(/unknown process/);
  expect(snapshotDraft(detached, emptyLibrary())).toEqual(draft);
});
