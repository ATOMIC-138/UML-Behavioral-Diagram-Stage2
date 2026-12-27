import { expect, it } from 'vitest';
import { emptyLibrary, readLibrary, type RecordData } from '../../src/shared/libraries/model';
import { insertProcessReference, movePicks, resolveProcessReference, saveProcessRecord } from '../../src/shared/libraries/process';
import { migrateProcesses } from '../../src/shared/libraries/processMigration';
import { hasProcessDraftEdits, readProcessWorkspace, refreshDraft, type ProcessDraft } from '../../src/shared/libraries/processWorkspace';
import { iodBinder, linkedProcess, refreshOverview } from '../../src/shared/libraries/iod';
import { generateIOD, sampleContext } from '../../src/shared/iodAlgebra';
import { format, parseDrawing } from '../../src/shared/interactionOverview';

const global = { id: 'globalPay', name: 'Pay', expression: 'request . C', references: [] };
const scoped = { id: 'scopeB', name: 'Pay', scope: 'B', expression: 'charge . C', references: [] };
const caller = { id: 'main', name: 'Main', references: [] };
const library = () => readLibrary({ ...emptyLibrary(), processes: [global, scoped] });
const refs = (p: RecordData) => p.references as RecordData[];

it('keeps a picked ID through a surrounding edit, unfinished project reopen and unrelated rename', () => {
  const lib = library();
  const { source, pick } = insertProcessReference('', scoped);
  const expression = '(' + source + ')';
  const shifted = movePicks(source, expression, [pick]);
  const workspace = readProcessWorkspace(JSON.parse(JSON.stringify({ version: 1, issues: [], draft: {
    processId: '', processName: 'Main', source: expression, contextText: '', target: 'IOD',
    project: null, referenceId: global.id, picks: shifted,
  } })), lib);
  const saved = saveProcessRecord(lib, { ...caller, expression }, false, workspace.draft!.picks);
  const refreshed = refreshDraft(workspace.draft!, lib, saveProcessRecord(lib, { ...scoped, name: 'Renamed' }));
  expect(refreshed.source).toBe('(ref Renamed)');
  expect(refreshed.picks?.[0]).toMatchObject({ id: pick.id, token: 'Renamed', start: 5, end: 12 });
  const edited = saveProcessRecord(saved, { ...saved.processes[2], expression: 'ref Pay >> i1 . C' });
  const renamed = saveProcessRecord(edited, { ...global, name: 'Other' });
  expect(renamed.processes[2].expression).toBe('ref Pay >> i1 . C');
  expect(refs(renamed.processes[2])[0]).toMatchObject({ targetProcessId: scoped.id, id: pick.id });
  const final = saveProcessRecord(readLibrary(renamed), { ...scoped, name: 'BPay' });
  expect(final.processes[2].expression).toBe('ref BPay >> i1 . C');
  expect(refs(final.processes[2])[0]).toMatchObject({ targetProcessId: scoped.id, id: pick.id, end: 8 });
  expect(() => saveProcessRecord(emptyLibrary(), { ...caller, expression: source }, false, [pick])).toThrow();
});

it('keeps same-name targets distinct during IOD generation, navigation, selective rename and reopen', () => {
  const a = insertProcessReference('', global);
  const b = insertProcessReference(a.source, scoped);
  const saved = saveProcessRecord(library(), { ...caller, expression: b.source }, false, [a.pick, b.pick]);
  const definitions = Object.fromEntries([global, scoped].map(p =>
    ['@process:' + p.id, { kind: 'SD', source: p.expression }]));
  const doc = generateIOD(b.source, JSON.stringify({ ...JSON.parse(sampleContext), definitions }),
    {}, iodBinder(saved, b.source, saved.processes[2], {}));
  const renamed = saveProcessRecord(saved, { ...scoped, name: 'PrivatePay' });
  const drawing = parseDrawing(JSON.stringify({ format, ...refreshOverview(doc, saved, renamed) }));
  expect(drawing.source).toBe('ref Pay >> ref PrivatePay');
  const uses = drawing.nodes.filter(n => n.referenceId);
  expect(uses.map(n => linkedProcess(renamed, n)?.name)).toEqual(['Pay','PrivatePay']);
  expect(uses.map(n => n.referenceId)).toEqual([a.pick.id,b.pick.id]);
  expect(refs(renamed.processes[2]).map(r => r.id)).toEqual([a.pick.id,b.pick.id]);
});

it('preserves blocked IDs on save, migration retry, project reopen and unrelated edits until explicit resolution', () => {
  const snapshot = { metadata: { modelId: 'X', referenceDefinitions: [
    { name: 'Foo', processAlgebra: 'ref Bar' }, { name: 'Bar', processAlgebra: 'i1 . C' },
  ] } };
  const { library: lib } = migrateProcesses(emptyLibrary(), snapshot, () => [{ name: 'Bar', processAlgebra: 'other . C' }]);
  const [foo, bar] = lib.processes;
  const blocked = refs(foo)[0];
  expect(blocked).toMatchObject({ targetProcessId: null, blocked: true });
  const saved = saveProcessRecord(lib, foo);
  expect(saved).toEqual(lib);
  const again = migrateProcesses(readLibrary(JSON.parse(JSON.stringify(saved))), snapshot).library;
  expect(refs(again.processes[0])[0]).toEqual(blocked);
  const edited = saveProcessRecord(again, { ...foo, references: [], expression: '(ref Bar)' });
  expect(refs(edited.processes[0])[0]).toMatchObject({ id: blocked.id, targetProcessId: null, start: 5 });
  expect(() => saveProcessRecord(lib, { ...foo, expression: 'i1 . C' })).toThrow(/Resolve/);
  expect(() => resolveProcessReference(lib, foo.id, blocked.id, foo.id)).toThrow();
  const resolved = resolveProcessReference(lib, foo.id, blocked.id, bar.id);
  expect(refs(resolved.processes[0])[0]).toMatchObject({ id: blocked.id, targetProcessId: bar.id });
  expect(refs(lib.processes[0])[0].targetProcessId).toBeNull();
  expect(saveProcessRecord(resolved, resolved.processes[0])).toEqual(resolved);
});

it('protects older null references with no blocked flag against an ordinary resave', () => {
  const lib = library();
  const ref = { id: 'old', token: 'Pay', start: 4, end: 7, targetProcessId: null, arguments: ['x'] };
  const row = { ...caller, expression: 'ref Pay', references: [ref] };
  lib.processes.push(row);
  expect(saveProcessRecord(lib, row).processes[2]).toEqual(row);
});

it('treats clearing or corrupting saved context as an unsaved draft edit', () => {
  const saved: RecordData = {
    id: 'acquire', name: 'Acquire', expression: 'i1 . C',
    context: { definitions: { C: { kind: 'SD', source: 'i1' } } }, references: [],
  };
  const draft: ProcessDraft = {
    processId: 'acquire', processName: 'Acquire', referenceId: '', source: 'i1 . C',
    contextText: JSON.stringify(saved.context, null, 2), target: 'SD', project: null,
  };
  expect(hasProcessDraftEdits(draft, saved)).toBe(false);
  expect(hasProcessDraftEdits({ ...draft, contextText: '' }, saved)).toBe(true);
  expect(hasProcessDraftEdits({ ...draft, contextText: '  ' }, saved)).toBe(true);
  expect(hasProcessDraftEdits({ ...draft, contextText: '{' }, saved)).toBe(true);
});
