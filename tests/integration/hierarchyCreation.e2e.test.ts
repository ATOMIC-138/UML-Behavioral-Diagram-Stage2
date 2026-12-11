import { describe, expect, it } from 'vitest';

import { createHierarchyFromMenu } from '../../src/editor/hierarchyCreation';
import { createHierarchyModel, regionValidation } from '../../src/model';
import { backend } from '../../src/editor/backend';
import { openSavedDocument } from '../../src/editor/session';

import {
  linear,
  sideEntry,
  parallelJoin,
  nested,
} from '../fixtures/hierarchy';

import type { StateMachineDocument } from '../../src/types/graph';

// Connect the real F1 and F2 APIs.
const model = createHierarchyModel(regionValidation);

// Helper function: extract a successful creation result.
function requireSuccess(
  result: ReturnType<typeof createHierarchyFromMenu>,
) {
  if (!result.ok) {
    throw new Error(
      `${result.error.code}: ${result.error.message}`,
    );
  }

  return result.value;
}

// Helper function: find direct members of a submachine.
function directMembers(
  doc: StateMachineDocument,
  regionId: string,
) {
  return doc.nodes
    .filter((node) => node.regionId === regionId)
    .map((node) => node.id)
    .sort();
}

describe('O2 Creation End-to-End Integration', () => {

  // E2E-01: Create a maximal rooted submachine.
  it('creates a maximal rooted submachine', () => {
    const doc = linear();

    const result = requireSuccess(
      createHierarchyFromMenu(
        doc,
        { kind: 'rooted', stateId: 'S2' },
        model,
      ),
    );

    expect(directMembers(result.doc, result.regionId))
      .toEqual(['S2', 'S3', 'S4', 'S5']);

    expect(result.doc.nodes.find((n) => n.id === 'S1')?.regionId)
      .toBeNull();

    expect(result.doc.edges).toEqual(doc.edges);
  });

  // E2E-02: Create an enclosing submachine.
  it('creates an enclosing submachine', () => {
    const first = requireSuccess(
      createHierarchyFromMenu(
        linear(),
        { kind: 'rooted', stateId: 'S2' },
        model,
      ),
    );

    const enclosing = requireSuccess(
      createHierarchyFromMenu(
        first.doc,
        { kind: 'enclosing', regionId: first.regionId },
        model,
      ),
    );

    const originalRegion = enclosing.doc.regions.find(
      (r) => r.id === first.regionId,
    );

    expect(enclosing.regionId).not.toBe(first.regionId);
    expect(originalRegion?.parentId).toBe(enclosing.regionId);
    expect(enclosing.doc.regions).toHaveLength(2);
  });

  // E2E-03: Create a nested submachine.
  it('creates a nested submachine with equal membership', () => {
    const first = requireSuccess(
      createHierarchyFromMenu(
        linear(),
        { kind: 'rooted', stateId: 'S2' },
        model,
      ),
    );

    const child = requireSuccess(
      createHierarchyFromMenu(
        first.doc,
        { kind: 'nested', regionId: first.regionId },
        model,
      ),
    );

    const childRegion = child.doc.regions.find(
      (r) => r.id === child.regionId,
    );

    expect(childRegion?.parentId).toBe(first.regionId);

    expect(directMembers(child.doc, child.regionId))
      .toEqual(['S2', 'S3', 'S4', 'S5']);
  });

  // E2E-04: Prevent illegal side entry.
  it('excludes states with an external side entry', () => {
    const result = requireSuccess(
      createHierarchyFromMenu(
        sideEntry(),
        { kind: 'rooted', stateId: 'S1' },
        model,
      ),
    );

    expect(directMembers(result.doc, result.regionId))
      .toEqual(['S1']);
  });

  // E2E-05: Respect parent boundaries.
  it('keeps a new submachine within its parent region', () => {
    const result = requireSuccess(
      createHierarchyFromMenu(
        nested(),
        { kind: 'rooted', stateId: 'S3' },
        model,
      ),
    );

    const region = result.doc.regions.find(
      (r) => r.id === result.regionId,
    );

    expect(region?.parentId).toBe('inner');

    expect(directMembers(result.doc, result.regionId))
      .toEqual(['S3']);

    expect(result.doc.nodes.find((n) => n.id === 'S4')?.regionId)
      .toBeNull();
  });

  // E2E-06: Allow multiple outgoing transitions.
  it('allows multiple exits from a submachine', () => {
    const doc: StateMachineDocument = {
      schemaVersion: '1.0',
      layoutApplied: true,
      nodes: ['A', 'B', 'C', 'X', 'Y'].map(
        (id, index) => ({
          id,
          x: index * 150,
          y: 0,
          width: 80,
          height: 40,
          regionId: null,
        }),
      ),
      edges: [
        ['A', 'B'],
        ['A', 'C'],
        ['X', 'B'],
        ['Y', 'C'],
      ].map(([source, target]) => ({
        id: `${source}-${target}`,
        source,
        target,
        waypoints: [],
      })),
      regions: [],
    };

    const result = requireSuccess(
      createHierarchyFromMenu(
        doc,
        { kind: 'rooted', stateId: 'A' },
        model,
      ),
    );

    expect(directMembers(result.doc, result.regionId))
      .toEqual(['A']);

    expect(result.doc.edges.filter((e) => e.source === 'A'))
      .toHaveLength(2);

    expect(result.doc.edges).toEqual(doc.edges);
  });

  // E2E-07: Exclude a parallel join.
  it('does not absorb a join reached from another branch', () => {
    const result = requireSuccess(
      createHierarchyFromMenu(
        parallelJoin(),
        { kind: 'rooted', stateId: 'A' },
        model,
      ),
    );

    expect(directMembers(result.doc, result.regionId))
      .toEqual(['A']);

    expect(result.doc.nodes.find((n) => n.id === 'Join')?.regionId)
      .toBeNull();

    expect(result.doc.nodes.find((n) => n.id === 'End')?.regionId)
      .toBeNull();
  });

  // E2E-08: Save and reopen a three-level hierarchy.
it('preserves hierarchy and layout after save and reopen', () => {
  // Normalize the fixture using the existing document loader.
  const initial = openSavedDocument(
    backend.exportDocument(linear()),
  ).doc;

  const first = requireSuccess(
    createHierarchyFromMenu(
      initial,
      { kind: 'rooted', stateId: 'S2' },
      model,
    ),
  );

  const enclosing = requireSuccess(
    createHierarchyFromMenu(
      first.doc,
      { kind: 'enclosing', regionId: first.regionId },
      model,
    ),
  );

  const child = requireSuccess(
    createHierarchyFromMenu(
      enclosing.doc,
      { kind: 'nested', regionId: first.regionId },
      model,
    ),
  );

  const saved = backend.exportDocument(child.doc);
  const reopened = openSavedDocument(saved);

  expect(reopened.comparison).toBeNull();
  expect(reopened.doc.nodes).toEqual(child.doc.nodes);
  expect(reopened.doc.edges).toEqual(child.doc.edges);

  expect(reopened.doc.regions).toEqual(
  child.doc.regions.map((region) => ({
    ...region,
    collapsedPosition: region.collapsedPosition,
    collapsedRadius: region.collapsedRadius ?? 36,
    label: region.label,
  })),
);

  expect(reopened.doc.metadata).toEqual(child.doc.metadata);
  expect(reopened.doc.regions).toHaveLength(3);
});

  // E2E-09: Failed creation must not modify the document.
  it('preserves the original document when creation fails', () => {
    const doc = linear();
    const before = JSON.stringify(doc);

    const result = createHierarchyFromMenu(
      doc,
      { kind: 'rooted', stateId: 'nonexistent-state' },
      model,
    );

    expect(result.ok).toBe(false);
    expect(JSON.stringify(doc)).toBe(before);
  });
});