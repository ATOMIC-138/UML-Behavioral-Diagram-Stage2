import type { StateMachineDocument } from '../../src/types/graph';
import type { HierarchyMetadata, RegionId, StateId } from '../../src/types/hierarchy';

type FixtureState = readonly [id: StateId, x: number, y: number, regionId?: RegionId];
type FixtureEdge = readonly [source: StateId, target: StateId];

function graph(states: readonly FixtureState[], edges: readonly FixtureEdge[]): StateMachineDocument {
  return {
    schemaVersion: '1.0',
    layoutApplied: true,
    nodes: states.map(([id, x, y, regionId = null]) => ({ id, x, y, regionId, width: 80, height: 40 })),
    edges: edges.map(([source, target]) => ({ id: `${source}-${target}`, source, target, waypoints: [] })),
    regions: [],
  };
}

export function linear() {
  return graph(
    [['S1', 0, 0], ['S2', 180, 0], ['S3', 360, 0], ['S4', 540, 0], ['S5', 720, 0]],
    [['S1', 'S2'], ['S2', 'S3'], ['S3', 'S4'], ['S4', 'S5']],
  );
}

export function sideEntry() {
  return graph(
    [['S1', 0, 0], ['S2', 180, 0], ['S3', 360, 0], ['X', 0, 140]],
    [['S1', 'S2'], ['S2', 'S3'], ['X', 'S2']],
  );
}

export function alternatives() {
  return graph(
    [['R', 0, 70], ['A', 180, 0], ['B', 180, 140], ['X', 360, 0], ['Y', 360, 140]],
    [['R', 'A'], ['R', 'B'], ['A', 'X'], ['B', 'Y']],
  );
}

export function parallelJoin() {
  return graph(
    [['Fork', 0, 70], ['A', 180, 0], ['B', 180, 140], ['Join', 360, 70], ['End', 540, 70]],
    [['Fork', 'A'], ['Fork', 'B'], ['A', 'Join'], ['B', 'Join'], ['Join', 'End']],
  );
}

export function nested(equalMembership = false): StateMachineDocument {
  const doc = graph(
    [['S1', 0, 0, 'outer'], ['S2', 180, 0, 'inner'], ['S3', 360, 0, 'inner'], ['S4', 540, 0]],
    [['S1', 'S2'], ['S2', 'S3'], ['S3', 'S4']],
  );
  const innerEntry = equalMembership ? 'S1' : 'S2';
  if (equalMembership) doc.nodes[0].regionId = 'inner';

  return {
    ...doc,
    regions: [
      { id: 'outer', parentId: null, x: -40, y: -40, width: 520, height: 120, collapsed: false },
      { id: 'inner', parentId: 'outer', x: equalMembership ? -20 : 160, y: -20,
        width: equalMembership ? 480 : 300, height: 80, collapsed: false },
    ],
    metadata: {
      task2Hierarchy: {
        entryByRegionId: { outer: 'S1', inner: innerEntry },
        paStatus: 'pending',
      } satisfies HierarchyMetadata,
    },
  };
}
