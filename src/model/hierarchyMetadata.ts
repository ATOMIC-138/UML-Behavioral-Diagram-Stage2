import { indexSmdHierarchy, smdMemberId, smdNativeRegionId } from '../shared/hierarchy/adapters/smd/model';
import type { IndexedHierarchyQueries } from '../shared/hierarchy/core/queries';
import type { StateMachineDocument } from '../types/graph';
import type { HierarchyMetadata, RegionId, StateId } from '../types/hierarchy';

export function indexRegionMembers(doc: StateMachineDocument, queries?: IndexedHierarchyQueries): Map<RegionId, Set<StateId>> {
  if (!queries) {
    const indexed = indexSmdHierarchy(doc);
    if (!indexed.ok) throw new Error(indexed.error.message);
    queries = indexed.value;
  }
  const members = new Map(doc.regions.map(({ id }) => [id, new Set<StateId>()]));
  // Preserve document node order in legacy membership lists and PA output.
  for (const { id } of doc.nodes) {
    const owners = queries.memberships(smdMemberId(id), 'recursive');
    if (!owners.ok) throw new Error(owners.error.message);
    for (const owner of owners.value) members.get(smdNativeRegionId(owner))!.add(id);
  }
  return members;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readHierarchyMetadata(doc: StateMachineDocument): HierarchyMetadata | undefined {
  if (!doc.metadata || !Object.hasOwn(doc.metadata, 'task2Hierarchy')) return undefined;
  const data = doc.metadata.task2Hierarchy;
  if (!isRecord(data) || (data.paStatus !== 'pending' && data.paStatus !== 'synchronized')) {
    throw new Error('Invalid task2Hierarchy or PA status');
  }
  const entries = data.entryByRegionId;
  if (!isRecord(entries) || Object.values(entries).some((entry) => typeof entry !== 'string')) {
    throw new Error('Invalid task2Hierarchy.entryByRegionId');
  }
  return { paStatus: data.paStatus, entryByRegionId: entries as Record<RegionId, StateId> };
}

export function assertHierarchyMetadata(doc: StateMachineDocument, queries?: IndexedHierarchyQueries): void {
  const metadata = readHierarchyMetadata(doc);
  if (!metadata) return;
  const members = indexRegionMembers(doc, queries);
  for (const [regionId, stateId] of Object.entries(metadata.entryByRegionId)) {
    if (!members.get(regionId)?.has(stateId)) {
      throw new Error(`Entry ${stateId} must belong to region ${regionId}`);
    }
  }
}

/** Keep F&O storage valid after ordinary UML structural edits, including Delete. */
export function reconcileHierarchyEdit(previous: StateMachineDocument, next: StateMachineDocument): StateMachineDocument {
  const metadata = readHierarchyMetadata(next);
  if (!metadata) return next;

  const sameTopology = previous.nodes.length === next.nodes.length &&
    previous.edges.length === next.edges.length &&
    previous.regions.length === next.regions.length &&
    previous.nodes.every(({ id, regionId }, index) => id === next.nodes[index].id && regionId === next.nodes[index].regionId) &&
    previous.edges.every(({ id, source, target }, index) =>
      id === next.edges[index].id && source === next.edges[index].source && target === next.edges[index].target) &&
    previous.regions.every(({ id, parentId }, index) => id === next.regions[index].id && parentId === next.regions[index].parentId);
  if (sameTopology) return next;

  const members = indexRegionMembers(next);
  const entryByRegionId = Object.fromEntries(Object.entries(metadata.entryByRegionId)
    .filter(([region, entry]) => members.get(region)?.has(entry)));
  return { ...next, metadata: { ...next.metadata, task2Hierarchy: { entryByRegionId, paStatus: 'pending' } } };
}
