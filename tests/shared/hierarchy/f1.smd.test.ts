import { expect, test } from 'vitest';
import { createHierarchyModel } from '../../../src/model/hierarchy';
import { indexRegionMembers } from '../../../src/model/hierarchyMetadata';
import { indexEndpointRegions } from '../../../src/model/regionHierarchy';
import { regionValidation } from '../../../src/model/regionValidation';
import { importExternalGraph, loadSavedDocument } from '../../../src/model/serialization';
import { indexSmdHierarchy, smdHierarchyId, smdMemberId, smdModelAdapter } from '../../../src/shared/hierarchy/adapters/smd/model';
import { nested } from '../../fixtures/hierarchy';

test('projects native entries, roles and transitions while preserving legacy JSON', () => {
  const document = nested();
  document.regions[1].role = 'orthogonal-region';
  document.metadata!.task2Hierarchy = { entryByRegionId: { outer: 'S1', inner: 'S2' }, paStatus: 'synchronized' };
  document.metadata!.extra = { keep: true };
  const model = createHierarchyModel(regionValidation);
  const saved = model.save(document);
  if (!saved.ok) throw new Error(saved.error.message);
  const loaded = model.load(saved.value);
  if (!loaded.ok) throw new Error(loaded.error.message);
  const snapshot = smdModelAdapter.read(loaded.value, 'rev5', 'fixture-smd');
  if (!snapshot.ok) throw new Error(snapshot.error.message);
  expect(snapshot.value.source).toMatchObject({
    documentKey: 'fixture-smd', revision: 'rev5',
    metadata: { nativeMetadata: { extra: { keep: true } }, task2Hierarchy: document.metadata!.task2Hierarchy, transitions: document.edges },
  });
  expect(snapshot.value.source.nodes[1]).toMatchObject({
    kind: 'orthogonal-region', parentId: smdHierarchyId('outer'),
    membership: { kind: 'direct', ids: [smdMemberId('S2'), smdMemberId('S3')] },
  });
  const queries = indexSmdHierarchy(loaded.value);
  if (!queries.ok) throw new Error(queries.error.message);
  expect(queries.value.memberIds(smdHierarchyId('outer'), 'recursive'))
    .toEqual({ ok: true, value: ['S1','S2','S3'].map(smdMemberId) });
  expect(indexRegionMembers(loaded.value).get('outer')).toEqual(new Set(['S1', 'S2', 'S3']));
  expect(model.get(loaded.value, 'inner')).toMatchObject({
    ok: true, value: { entryStateId: 'S2', incomingTransitionIds: ['S1-S2'], outgoingTransitionIds: ['S3-S4'] },
  });
});

test('transition scope excludes composite endpoints themselves and keeps cross-root edges', () => {
  const document = nested();
  const scopes = indexEndpointRegions(document);
  expect(scopes.chain('inner')).toEqual(['outer']);
  expect(scopes.chain('S2')).toEqual(['outer', 'inner']);
  expect(scopes.common('inner', 'S2')).toBe('outer');
  expect(scopes.common('S2', 'S3')).toBe('inner');
  expect(scopes.common('S2', 'S4')).toBeNull();
});

test('both JSON import paths still reject parent cycles without hierarchy metadata', () => {
  const document = nested();
  document.regions[0].parentId = 'inner';
  delete document.metadata;
  expect(() => loadSavedDocument(document)).toThrow(/Cyclic region hierarchy/);
  expect(() => importExternalGraph({ ...document, layoutApplied: false })).toThrow(/Cyclic region hierarchy/);
});
