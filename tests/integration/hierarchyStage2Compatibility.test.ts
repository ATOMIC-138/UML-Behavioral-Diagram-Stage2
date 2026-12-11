
import { describe, expect, it } from 'vitest';
import { reconcileHierarchyEdit } from '../../src/model/hierarchyMetadata';
import { createHierarchyModel, regionValidation } from '../../src/model';
import { removeElement } from '../../src/model/graphModel';
import { loadSavedDocument, exportDocument } from '../../src/model/serialization';
import type { StateMachineDocument } from '../../src/types/graph';
import { nested } from '../fixtures/hierarchy';

const model = createHierarchyModel(regionValidation);

describe('F&O and the Stage 2 UML model', () => {
  it('allows scoped creation in a document with unrelated composite endpoints', () => {
    const doc = nested();
    doc.edges.push({ id: 'legacy-composite-edge', source: 'outer', target: 'S4', waypoints: [] });
    const result = model.create(doc, { kind: 'rooted', stateId: 'S4' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error.message);
    expect(result.value.doc.edges).toEqual(doc.edges);
    expect(result.value.doc.nodes.find(({ id }) => id === 'S4')?.regionId).toBe(result.value.regionId);
    expect(model.create(doc, { kind: 'enclosing', regionId: 'outer' }).ok).toBe(false);
  });

  it('keeps orthogonal lanes in their composite and allows nesting inside a lane', () => {
    const doc = nested();
    doc.regions[1].role = 'orthogonal-region';
    expect(model.create(doc, { kind: 'nested', regionId: 'outer' }).ok).toBe(false);
    const result = model.create(doc, { kind: 'rooted', stateId: 'S2' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error.message);
    expect(result.value.doc.regions.find(({ id }) => id === 'inner')?.parentId).toBe('outer');
    expect(result.value.doc.regions.find(({ id }) => id === result.value.regionId)?.parentId).toBe('inner');
  });

  it('keeps the surviving hierarchy serializable after the UML editor deletes an entry', () => {
    const doc: StateMachineDocument = nested();
    doc.metadata = { task2Hierarchy: { entryByRegionId: { outer: 'S1', inner: 'S2' }, paStatus: 'synchronized' } };
    const after = reconcileHierarchyEdit(doc, removeElement(doc, 'S1', 'node'));
    expect(loadSavedDocument(exportDocument(after)).metadata).toEqual({
      task2Hierarchy: { entryByRegionId: { inner: 'S2' }, paStatus: 'pending' },
    });
  });
});
