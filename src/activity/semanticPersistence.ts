import { bindLibrary } from './libraryBindings';
import { validFlow } from './semanticFlowRates';
import { validateSelectionOwners } from './semanticSelection';
import { freshPartitions, type PartitionProjection } from './semanticPartitions';
import { freshData, type DataProjection } from './semanticData';
import { freshBranches, type BranchProjection } from './semanticBranches';
import { normalizeTransformationSnapshot } from './semanticTransformation';
import { isProbability, readActivitySemantics, writeActivitySemantics } from './semanticDocument';
import { applyHandlerAnnotations, contextIdentity, drawSemanticActivity, generateActivityProjection, verifyActivityPreview,
  type HandlerProjection, type ActivityEditorInput, type ActivityLayoutMode, type ActivityProjection, type ActivityProjectionEngine } from './semanticIntegration';

type Semantic = Extract<ActivityProjection, { path: 'semantic' }>;
type Fields = Record<string, unknown>;
const record = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value);

function readNotes(value: unknown, document: Semantic['document']) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw Error('Invalid Activity notes.');
  const targets = new Set([...document.nodes, ...(document.interruptibleRegions ?? [])].map(n => n.id));
  const ids = new Set([...targets, ...document.edges.map(e => e.id)]);
  return value.map(note => {
    if (!record(note) || typeof note.id !== 'string' || !note.id.trim() || ids.has(note.id) ||
        typeof note.text !== 'string' || (note.attachTo !== undefined &&
        (typeof note.attachTo !== 'string' || !targets.has(note.attachTo)))) {
      throw Error('Invalid Activity note or attachment.');
    }
    ids.add(note.id);
    return { id: note.id, text: note.text, ...(typeof note.attachTo === 'string' && { attachTo: note.attachTo }) };
  });
}

function verifyNotes(input: ActivityEditorInput, projection: Semantic) {
  if (contextIdentity(readNotes(input.notes, projection.document)) !== contextIdentity(projection.notes ?? []))
    throw Error('Activity note text or attachment differs from the semantic snapshot.');
}

function checkBindings(projection: Semantic) {
  const { document, source, bindings } = projection;
  const uses = new Map(document.nodes.flatMap(node => node.kind === 'action'
    ? [[node.occurrence.usageId, node] as const] : []));
  const ids = new Set<string>();
  const offsets = new Set<number>();
  for (const binding of bindings) {
    if (!binding || typeof binding.symbol !== 'string' || !binding.symbol ||
        !Number.isInteger(binding.sourceOffset) || binding.sourceOffset < 0 ||
        !source.startsWith(binding.symbol, binding.sourceOffset) ||
        offsets.has(binding.sourceOffset) || ids.has(binding.usageId)) {
      throw Error('Invalid or duplicate Activity source binding.');
    }
    const node = uses.get(binding.usageId);
    // Historical source bindings can point to retired occurrences.
    if (node ? node.occurrence.interactionId !== binding.interactionId ||
        (binding.nodeId !== undefined && binding.nodeId !== node.id)
      : !document.retiredIds?.usages.includes(binding.usageId) ||
        !document.interactions.some(d => d.id === binding.interactionId)) {
      throw Error('Unknown Activity usage or definition in source bindings.');
    }
    ids.add(binding.usageId);
    offsets.add(binding.sourceOffset);
  }
  if (!projection.structuralEdits && [...uses.keys()].some(id => !ids.has(id))) {
    throw Error('Missing Activity source binding.');
  }
}

/** The surrounding v2 layout owns coordinates. Never persist editor history or callbacks. */
export function saveActivity(snapshot: ActivityEditorInput, projection: ActivityProjection | null) {
  if (projection?.path === 'partitions') {
    verifyActivityPreview(snapshot, projection);
    return { ...snapshot, activityPartitions:{version:1,graph:structuredClone(projection.graph)} };
  }
  if (projection?.path === 'data') {
    verifyActivityPreview(snapshot, projection);
    return { ...snapshot, activityData: { version: 1, graph: structuredClone(projection.graph) } };
  }
  if (projection?.path === 'branches') {
    verifyActivityPreview(snapshot, projection);
    return { ...snapshot, activityBranches: { version: 1, graph: structuredClone(projection.graph),
      ...(projection.strictSequences !== undefined && {strictSequences: structuredClone(projection.strictSequences)}) } };
  }
  if (projection?.path === 'handlers') {
    verifyActivityPreview(snapshot, projection);
    return { ...snapshot, activityHandlers: { version: 1, graph: structuredClone(projection.graph),
      collapsed: [...projection.collapsed] } };
  }
  if (projection?.path !== 'semantic') return snapshot;
  if (!projection.stale) verifyActivityPreview(snapshot, projection);
  if (!projection.stale) verifyNotes(snapshot, projection);
  checkBindings(projection);
  const { source, bindings, structuralEdits, stale } = projection;
  return { ...snapshot, activitySemantic: {
    version: 1, document: JSON.parse(writeActivitySemantics(projection.document)),
    ...(projection.regionPadding && {regionPadding:projection.regionPadding}),
    ...(projection.notes?.length && { notes: structuredClone(projection.notes) }),
    source, bindings: structuredClone(bindings), structuralEdits: !!structuralEdits, stale: !!stale,
  } };
}

/** Decode without a layout, canvas or parser. Context lives in the existing project process record. */
export function readActivityPayload(data: unknown, source: unknown): Semantic {
  if (!record(data) || data.version !== 1 || !record(data.document) ||
      !record(source) || typeof data.source !== 'string' || !data.source.trim() ||
      source.processAlgebra !== data.source || !record(source.context) ||
      !Array.isArray(data.bindings) || typeof data.stale !== 'boolean' || typeof data.structuralEdits !== 'boolean' ||
      Object.keys(data).some(key => !['version', 'document', 'source', 'bindings', 'stale', 'structuralEdits', 'notes', 'regionPadding'].includes(key))) {
    throw Error('Invalid or unsupported Activity semantic snapshot version, source or fields.');
  }
  const projection: Semantic = {
    path: 'semantic', source: data.source, contextKey: contextIdentity(source.context),
    document: readActivitySemantics(JSON.stringify(data.document)), bindings: structuredClone(data.bindings),
    stale: data.stale, structuralEdits: data.structuralEdits,
  };
  if (data.regionPadding !== undefined) {
    if (!record(data.regionPadding) || Object.entries(data.regionPadding).some(([key,p])=>
      !projection.document.interruptibleRegions?.some(r=>r.id===key) ||
      typeof p!=='number' || !Number.isFinite(p) || p<0 || p>300)) throw Error('Invalid region padding');
    projection.regionPadding=structuredClone(data.regionPadding) as Record<string,number>;
  }
  if (data.notes !== undefined) projection.notes = readNotes(data.notes, projection.document);
  checkBindings(projection);
  return projection;
}

export function restoreActivity(snapshot: ActivityEditorInput, engine?: ActivityProjectionEngine): Semantic | HandlerProjection | BranchProjection | DataProjection | PartitionProjection | null {
  snapshot = normalizeTransformationSnapshot(snapshot);
  if (Array.isArray(snapshot.nodes) && Array.isArray(snapshot.edges)) validateSelectionOwners(snapshot);
  if (Array.isArray(snapshot.nodes)) for (const node of snapshot.nodes) {
    if (Array.isArray(node?.pins) && node.pins.some(pin => !record(pin) || !validFlow(pin))) {
      throw Error('Invalid pin properties');
    }
  }
  if (Array.isArray(snapshot.edges)) for (const edge of snapshot.edges) {
    if (edge && (!validFlow(edge) || (edge.rateKind !== undefined && edge.kind !== 'object'))) {
      throw Error('Invalid flow rate');
    }
  }
  // Check layout-only imports too, before choosing a projection or returning legacy data.
  if (Array.isArray(snapshot.edges) && snapshot.edges.some(e =>
    e?.probability !== undefined && !isProbability(e.probability))) throw Error('Invalid edge probability.');
  if (Object.hasOwn(snapshot,'activityPartitions')) {
    const data = snapshot.activityPartitions, source = snapshot.meta?.source;
    if (snapshot.format !== 'activity-diagram-layout' || snapshot.version !== 2 ||
        !record(data) || data.version !== 1 || !record(data.graph) ||
        !record(source) || typeof source.processAlgebra !== 'string' || !record(source.context) ||
        ['activityData','activityBranches','activityHandlers','activitySemantic'].some(k => Object.hasOwn(snapshot,k)))
      throw Error('Invalid Activity partition document');
    const projection: PartitionProjection = {path:'partitions',source:source.processAlgebra,
      contextKey:contextIdentity(source.context),graph:structuredClone(data.graph) as PartitionProjection['graph']};
    verifyActivityPreview(snapshot,projection);
    return projection;
  }
  if (Object.hasOwn(snapshot, 'activityData')) {
    const data = snapshot.activityData, source = snapshot.meta?.source;
    if (!record(data) || data.version !== 1 || !record(source) || typeof source.processAlgebra !== 'string' ||
        !record(source.context) || snapshot.activityBranches || snapshot.activityHandlers || snapshot.activitySemantic)
      throw Error('Invalid Activity data document');
    const projection: DataProjection = { path: 'data', source: source.processAlgebra,
      contextKey: contextIdentity(source.context), graph: structuredClone(data.graph) as DataProjection['graph'] };
    verifyActivityPreview(snapshot, projection);
    return projection;
  }
  if (Object.hasOwn(snapshot, 'activityBranches')) {
    const data = snapshot.activityBranches;
    const origin = snapshot.meta?.source;
    if (!engine || snapshot.format !== 'activity-diagram-layout' || snapshot.version !== 2 ||
        Object.hasOwn(snapshot, 'activitySemantic') || Object.hasOwn(snapshot, 'activityHandlers') ||
        !record(data) || data.version !== 1 || !record(data.graph) ||
        !record(origin) || typeof origin.processAlgebra !== 'string' || !record(origin.context)) {
      throw Error('Invalid branch document.');
    }
    const projection: BranchProjection = {
      path: 'branches', source: origin.processAlgebra, contextKey: contextIdentity(origin.context),
      graph: data.graph as BranchProjection['graph'], strictSequences: data.strictSequences,
    };
    verifyActivityPreview(snapshot, projection);
    freshActivity(projection, 'smart', engine);
    return projection;
  }
  if (Object.hasOwn(snapshot, 'activityHandlers')) {
    const data = snapshot.activityHandlers;
    const origin = snapshot.meta?.source;
    if (!engine || snapshot.format !== 'activity-diagram-layout' || snapshot.version !== 2 ||
        Object.hasOwn(snapshot, 'activitySemantic') || !record(data) || data.version !== 1 ||
        !record(origin) || typeof origin.processAlgebra !== 'string' || !record(origin.context) ||
        !record(origin.context.options) || !record(origin.context.options.regionConditions)) {
      throw Error('Invalid handler layout or source.');
    }
    // Rebuild from the source, even when the stored drawing and records agree with each other.
    const { projection } = generateActivityProjection({
      name: 'Handlers', source: origin.processAlgebra, context: origin.context,
    }, 'smart', engine);
    if (projection.path === 'handlers') applyHandlerAnnotations(projection.graph.edges, snapshot.edges);
    if (projection.path !== 'handlers' || !Array.isArray(data.collapsed) ||
        contextIdentity(data.graph) !== contextIdentity(projection.graph)) {
      throw Error('Invalid handler bindings.');
    }
    projection.collapsed = [...data.collapsed];
    verifyActivityPreview(snapshot, projection);
    return projection;
  }
  if (!Object.hasOwn(snapshot, 'activitySemantic')) return null;
  if (snapshot.format !== 'activity-diagram-layout' || snapshot.version !== 2 ||
      !Array.isArray(snapshot.nodes) || !Array.isArray(snapshot.edges)) {
    throw Error('Expected an Activity layout v2 with nodes and edges.');
  }
  const projection = readActivityPayload(snapshot.activitySemantic, snapshot.meta?.source);
  if (!projection.stale) {
    // verifyActivityPreview checks each interruptible region and its exit against the semantic document.
    verifyNotes(snapshot, projection);
    if ((snapshot.regions !== undefined && !Array.isArray(snapshot.regions)) ||
        (Array.isArray(snapshot.lanes) && snapshot.lanes.some(lane => !lane.implicit))) {
      throw Error('Unsupported annotations, regions or partitions on a synchronized Activity.');
    }
    verifyActivityPreview(snapshot, projection);
  }
  return projection;
}

export function freshActivity(projection: ActivityProjection | null, layout: ActivityLayoutMode, engine: ActivityProjectionEngine) {
  if (projection?.path === 'partitions') return freshPartitions(projection,layout);
  if (projection?.path === 'data') return freshData(projection, layout);
  if (projection?.path === 'branches') {
    const input = freshBranches(projection, layout, engine);
    verifyActivityPreview(input, projection);
    return input;
  }
  if (projection?.path === 'handlers') {
    const input = engine.fromProcessAlgebra(projection.source, JSON.parse(projection.contextKey), layout);
    bindLibrary(input, JSON.parse(projection.contextKey), projection.source);
    applyHandlerAnnotations(input.edges, projection.graph.edges);
    verifyActivityPreview(input, projection);
    return input;
  }
  if (projection?.path !== 'semantic' || projection.stale) throw Error('請先開啟已同步的語意活動圖。');
  const input = drawSemanticActivity(projection.document, projection.source, JSON.parse(projection.contextKey), layout, engine);
  for (const region of (input.regions ?? []) as {id:string;padding?:number}[]) {
    const padding=projection.regionPadding?.[region.id];
    if (typeof padding==='number') region.padding=padding;
  }
  if (projection.notes) input.notes = readNotes(projection.notes, projection.document);
  verifyActivityPreview(input, projection);
  return input;
}
