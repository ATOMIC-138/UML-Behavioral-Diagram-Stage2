import { isDisplayMode } from './navigationProjection';
import { indexSmdHierarchy, smdNativeRegionId } from '../shared/hierarchy/adapters/smd/model';
import type { HierarchyId } from '../shared/hierarchy/contracts/types';
import { importSmd } from './smdAdapter';
import { nodeFields, regionFields, edgeFields, point as parsePoint } from './umlFields';
import type { RegionNode, StateMachineDocument, StateNode, TransitionEdge } from '../types/graph';
import { assertHierarchyMetadata, readHierarchyMetadata } from './hierarchyMetadata';

const DEFAULT_NODE_WIDTH = 120;
const DEFAULT_NODE_HEIGHT = 50;
const DEFAULT_COLLAPSED_RADIUS = 36;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function assertImportedHierarchy(doc: StateMachineDocument): void {
  const indexed = indexSmdHierarchy(doc);
  if (!indexed.ok) {
    const { error } = indexed;
    if (error.code === 'CYCLE') {
      const regionId = smdNativeRegionId(error.ids[0] as HierarchyId);
      throw new Error(`Cyclic region hierarchy detected involving region: ${regionId}`);
    }
    throw new Error(error.message);
  }
  assertHierarchyMetadata(doc, indexed.value);
}

/**
 * Imports an external state machine graph structure (from upstream groups) into
 * our normalized Underlying Graph. Marks layoutApplied: false so the editor
 * runs automatic layout on first open.
 */
export function importExternalGraph(rawJson: unknown): StateMachineDocument {
  const parsed: unknown = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;

  if (isRecord(parsed) && parsed.schemaVersion === '0.1.0-draft') return importSmd(parsed);
  if (isRecord(parsed) && parsed.layoutApplied === true && parsed.schemaVersion !== undefined)
    return loadSavedDocument(parsed);
  if (!isRecord(parsed) || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
    throw new Error('Invalid ExternalGraphInput: must contain nodes[] and edges[]');
  }

  const rawRegions = Array.isArray(parsed.regions) ? parsed.regions : [];
  const childToRegion = new Map<string, string>();
  const regionIds = new Set<string>();

  for (const r of rawRegions) {
    if (!isRecord(r) || typeof r.id !== 'string' || !r.id) {
      throw new Error('Invalid region entry: missing string id');
    }
    if (regionIds.has(r.id)) {
      throw new Error(`Duplicate region id: ${r.id}`);
    }
    regionIds.add(r.id);

    if (Array.isArray(r.children)) {
      for (const childId of r.children) {
        if (typeof childId !== 'string' || !childId) {
          throw new Error(`Region ${r.id} contains invalid child id`);
        }
        const existingOwner = childToRegion.get(childId);
        if (existingOwner !== undefined) {
          throw new Error(
            `Child id ${childId} is listed multiple times in regions (${existingOwner} and ${r.id})`,
          );
        }
        childToRegion.set(childId, r.id);
      }
    }
  }

  // Validate node IDs and node/region ID collisions BEFORE resolving region parents,
  // so a node sharing an ID with a region always reports the ID collision directly.
  const nodeIds = new Set<string>();
  for (const n of parsed.nodes) {
    if (!isRecord(n) || typeof n.id !== 'string' || !n.id) {
      throw new Error('Invalid node entry: missing string id');
    }
    if (nodeIds.has(n.id)) {
      throw new Error(`Duplicate node id: ${n.id}`);
    }
    if (regionIds.has(n.id)) {
      throw new Error(`Node id collides with region id: ${n.id}`);
    }
    nodeIds.add(n.id);
  }

  // Validate every child referenced in regions[].children exists as a node or region.
  for (const [childId, ownerRegionId] of childToRegion.entries()) {
    if (!nodeIds.has(childId) && !regionIds.has(childId)) {
      throw new Error(`Region ${ownerRegionId} lists unknown child id: ${childId}`);
    }
  }

  const regions: RegionNode[] = rawRegions.map((r) => {
    const rec = r as Record<string, unknown>;
    const id = rec.id as string;
    const explicitParent =
      typeof rec.parentId === 'string' ? rec.parentId : typeof rec.parent === 'string' ? rec.parent : null;
    const inferredParent = childToRegion.get(id) ?? null;
    if (explicitParent !== null && inferredParent !== null && explicitParent !== inferredParent) {
      throw new Error(
        `Conflicting parent for region ${id}: parent=${explicitParent} vs children of ${inferredParent}`,
      );
    }
    const parentId = explicitParent ?? inferredParent;

    if (parentId !== null && !regionIds.has(parentId)) {
      throw new Error(`Region ${id} references unknown parent region: ${parentId}`);
    }

    return {
      ...regionFields(rec),
      id,
      label: typeof rec.label === 'string' ? rec.label : rec.anonymous ? '' : id,
      parentId,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      collapsed: isDisplayMode(rec.displayMode) ? rec.displayMode === 'collapsed' : false,
      ...(isDisplayMode(rec.displayMode) ? { displayMode: rec.displayMode } : {}),
      ...(typeof rec.submachineId === 'string' ? { submachineId: rec.submachineId } : {}),
      collapsedRadius: DEFAULT_COLLAPSED_RADIUS,
    };
  });

  const nodes: StateNode[] = parsed.nodes.map((n) => {
    const rec = n as Record<string, unknown>;
    const id = rec.id as string;

    const explicitRegion = typeof rec.regionId === 'string' ? rec.regionId : null;
    const inferredRegion = childToRegion.get(id) ?? null;
    if (explicitRegion !== null && inferredRegion !== null && explicitRegion !== inferredRegion) {
      throw new Error(
        `Conflicting region for node ${id}: regionId=${explicitRegion} vs children of ${inferredRegion}`,
      );
    }
    const regionId = explicitRegion ?? inferredRegion;

    if (regionId !== null && !regionIds.has(regionId)) {
      throw new Error(`Node ${id} references unknown region: ${regionId}`);
    }

    return {
      ...nodeFields(rec),
      id,
      label: typeof rec.label === 'string' ? rec.label : rec.anonymous || rec.umlKind !== undefined ? '' : id,
      x: 0,
      y: 0,
      width: isFiniteNumber(rec.width) && rec.width > 0 ? rec.width : DEFAULT_NODE_WIDTH,
      height: isFiniteNumber(rec.height) && rec.height > 0 ? rec.height : DEFAULT_NODE_HEIGHT,
      regionId,
      isUserCreated: false,
    };
  });

  const explicitEdgeIds = new Set<string>();
  for (const e of parsed.edges) {
    if (isRecord(e) && typeof e.id === 'string' && e.id) {
      if (explicitEdgeIds.has(e.id)) {
        throw new Error(`Duplicate edge id: ${e.id}`);
      }
      explicitEdgeIds.add(e.id);
    }
  }

  const edgeIds = new Set<string>(explicitEdgeIds);
  let nextAutoEdgeIndex = 1;
  const edges: TransitionEdge[] = parsed.edges.map((e, index) => {
    if (!isRecord(e) || typeof e.source !== 'string' || typeof e.target !== 'string') {
      throw new Error(`Invalid edge at index ${index}: missing source or target`);
    }
    if (!nodeIds.has(e.source) && !regionIds.has(e.source)) {
      throw new Error(`Edge at index ${index} references unknown source node: ${e.source}`);
    }
    if (!nodeIds.has(e.target) && !regionIds.has(e.target)) {
      throw new Error(`Edge at index ${index} references unknown target node: ${e.target}`);
    }

    let id: string;
    if (typeof e.id === 'string' && e.id) {
      id = e.id;
    } else {
      do {
        id = `e_${nextAutoEdgeIndex++}`;
      } while (edgeIds.has(id));
      edgeIds.add(id);
    }

    return {
      id,
      ...edgeFields(e),
      source: e.source,
      target: e.target,
      label: typeof e.label === 'string' ? e.label : undefined,
      waypoints: [],
      isUserCreated: false,
    };
  });

  const doc: StateMachineDocument = {
    schemaVersion: '1.1',
    layoutApplied: false,
    nodes,
    edges,
    regions,
    metadata: isRecord(parsed.metadata) ? structuredClone(parsed.metadata) : undefined,
    ...(isRecord(parsed.meta) ? { meta: structuredClone(parsed.meta) as StateMachineDocument['meta'] } : {}),
  };
  assertImportedHierarchy(doc);
  return doc;
}

/**
 * Serializes the complete StateMachineDocument (including layout positions,
 * sizes, manual waypoints, region hierarchy, collapsed states, and user-created elements).
 * Includes Stage 2 unified `format` and `version` header fields while staying 100% compatible with v1.1.
 */
export function exportDocument(doc: StateMachineDocument): string {
  assertHierarchyMetadata(doc);
  return JSON.stringify(
    {
      format: 'state-machine-diagram',
      version: 2,
      ...doc,
      schemaVersion: '1.1',
      layoutApplied: true,
    },
    null,
    2,
  );
}

/**
 * Loads and validates a previously saved StateMachineDocument JSON.
 *
 * CRITICAL REQUIREMENT: Restores exact coordinates, waypoints, collapsed states,
 * and user-created elements WITHOUT invoking automatic layout.
 */
export function loadSavedDocument(rawJson: string | unknown): StateMachineDocument {
  const parsed: unknown = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;

  if (!isRecord(parsed)) {
    throw new Error('Invalid saved document: expected JSON object');
  }
  if (parsed.schemaVersion !== '1.0' && parsed.schemaVersion !== '1.1') {
    throw new Error(`Unsupported schemaVersion: ${String(parsed.schemaVersion)}`);
  }
  if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges) || !Array.isArray(parsed.regions)) {
    throw new Error('Invalid saved document: nodes, edges, and regions must be arrays');
  }

  const regionIds = new Set<string>();
  const regions: RegionNode[] = parsed.regions.map((r, idx) => {
    if (!isRecord(r) || typeof r.id !== 'string' || !r.id) {
      throw new Error(`Invalid region at index ${idx}`);
    }
    if (regionIds.has(r.id)) {
      throw new Error(`Duplicate region id: ${r.id}`);
    }
    regionIds.add(r.id);

    if (
      !isFiniteNumber(r.x) ||
      !isFiniteNumber(r.y) ||
      !isFiniteNumber(r.width) ||
      !isFiniteNumber(r.height) ||
      r.width < 0 ||
      r.height < 0 ||
      typeof r.collapsed !== 'boolean'
    ) {
      throw new Error(`Invalid geometry or collapsed flag on region ${r.id}`);
    }
    if (r.collapsedRadius !== undefined && (!isFiniteNumber(r.collapsedRadius) || r.collapsedRadius <= 0)) {
      throw new Error(`Invalid collapsedRadius on region ${r.id}`);
    }

    const parentId = typeof r.parentId === 'string' ? r.parentId : null;
    return {
      ...regionFields(r),
      id: r.id,
      label: typeof r.label === 'string' ? r.label : undefined,
      parentId,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      collapsed: isDisplayMode(r.displayMode) ? r.displayMode === 'collapsed' : r.collapsed,
      ...(isDisplayMode(r.displayMode) ? { displayMode: r.displayMode } : {}),
      ...(typeof r.submachineId === 'string' ? { submachineId: r.submachineId } : {}),
      collapsedPosition: r.collapsedPosition
        ? parsePoint(r.collapsedPosition, `region ${r.id}.collapsedPosition`)
        : undefined,
      ...(isFiniteNumber(r.collapsedRadius) ? { collapsedRadius: r.collapsedRadius } : {}),
    };
  });

  for (const r of regions) {
    if (r.parentId !== null && !regionIds.has(r.parentId)) {
      throw new Error(`Region ${r.id} references unknown parentId: ${r.parentId}`);
    }
  }

  const nodeIds = new Set<string>();
  const nodes: StateNode[] = parsed.nodes.map((n, idx) => {
    if (!isRecord(n) || typeof n.id !== 'string' || !n.id) {
      throw new Error(`Invalid node at index ${idx}`);
    }
    if (nodeIds.has(n.id)) {
      throw new Error(`Duplicate node id: ${n.id}`);
    }
    if (regionIds.has(n.id)) {
      throw new Error(`Node id collides with region id: ${n.id}`);
    }
    nodeIds.add(n.id);

    if (
      !isFiniteNumber(n.x) ||
      !isFiniteNumber(n.y) ||
      !isFiniteNumber(n.width) ||
      !isFiniteNumber(n.height) ||
      n.width <= 0 ||
      n.height <= 0
    ) {
      throw new Error(`Invalid geometry on node ${n.id}`);
    }

    const regionId = typeof n.regionId === 'string' ? n.regionId : null;
    if (regionId !== null && !regionIds.has(regionId)) {
      throw new Error(`Node ${n.id} references unknown regionId: ${regionId}`);
    }

    return {
      ...nodeFields(n),
      id: n.id,
      label: typeof n.label === 'string' ? n.label : undefined,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      regionId,
      ...(n.isUserCreated === undefined ? {} : { isUserCreated: Boolean(n.isUserCreated) }),
    };
  });

  const edgeIds = new Set<string>();
  const edges: TransitionEdge[] = parsed.edges.map((e, idx) => {
    if (
      !isRecord(e) ||
      typeof e.id !== 'string' ||
      !e.id ||
      typeof e.source !== 'string' ||
      typeof e.target !== 'string' ||
      !Array.isArray(e.waypoints)
    ) {
      throw new Error(`Invalid edge at index ${idx}`);
    }
    if (edgeIds.has(e.id)) {
      throw new Error(`Duplicate edge id: ${e.id}`);
    }
    edgeIds.add(e.id);
    if (
      (!nodeIds.has(e.source) && !regionIds.has(e.source)) ||
      (!nodeIds.has(e.target) && !regionIds.has(e.target))
    ) {
      throw new Error(`Edge ${e.id} references unknown source/target node`);
    }

    return {
      id: e.id,
      ...edgeFields(e),
      source: e.source,
      target: e.target,
      label: typeof e.label === 'string' ? e.label : undefined,
      waypoints: e.waypoints.map((wp, wIdx) => parsePoint(wp, `edge ${e.id}.waypoints[${wIdx}]`)),
      ...(e.isUserCreated === undefined ? {} : { isUserCreated: Boolean(e.isUserCreated) }),
    };
  });

  const doc: StateMachineDocument = {
    schemaVersion: parsed.schemaVersion,
    layoutApplied: true,
    nodes,
    edges,
    regions,
    metadata: isRecord(parsed.metadata) ? structuredClone(parsed.metadata) : undefined,
    ...(isRecord(parsed.meta) ? { meta: structuredClone(parsed.meta) as StateMachineDocument['meta'] } : {}),
  };
  if (isRecord(parsed.navigation)) {
    const n = parsed.navigation;
    if ((n.rootId === null || (typeof n.rootId === 'string' && regionIds.has(n.rootId))) &&
        (n.depth === null || (typeof n.depth === 'number' && Number.isSafeInteger(n.depth) && n.depth > 0))) {
      const c = n.camera;
      const validPoint = (p: unknown) => isRecord(p) && isFiniteNumber(p.x) && isFiniteNumber(p.y);
      const camera = isRecord(c) && isFiniteNumber(c.scale) && c.scale > 0 && validPoint(c.pan) && validPoint(c.center) &&
        isRecord(c.canvas) && isFiniteNumber(c.canvas.width) && c.canvas.width > 0 && isFiniteNumber(c.canvas.height) && c.canvas.height > 0 &&
        Array.isArray(c.scroll) && c.scroll.every(item => isRecord(item) && typeof item.id === 'string' && validPoint(item.offset))
        ? structuredClone(c) as unknown as NonNullable<NonNullable<StateMachineDocument['navigation']>['camera']> : undefined;
      doc.navigation = { rootId: n.rootId, depth: n.depth,
        ...(n.depthConvention === 'visible-levels' ? { depthConvention: n.depthConvention } : {}),
        ...(typeof n.showExternalConnections === 'boolean' ? { showExternalConnections: n.showExternalConnections } : {}),
        ...(camera ? { camera } : {}) };
    }
  }
  const hierarchy = readHierarchyMetadata(doc);
  if (hierarchy) {
    for (const region of doc.regions) {
      if (Object.hasOwn(hierarchy.entryByRegionId, region.id)) region.collapsedRadius ??= DEFAULT_COLLAPSED_RADIUS;
    }
  }
  assertImportedHierarchy(doc);
  return doc;
}
