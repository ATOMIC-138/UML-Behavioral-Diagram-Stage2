import { asSmdIndexError, indexSmdHierarchy, smdHierarchyId, smdMemberId, smdNativeRegionId } from '../shared/hierarchy/adapters/smd/model';
import type { MemberId } from '../shared/hierarchy/contracts/types';
import type { RegionNode, StateMachineDocument } from '../types/graph';
import type {
  CreateHierarchyRequest,
  HierarchyChange,
  HierarchyDiagnostic,
  HierarchyModelApi,
  HierarchyRegion,
  HierarchyResult,
  Membership,
  RegionId,
  RegionScope,
  RegionValidationApi,
  StateId,
} from '../types/hierarchy';
import { DEFAULT_COLLAPSED_RADIUS, ensureEnclosingRegions, REGION_EXPAND_MARGIN } from './graphModel';
import { assertHierarchyMetadata, indexRegionMembers, readHierarchyMetadata } from './hierarchyMetadata';
import { exportDocument, loadSavedDocument } from './serialization';

type RegionValidator = Pick<RegionValidationApi, 'maximalRegion' | 'validate'>;

function fail<T>(
  code: HierarchyDiagnostic['code'],
  message: string,
  ids: Pick<HierarchyDiagnostic, 'regionIds' | 'stateIds'> = {},
): HierarchyResult<T> {
  return { ok: false, error: { code, message, ...ids } };
}

function storage<T>(operation: () => T): HierarchyResult<T> {
  try {
    return { ok: true, value: operation() };
  } catch (error) {
    return fail('STORAGE_ERROR', error instanceof Error ? error.message : String(error));
  }
}

function missingRegion<T>(id: RegionId): HierarchyResult<T> {
  return fail('UNKNOWN_ID', `Unknown submachine: ${id}`, { regionIds: [id] });
}

function orderedStateIds(doc: StateMachineDocument, memberIds: readonly MemberId[]): Set<StateId> {
  const ids = new Set(memberIds);
  return new Set(doc.nodes.flatMap(({ id }) => ids.has(smdMemberId(id)) ? [id] : []));
}

function nextRegionId(doc: StateMachineDocument): RegionId {
  const occupied = new Set([...doc.nodes, ...doc.regions].map(({ id }) => id));
  let index = 1;
  while (occupied.has(`submachine_${index}`)) index++;
  return `submachine_${index}`;
}

function withEntry(
  doc: StateMachineDocument,
  regionId: RegionId,
  entryStateId: Membership['entryStateId'] | null,
): HierarchyResult<StateMachineDocument> {
  return storage(() => {
    const entries = new Map(Object.entries(readHierarchyMetadata(doc)?.entryByRegionId ?? {}));
    if (entryStateId === null) {
      entries.delete(regionId);
    } else {
      entries.set(regionId, entryStateId);
    }
    const updated = {
      ...doc,
      metadata: {
        ...doc.metadata,
        task2Hierarchy: { entryByRegionId: Object.fromEntries(entries), paStatus: 'pending' },
      },
    };
    assertHierarchyMetadata(updated);
    return updated;
  });
}

function fitRegion(previous: StateMachineDocument, doc: StateMachineDocument, region: RegionNode, members: ReadonlySet<StateId>): void {
  const children = doc.regions.filter((child) => child.parentId === region.id);
  const contents = [
    ...doc.nodes.filter((node) => members.has(node.id)),
    ...children,
  ];

  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  function include(box: Pick<RegionNode, 'x' | 'y' | 'width' | 'height'>) {
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  for (const box of contents) include(box);
  for (const child of children) {
    if (!child.collapsed) continue;
    const radius = child.collapsedRadius ?? DEFAULT_COLLAPSED_RADIUS;
    const center = child.collapsedPosition ?? {
      x: child.x + child.width / 2,
      y: child.y + child.height / 2,
    };
    include({ x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2 });
  }
  region.x = left - REGION_EXPAND_MARGIN;
  region.y = top - REGION_EXPAND_MARGIN;
  region.width = right - left + 2 * REGION_EXPAND_MARGIN;
  region.height = bottom - top + 2 * REGION_EXPAND_MARGIN;
  ensureEnclosingRegions(doc, previous, region.parentId, region, true);
}

/** Change direct ownership while keeping every existing child region intact. */
function placeRegion(
  doc: StateMachineDocument,
  region: RegionNode,
  membership: Membership,
  diagnostics?: readonly HierarchyDiagnostic[],
  requiredChildId?: RegionId,
): HierarchyResult<HierarchyChange> {
  const wanted = new Set(membership.memberStateIds);
  if (!wanted.has(membership.entryStateId) || wanted.size !== membership.memberStateIds.length) {
    return fail('INVALID_MEMBERSHIP', 'A submachine needs distinct members and an entry among them.');
  }

  const previous = indexSmdHierarchy(doc);
  if (!previous.ok) return asSmdIndexError(previous.error);
  const previousMembers = indexRegionMembers(doc, previous.value);
  const originalRegions = doc.regions.filter(({ id }) => id !== region.id);
  const regions = originalRegions.map((other) => {
    let { parentId } = other;
    if (parentId === region.parentId || parentId === region.id) {
      const members = previousMembers.get(other.id)!;
      if (members.size > 0) {
        parentId = [...members].every((id) => wanted.has(id)) ? region.id : region.parentId;
      }
    }
    return { ...other, parentId };
  });
  if (regions.some((other, index) => {
    const prior = originalRegions[index];
    return prior.role === 'orthogonal-region' && prior.parentId !== other.parentId;
  })) {
    return fail('PARENT_BOUNDARY', 'UML orthogonal lanes must stay with their owning composite.');
  }
  const priorIndex = doc.regions.findIndex(({ id }) => id === region.id);
  const childIndex = regions.findIndex(({ parentId }) => parentId === region.id);
  const insertAt = Math.min(
    priorIndex < 0 ? regions.length : priorIndex,
    childIndex < 0 ? regions.length : childIndex,
  );
  regions.splice(insertAt, 0, region);

  const nodes = doc.nodes.map((node) => {
    if (wanted.has(node.id) && node.regionId === region.parentId) {
      return { ...node, regionId: region.id };
    }
    if (!wanted.has(node.id) && node.regionId === region.id) {
      return { ...node, regionId: region.parentId };
    }
    return node;
  });
  const next = { ...doc, nodes, regions };
  const indexed = indexSmdHierarchy(next);
  if (!indexed.ok) return asSmdIndexError(indexed.error);
  const placedIds = indexed.value.memberIds(smdHierarchyId(region.id), 'recursive');
  if (!placedIds.ok) return asSmdIndexError(placedIds.error);
  const placed = orderedStateIds(next, placedIds.value);
  if (placed.size !== wanted.size || [...wanted].some((id) => !placed.has(id))) {
    return fail('INVALID_MEMBERSHIP', 'The selected states cannot be placed without splitting a region or leaving its parent.');
  }
  if (requiredChildId !== undefined &&
    !regions.some(({ id, parentId }) => id === requiredChildId && parentId === region.id)) {
    return fail('INVALID_MEMBERSHIP', 'The new enclosure must contain the selected submachine.', {
      regionIds: [requiredChildId],
    });
  }

  fitRegion(doc, next, region, placed);
  const updated = withEntry(next, region.id, membership.entryStateId);
  if (!updated.ok) return updated;
  return { ok: true, value: { doc: updated.value, regionId: region.id }, diagnostics };
}

export function createHierarchyModel(validator: RegionValidator): HierarchyModelApi {
  function get(doc: StateMachineDocument, regionId: RegionId): HierarchyResult<HierarchyRegion> {
    const indexed = indexSmdHierarchy(doc);
    if (!indexed.ok) return asSmdIndexError(indexed.error);
    const id = smdHierarchyId(regionId);
    const region = indexed.value.getHierarchy(id);
    if (!region.ok) return missingRegion(regionId);
    const parentId = region.value.parentId === null ? null : smdNativeRegionId(region.value.parentId);
    const childRegionIds = (indexed.value.index.childrenById.get(id) ?? []).map(smdNativeRegionId);
    const ids = indexed.value.memberIds(id, 'recursive');
    if (!ids.ok) return asSmdIndexError(ids.error);
    const members = orderedStateIds(doc, ids.value);
    const memberStateIds = [...members];
    const metadata = storage(() => readHierarchyMetadata(doc));
    if (!metadata.ok) return metadata;
    const entries = metadata.value?.entryByRegionId;
    let entryStateId: string;
    let diagnostics: readonly HierarchyDiagnostic[] | undefined;

    if (entries && Object.hasOwn(entries, regionId)) {
      entryStateId = entries[regionId];
      if (!members.has(entryStateId)) {
        return fail('STORAGE_ERROR', `Entry ${entryStateId} must belong to region ${regionId}`);
      }
    } else {
      const scope = { parentId, regionId };
      const { entryCandidates, result } = validator.validate(doc, scope, { entryStateId: null, memberStateIds });
      if (!result.ok) return result;
      if (entryCandidates.length !== 1 || !members.has(entryCandidates[0])) {
        return fail('INVALID_MEMBERSHIP', 'The existing submachine has no unique entry.', { regionIds: [regionId] });
      }
      entryStateId = entryCandidates[0];
      diagnostics = result.diagnostics;
    }

    const incomingTransitionIds: string[] = [];
    const outgoingTransitionIds: string[] = [];
    for (const { id, source, target } of doc.edges) {
      const sourceInside = members.has(source);
      const targetInside = members.has(target);
      if (!sourceInside && targetInside) incomingTransitionIds.push(id);
      if (sourceInside && !targetInside) outgoingTransitionIds.push(id);
    }

    return {
      ok: true,
      value: {
        id: regionId,
        parentId,
        childRegionIds,
        entryStateId,
        memberStateIds,
        incomingTransitionIds,
        outgoingTransitionIds,
      },
      diagnostics,
    };
  }

  function create(doc: StateMachineDocument, request: CreateHierarchyRequest): HierarchyResult<HierarchyChange> {
    const regionId = nextRegionId(doc);
    let scope: RegionScope;
    let selection: HierarchyResult<Membership>;
    let requiredChildId: RegionId | undefined;
    let requiredEntryStateId: StateId;
    let nestedMembers: readonly StateId[] | undefined;
    let diagnostics: readonly HierarchyDiagnostic[] = [];

    if (request.kind === 'rooted') {
      const state = doc.nodes.find(({ id }) => id === request.stateId);
      if (!state) return fail('UNKNOWN_ID', `Unknown state: ${request.stateId}`, { stateIds: [request.stateId] });
      scope = { parentId: state.regionId };
      requiredEntryStateId = state.id;
      selection = validator.maximalRegion(doc, { ...scope, entryStateId: state.id });
    } else {
      const target = get(doc, request.regionId);
      if (!target.ok) return target;
      const { id, parentId, entryStateId, memberStateIds } = target.value;
      requiredEntryStateId = entryStateId;
      diagnostics = target.diagnostics ?? [];

      if (request.kind === 'nested') {
        scope = { parentId: id };
        nestedMembers = memberStateIds;
        selection = validator.validate(doc, scope, { entryStateId, memberStateIds }).result;
      } else {
        scope = { parentId };
        requiredChildId = id;
        selection = validator.maximalRegion(doc, { ...scope, entryStateId, includeRegionId: id });
      }
    }

    if (!selection.ok) return selection;
    if (selection.value.entryStateId !== requiredEntryStateId) {
      return fail('INVALID_MEMBERSHIP', 'Creation must preserve the selected entry state.', {
        stateIds: [requiredEntryStateId, selection.value.entryStateId],
      });
    }
    if (nestedMembers) {
      const selected = new Set(selection.value.memberStateIds);
      if (selected.size !== nestedMembers.length || nestedMembers.some((id) => !selected.has(id))) {
        return fail('INVALID_MEMBERSHIP', 'A nested submachine must start with the same members as its parent.');
      }
    }
    const region: RegionNode = {
      id: regionId, parentId: scope.parentId, collapsed: false, x: 0, y: 0, width: 0, height: 0,
    };
    const notices = [...diagnostics, ...(selection.diagnostics ?? [])];
    return placeRegion(doc, region, selection.value, notices.length ? notices : undefined, requiredChildId);
  }

  return {
    get,
    create,
    update(doc, regionId, membership) {
      const region = doc.regions.find(({ id }) => id === regionId);
      if (!region) return missingRegion(regionId);
      const scope = { parentId: region.parentId, regionId };
      const { result } = validator.validate(doc, scope, membership);
      if (!result.ok) return result;
      return placeRegion(doc, { ...region }, result.value, result.diagnostics);
    },
    remove(doc, regionId) {
      const region = doc.regions.find(({ id }) => id === regionId);
      if (!region) return missingRegion(regionId);
      const nodes = doc.nodes.map((node) =>
        node.regionId === regionId ? { ...node, regionId: region.parentId } : node,
      );
      const regions = doc.regions.filter(({ id }) => id !== regionId).map((child) =>
        child.parentId === regionId ? { ...child, parentId: region.parentId } : child,
      );
      return withEntry({ ...doc, nodes, regions }, regionId, null);
    },
    save: (doc) => storage(() => exportDocument(doc)),
    load: (raw) => storage(() => loadSavedDocument(raw)),
  };
}
