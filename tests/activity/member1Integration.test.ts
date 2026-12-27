import { expect, it } from 'vitest';
import { resolveActivityDraft, resolveActivityReferences } from '../../src/activity/sharedSync';
import { emptyLibrary, readLibrary } from '../../src/shared/libraries/model';
import { insertProcessReference, saveProcessRecord } from '../../src/shared/libraries/process';
import { migrateProcesses } from '../../src/shared/libraries/processMigration';

const globalPay = { id: 'global', name: 'Pay', expression: 'i1 . C', references: [] };
const scopedPay = { ...globalPay, id: 'scoped', scope: 'B', expression: 'i2 . C' };
const library = () => readLibrary({ ...emptyLibrary(), processes: [globalPay, scopedPay] });

it('uses AD scope for saved owners and rejects a scoped draft instead of substituting the global homonym', () => {
  const base = library();
  const { source, pick } = insertProcessReference('', scopedPay);
  const owner = { id: 'main', name: 'Main', scope: 'B', expression: source, references: [] };
  const saved = saveProcessRecord(base, owner, false, [pick]);
  expect(resolveActivityDraft(source, {}, saved, owner.id, [])).toMatchObject({
    processId: owner.id, definitions: { Pay: { source: scopedPay.expression } },
  });
  expect(() => resolveActivityDraft(source, {}, base, '', [pick])).toThrow(/scope/);
  expect(() => resolveActivityDraft(source + ' >> ref Pay', {}, saved, owner.id, [])).toThrow(/scope/);
  expect(resolveActivityDraft(source, {}, base, '', [insertProcessReference('', globalPay).pick]))
    .toMatchObject({ definitions: { Pay: { origin: globalPay.id } }, libraryReferencesOnly: true });
  expect(() => resolveActivityDraft(source, { definitions: { Pay: { kind: 'AD', source: 'i3 . C' } } },
    base, '', [insertProcessReference('', globalPay).pick])).toThrow(/target/);
});

it('keeps cross-scope PA links but refuses an incompatible direct or nested Activity projection', () => {
  const { source, pick } = insertProcessReference('', scopedPay);
  const saved = saveProcessRecord(library(), { id: 'm', name: 'Main', expression: source, references: [] }, false, [pick]);
  const original = structuredClone(saved);
  expect(() => resolveActivityDraft(source, {}, saved, 'm', [])).toThrow(/scope/);
  expect(() => resolveActivityReferences('ref Main', {}, saved)).toThrow(/Invalid process reference/);
  expect(saved).toEqual(original);
});

it('blocks unresolved migration references before AD checking and preserves the occurrence', () => {
  const { library: lib } = migrateProcesses(emptyLibrary(), { metadata: { modelId: 'X', referenceDefinitions: [
    { name: 'Foo', processAlgebra: 'ref Pay' }, { name: 'Pay', processAlgebra: 'i1 . C' },
  ] } }, () => [{ name: 'Pay', processAlgebra: 'i2 . C' }]);
  const before = structuredClone(lib);
  expect(() => resolveActivityDraft('ref Pay', {}, lib, lib.processes[0].id, [])).toThrow(/Resolve pending/);
  expect(() => resolveActivityReferences('ref Foo', {}, lib)).toThrow(/Invalid process reference/);
  expect(lib).toEqual(before);
});
