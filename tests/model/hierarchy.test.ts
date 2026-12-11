import { describe, expect, it, vi } from 'vitest';
import { createHierarchyModel, exportDocument, loadSavedDocument } from '../../src/model';
import type { StateMachineDocument } from '../../src/types/graph';
import type { HierarchyResult, Membership, RegionValidationApi } from '../../src/types/hierarchy';
import { linear, nested } from '../fixtures/hierarchy';

function setup() {
  const maximalRegion = vi.fn<RegionValidationApi['maximalRegion']>();
  const validate = vi.fn<RegionValidationApi['validate']>();
  return { maximalRegion, validate, model: createHierarchyModel({ maximalRegion, validate }) };
}

function valueOf<T>(result: HierarchyResult<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

function approved(entryStateId: string, ...memberStateIds: string[]) {
  const membership: Membership = { entryStateId, memberStateIds };
  return {
    entryCandidates: [entryStateId],
    result: { ok: true, value: membership } as const,
  };
}

function region(doc: StateMachineDocument, id: string) {
  const found = doc.regions.find((item) => item.id === id);
  if (!found) throw new Error(`Missing fixture region ${id}`);
  return found;
}

describe('F1 hierarchy model', () => {
  it('creates a rooted, single-state submachine and derives crossing transitions', () => {
    const { model, maximalRegion } = setup();
    const doc = linear();
    const firstState = doc.nodes[0];
    maximalRegion.mockReturnValueOnce(approved('S2', 'S2').result);
    const { doc: next, regionId } = valueOf(model.create(doc, { kind: 'rooted', stateId: 'S2' }));

    expect(maximalRegion).toHaveBeenCalledWith(doc, { entryStateId: 'S2', parentId: null });
    expect(valueOf(model.get(next, regionId))).toEqual({
      id: regionId, parentId: null, childRegionIds: [], entryStateId: 'S2',
      memberStateIds: ['S2'], incomingTransitionIds: ['S1-S2'], outgoingTransitionIds: ['S2-S3'],
    });
    expect(next.edges).toEqual(doc.edges);
    expect(next.nodes[0]).toBe(firstState);
    expect(doc.nodes.every(({ regionId }) => regionId === null)).toBe(true);
  });

  it('creates an equal nested level with a distinct ID and keeps whole child regions', () => {
    const { model, validate } = setup();
    const doc = nested();
    validate.mockReturnValueOnce(approved('S1', 'S1', 'S2', 'S3'));
    const { doc: next, regionId } = valueOf(model.create(doc, { kind: 'nested', regionId: 'outer' }));

    expect(validate).toHaveBeenCalledWith(doc, { parentId: 'outer' }, {
      entryStateId: 'S1', memberStateIds: ['S1', 'S2', 'S3'],
    });
    expect(valueOf(model.get(next, 'outer'))).toMatchObject({
      memberStateIds: ['S1', 'S2', 'S3'], childRegionIds: [regionId], entryStateId: 'S1',
    });
    expect(valueOf(model.get(next, regionId))).toMatchObject({
      parentId: 'outer', childRegionIds: ['inner'], memberStateIds: ['S1', 'S2', 'S3'], entryStateId: 'S1',
    });
    expect(next.nodes.find(({ id }) => id === 'S2')?.regionId).toBe('inner');
    expect(region(next, 'outer').x).toBeLessThan(region(next, regionId).x);
    expect(region(next, regionId).x).toBeLessThan(region(next, 'inner').x);
    expect(region(doc, 'inner').parentId).toBe('outer');
  });

  it.each([false, true])('creates an enclosing parent with expansion set to %s', (expand) => {
    const { model, maximalRegion } = setup();
    const doc = nested();
    const members = expand ? ['S1', 'S2', 'S3', 'S4'] : ['S1', 'S2', 'S3'];
    maximalRegion.mockReturnValueOnce(approved('S1', ...members).result);
    const { doc: next, regionId } = valueOf(model.create(doc, { kind: 'enclosing', regionId: 'outer' }));

    expect(maximalRegion).toHaveBeenCalledWith(doc, {
      entryStateId: 'S1', parentId: null, includeRegionId: 'outer',
    });
    expect(valueOf(model.get(next, regionId))).toMatchObject({
      childRegionIds: ['outer'], memberStateIds: members, entryStateId: 'S1',
    });
    expect(valueOf(model.get(next, 'outer'))).toMatchObject({
      parentId: regionId, childRegionIds: ['inner'], memberStateIds: ['S1', 'S2', 'S3'],
    });
  });

  it('encloses transitive member positions and the collapsed child proxy without moving either', () => {
    const { model, maximalRegion } = setup();
    const doc = nested();
    const child = region(doc, 'outer');
    Object.assign(child, { x: 200, width: 20, collapsed: true, collapsedPosition: { x: 620, y: 100 } });
    const before = structuredClone(doc);
    maximalRegion.mockReturnValueOnce(approved('S1', 'S1', 'S2', 'S3').result);
    const { doc: next, regionId } = valueOf(model.create(doc, { kind: 'enclosing', regionId: 'outer' }));
    const outer = region(next, regionId);

    expect(outer.x).toBeLessThan(0);
    expect(outer.x + outer.width).toBeGreaterThan(620 + 36);
    expect(region(next, 'outer').collapsedPosition).toEqual(child.collapsedPosition);
    expect(next.nodes).toEqual(doc.nodes);
    expect(next.edges).toEqual(doc.edges);
    expect(doc).toEqual(before);
  });

  it('updates the stored expanded bounds of a collapsed ancestor', () => {
    const { model, validate } = setup();
    const doc = nested(true);
    const outer = region(doc, 'outer');
    outer.collapsed = true;
    validate.mockReturnValueOnce(approved('S1', 'S1', 'S2', 'S3'));
    const { doc: next } = valueOf(model.create(doc, { kind: 'nested', regionId: 'inner' }));
    const expandedBounds = region(next, 'outer');

    expect(expandedBounds.collapsed).toBe(true);
    expect(expandedBounds.x).toBeLessThan(region(next, 'inner').x);
    expect(expandedBounds.x).toBeLessThan(outer.x);
  });

  it('rejects an F2 response that changes the required entry or identical nested membership', () => {
    const { model, maximalRegion, validate } = setup();
    const doc = nested();
    const before = structuredClone(doc);
    maximalRegion.mockReturnValueOnce(approved('S2', 'S1', 'S2', 'S3').result);
    validate.mockReturnValueOnce(approved('S1', 'S1'));

    expect(model.create(doc, { kind: 'enclosing', regionId: 'outer' })).toMatchObject({
      ok: false, error: { code: 'INVALID_MEMBERSHIP' },
    });
    expect(model.create(doc, { kind: 'nested', regionId: 'outer' })).toMatchObject({
      ok: false, error: { code: 'INVALID_MEMBERSHIP' },
    });
    expect(doc).toEqual(before);
  });

  it('updates membership and entry, preserves parent members, and marks PA pending', () => {
    const { model, validate } = setup();
    const doc = nested(true);
    doc.metadata = { note: 'keep me', task2Hierarchy: {
      entryByRegionId: { outer: 'S1', inner: 'S1' }, paStatus: 'synchronized',
    } };
    const proposal = approved('S2', 'S2', 'S3');
    validate.mockReturnValueOnce(proposal);
    const { doc: next } = valueOf(model.update(doc, 'inner', proposal.result.value));

    expect(validate).toHaveBeenCalledWith(doc, { parentId: 'outer', regionId: 'inner' }, proposal.result.value);
    expect(valueOf(model.get(next, 'inner'))).toMatchObject({
      entryStateId: 'S2', memberStateIds: ['S2', 'S3'],
      incomingTransitionIds: ['S1-S2'], outgoingTransitionIds: ['S3-S4'],
    });
    expect(valueOf(model.get(next, 'outer')).memberStateIds).toEqual(['S1', 'S2', 'S3']);
    expect(next.nodes[0].regionId).toBe('outer');
    expect(next.metadata).toEqual({ note: 'keep me', task2Hierarchy: {
      entryByRegionId: { outer: 'S1', inner: 'S2' }, paStatus: 'pending',
    } });
    expect(doc.nodes[0].regionId).toBe('inner');
  });

  it('returns the F2 error unchanged and rejects a placement that splits a child region', () => {
    const { model, validate } = setup();
    const doc = nested();
    const snapshot = structuredClone(doc);
    const membership = { entryStateId: 'S1', memberStateIds: ['S1', 'S2'] };
    const failure = { ok: false, error: { code: 'PARTIAL_OVERLAP', message: 'Whole child required' } } as const;
    validate.mockReturnValueOnce({ result: failure, entryCandidates: [] });
    validate.mockReturnValueOnce(approved('S1', 'S1', 'S2'));

    expect(model.update(doc, 'outer', membership)).toEqual(failure);
    expect(model.update(doc, 'outer', membership)).toMatchObject({
      ok: false, error: { code: 'INVALID_MEMBERSHIP' },
    });
    expect(doc).toEqual(snapshot);
  });

  it('returns a storage error without publishing a document with an invalid retained entry', () => {
    const { model, maximalRegion } = setup();
    const doc = nested();
    doc.metadata = { task2Hierarchy: {
      entryByRegionId: { outer: 'S4', inner: 'S2' }, paStatus: 'synchronized',
    } };
    const before = structuredClone(doc);
    maximalRegion.mockReturnValueOnce(approved('S4', 'S4').result);

    expect(model.create(doc, { kind: 'rooted', stateId: 'S4' })).toMatchObject({
      ok: false, error: { code: 'STORAGE_ERROR' },
    });
    expect(doc).toEqual(before);
  });

  it('promotes direct children and states when a region is removed', () => {
    const { model } = setup();
    const doc = nested();
    const next = valueOf(model.remove(doc, 'outer'));

    expect(next.nodes[0].regionId).toBeNull();
    expect(next.edges).toEqual(doc.edges);
    expect(valueOf(model.get(next, 'inner'))).toMatchObject({ parentId: null, entryStateId: 'S2' });
    expect(next.metadata?.task2Hierarchy).toEqual({ entryByRegionId: { inner: 'S2' }, paStatus: 'pending' });
    expect(model.get(next, 'outer')).toMatchObject({ ok: false, error: { code: 'UNKNOWN_ID' } });
  });

  it('reopens a legacy document and uses F2 to infer a unique entry without modifying metadata', () => {
    const { model, validate } = setup();
    const legacy = nested();
    delete legacy.metadata;
    const doc = valueOf(model.load(exportDocument(legacy)));
    validate.mockReturnValueOnce(approved('S2', 'S2', 'S3'));

    expect(valueOf(model.get(doc, 'inner')).entryStateId).toBe('S2');
    expect(validate).toHaveBeenCalledWith(doc, { parentId: 'outer', regionId: 'inner' }, {
      entryStateId: null, memberStateIds: ['S2', 'S3'],
    });
    expect(doc.metadata).toBeUndefined();
  });

  it('round-trips hierarchy through existing JSON entry points and reports invalid saved entries', () => {
    const { model, validate } = setup();
    const doc = nested();
    validate.mockReturnValueOnce(approved('S2', 'S2', 'S3'));
    const { doc: next, regionId } = valueOf(model.create(doc, { kind: 'nested', regionId: 'inner' }));
    const json = valueOf(model.save(next));
    const reopened = loadSavedDocument(json);

    expect(valueOf(model.get(reopened, regionId))).toEqual(valueOf(model.get(next, regionId)));
    expect(region(reopened, regionId)).toMatchObject(region(next, regionId));
    expect(valueOf(model.load(json))).toEqual(reopened);

    const invalid = json.replace(`"${regionId}": "S2"`, `"${regionId}": "S4"`);
    expect(model.load(invalid)).toMatchObject({ ok: false, error: { code: 'STORAGE_ERROR' } });
    expect(() => loadSavedDocument(invalid)).toThrow('must belong to region');
  });
});
