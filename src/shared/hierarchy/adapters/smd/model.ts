// Owner: F1.
import type { StateMachineDocument } from '../../../../types/graph';
import type { HierarchyResult } from '../../../../types/hierarchy';
import type { HierarchyId, HierarchySnapshot, MemberId } from '../../contracts/types';
import { buildHierarchyQueries } from '../../core/index';
import type { NormalizationInput } from '../../core/normalization';
import { hierarchyFailure } from '../../core/queries';
import type { ErrorDiagnostic, Result } from '../../validation/diagnostics';

export interface SmdModelAdapter {
  read(document: Readonly<StateMachineDocument>, revision: string, documentKey?: string): Result<NormalizationInput>;
}

export const smdHierarchyId = (id: string): HierarchyId => `smd:hierarchy:${id}`;
export const smdMemberId = (id: string): MemberId => `smd:member:${id}`;
export const smdNativeRegionId = (id: HierarchyId): string => id.slice('smd:hierarchy:'.length);

export function asSmdIndexError(error: ErrorDiagnostic): Extract<HierarchyResult<never>, { ok: false }> {
  const regionIds = error.ids.flatMap((id) =>
    id.startsWith('smd:hierarchy:') ? [smdNativeRegionId(id as HierarchyId)] : []);
  const stateIds = error.ids.flatMap((id) =>
    id.startsWith('smd:member:') ? [id.slice('smd:member:'.length)] : []);
  const unknown = error.code.startsWith('UNKNOWN_');
  return { ok: false, error: {
    code: unknown ? 'UNKNOWN_ID' : 'COMPLEX_REGION',
    message: error.message,
    ...(regionIds.length && { regionIds: unknown ? regionIds.slice(-1) : regionIds }),
    ...(stateIds.length && { stateIds }),
  } };
}

function project(
  document: Readonly<StateMachineDocument>, revision: string, documentKey: string,
): Result<HierarchySnapshot> {
  const membership = new Map(document.regions.map(({ id }) => [id, [] as MemberId[]]));
  const nativeIds = new Set<string>();
  for (const { id } of document.regions) {
    if (nativeIds.has(id)) return hierarchyFailure('DUPLICATE_ID', 'Duplicate native region ID.', [smdHierarchyId(id)], [id]);
    nativeIds.add(id);
  }
  for (const { id, regionId } of document.nodes) {
    if (nativeIds.has(id)) {
      return hierarchyFailure('DUPLICATE_ID', 'State and region IDs must be distinct.', [smdMemberId(id)], [id]);
    }
    nativeIds.add(id);
    if (regionId === null) continue;
    const ids = membership.get(regionId);
    if (!ids) {
      return hierarchyFailure('UNKNOWN_PARENT', 'A state belongs to an unknown region.',
        [smdMemberId(id), smdHierarchyId(regionId)], [id, regionId]);
    }
    ids.push(smdMemberId(id));
  }

  return {
    ok: true,
    value: {
      diagram: 'smd', documentKey, revision,
      nodes: document.regions.map((region) => ({
        id: smdHierarchyId(region.id),
        nativeId: region.id,
        kind: region.role ?? 'composite',
        parentId: region.parentId === null ? null : smdHierarchyId(region.parentId),
        directMemberIds: membership.get(region.id)!,
        metadata: { region },
      })),
      members: document.nodes.map((node) => ({
        id: smdMemberId(node.id), nativeId: node.id, kind: node.umlKind ?? 'state', metadata: { state: node },
      })),
      capabilities: {
        create: ['rooted', 'enclosing', 'nested'], editMembership: true, ungroup: true,
        reparent: false, deleteNativeMember: false, nativeCollapse: true, nativeNavigation: false,
      },
      metadata: {
        nativeMetadata: document.metadata,
        task2Hierarchy: document.metadata?.task2Hierarchy,
        transitions: document.edges,
      },
    },
  };
}

export const smdModelAdapter: SmdModelAdapter = {
  read(document, revision, documentKey = 'smd-document') {
    const result = project(document, revision, documentKey);
    if (!result.ok) return result;
    const snapshot = result.value;
    return {
      ok: true,
      value: {
        legacyParentInference: 'disabled',
        source: {
          ...snapshot,
          nodes: snapshot.nodes.map(({ directMemberIds, ...node }) => ({
            ...node, membership: { kind: 'direct', ids: directMemberIds },
          })),
        },
      },
    };
  },
};

/** Native SMD documents already have explicit parents and direct state ownership. */
export function indexSmdHierarchy(document: Readonly<StateMachineDocument>) {
  const result = project(document, 'current', 'smd-document');
  return result.ok ? buildHierarchyQueries(result.value) : result;
}
