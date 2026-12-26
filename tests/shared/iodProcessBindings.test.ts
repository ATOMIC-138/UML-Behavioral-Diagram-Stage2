import { expect, it, vi } from 'vitest';
import { generateIOD, sampleContext } from '../../src/shared/iodAlgebra';
import { format, parseDrawing } from '../../src/shared/interactionOverview';
import { emptyLibrary, readLibrary, type RecordData } from '../../src/shared/libraries/model';
import { AmbiguousReferences, saveProcessRecord } from '../../src/shared/libraries/process';
import { iodBinder, linkedProcess, refreshOverview, renameTokens, selectProcess } from '../../src/shared/libraries/iod';
import { PROJECT_KINDS, readProject, serializeProject } from '../../src/shared/projectDocument';
import { saveSharedProcess } from '../../src/ui/saveSharedProcess';

const source = 'ref Validate >> ref Charge >> ref Validate';
function fixture() {
  const definitions = {
    Validate: { kind: 'SD', source: 'request . reply . C' },
    Charge: { kind: 'SD', source: 'charge . C' },
  };
  let library = emptyLibrary();
  for (const [name, expression] of Object.entries({ Validate: definitions.Validate.source,
    Charge: definitions.Charge.source, Main: source })) {
    library = saveProcessRecord(library, { id: 'P' + name, name, expression, references: [] });
  }
  const [validate, charge, main] = library.processes;
  const context = JSON.stringify({ ...JSON.parse(sampleContext), definitions });
  const doc = generateIOD(source, context, {}, iodBinder(library, source, main, {}));
  const uses = doc.nodes.filter(n => n.target);
  return { library, validate, charge, main, context, doc, uses };
}

it('projects the saved reference IDs and keeps repeated calls distinct', () => {
  const { uses, main } = fixture();
  expect(uses.map(n => n.targetProcessId)).toEqual(['PValidate', 'PCharge', 'PValidate']);
  expect(uses.map(n => n.referenceId)).toEqual((main.references as RecordData[]).map(r => r.id));
  expect(new Set(uses.map(n => n.referenceId)).size).toBe(3);
});

it('opens by ID despite a custom label and returns without changing the drawing or copying a record', () => {
  const { library, uses, validate, doc } = fixture();
  const original = structuredClone(doc);
  const record = linkedProcess(library, { ...uses[0], label: 'Charge' })!;
  expect(record).toBe(validate);
  const next = saveSharedProcess(library, { ...record, expression: 'request . C' });
  expect(next.processes).toHaveLength(3);
  expect(linkedProcess(next, uses[2])?.expression).toBe('request . C');
  expect(doc).toEqual(original);
  expect(refreshOverview(doc, library, next).stale).toBe(true);
});

it('round trips project exchange and overview, including manually linked and unresolved uses', () => {
  const { library, uses, charge, doc } = fixture();
  Object.assign(uses[0], selectProcess(uses[0], charge), { bindings: 'x=3', x: 91 });
  const workspaces = Object.fromEntries(PROJECT_KINDS.map(kind => [kind, {
    importJsonText: vi.fn(), fitToView: vi.fn(),
    exportProjectSnapshot: () => kind === 'interaction-overview' ? { format, version: 1, ...doc } : { kind },
  }])) as unknown as Parameters<typeof serializeProject>[0];
  const project = readProject(JSON.parse(serializeProject(workspaces, 'interaction-overview', { exchange: library })));
  const restored = parseDrawing(JSON.stringify(project.diagrams['interaction-overview']));
  expect(restored.nodes).toEqual(doc.nodes);
  const node = restored.nodes.find(n => n.id === uses[0].id)!;
  expect(linkedProcess(readLibrary(project.sharedLibraries!.exchange), node)?.id).toBe(charge.id);
  expect(linkedProcess(emptyLibrary(), node)).toBeUndefined();
  expect(() => parseDrawing(JSON.stringify({ format, ...doc, nodes: doc.nodes.map(n =>
    n.id === node.id ? { ...n, referenceId: uses[1].referenceId } : n) }))).toThrow(/duplicate/);
});

it('renames bound PA tokens, overview targets and context without touching IDs, geometry or custom labels', () => {
  const { library, validate, main, doc, uses } = fixture();
  uses[0].label = 'Custom';
  const renamed = saveProcessRecord(library, { ...validate, name: 'Verify' });
  const updated = refreshOverview(doc, library, renamed);
  expect(updated.source).toBe('ref Verify >> ref Charge >> ref Verify');
  expect(renamed.processes[2].expression).toBe(updated.source);
  expect((renamed.processes[2].references as RecordData[]).map(r => r.id))
    .toEqual((main.references as RecordData[]).map(r => r.id));
  expect(JSON.parse(updated.context!).definitions.Verify.source).toBe(validate.expression);
  expect(updated.nodes.filter(n => n.target).map(n => n.label)).toEqual(['Custom', 'Charge', 'Verify']);
  expect(updated.nodes).toEqual(doc.nodes.map(n => n.target === 'Validate'
    ? { ...n, target: 'Verify', label: n.label === 'Custom' ? 'Custom' : 'Verify' } : n));
  expect(parseDrawing(JSON.stringify({ format, ...updated })).nodes).toEqual(updated.nodes);
  expect(renameTokens('ref Validate >> ref Validate2 >> "ref Validate"', new Map([['Validate', 'Verify']])))
    .toBe('ref Verify >> ref Validate2 >> "ref Validate"');
});

it('blocks ambiguous deletion, supports cancellation and only resets ambiguous IDs on confirmation', () => {
  const { library, main, uses } = fixture();
  const edit = { ...main, expression: 'ref Charge >> ref Validate' };
  expect(() => saveProcessRecord(library, edit)).toThrow(AmbiguousReferences);
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal('window', { confirm });
  try {
    expect(() => saveSharedProcess(library, edit)).toThrow(/cancelled/);
    expect(main.expression).toBe(source);
    const next = saveSharedProcess(library, edit);
    const refs = next.processes[2].references as RecordData[];
    expect(refs[0].id).toBe(uses[1].referenceId);
    expect(uses.map(n => n.referenceId)).not.toContain(refs[1].id);
  } finally { vi.unstubAllGlobals(); }
});

it('does not hijack a local SD or reuse an occurrence from an edited draft', () => {
  const { library, main, context, uses } = fixture();
  const draft = 'ref Validate';
  const local = generateIOD(draft, context, {}, iodBinder(library, draft, main, { Validate: {} }));
  expect(local.nodes.find(n => n.target)?.targetProcessId).toBeUndefined();
  const fresh = iodBinder(library, draft, main, {})('Validate');
  expect(fresh.targetProcessId).toBe('PValidate');
  expect(uses.map(n => n.referenceId)).not.toContain(fresh.referenceId);
});
