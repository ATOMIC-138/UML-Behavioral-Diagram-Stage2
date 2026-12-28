import { restoreActivityConstraints } from '../shared/libraries/activityConstraints';
import { verifyHandlerIdentity } from './handlerIdentity';
import { activityCheck, weakGraph, verifyWeak, type WeakSequence } from './weakSequence';
import { resolveActivityReferences } from './sharedSync';
import { bindLibrary, checkLibraryGraph } from './libraryBindings';
import { sharedAction, actionValues } from './semanticActionParameters';
import { flowProperties } from './semanticFlowRates';
import { declaredBindings } from './activityDeclaration';
import { normalizeTransformationEdge, readTransformation } from './semanticTransformation';
import type { SelectionBehavior } from './semanticSelection';
import { editPartitions, freshPartitions, verifyPartitions, type PartitionProjection } from './semanticPartitions';
import { expandBody, bindData, dataGraph, freshData, type DataProjection } from './semanticData';
import { branchGraph, supportsBranches, freshBranches, type BranchProjection } from './semanticBranches';
import { isDataAction } from './semanticActions';
import { readDefinition } from '../shared/interaction/adapters';
import { formatProcessDiagnostic, type ProcessCheck } from '../conversion/processCompatibility';
import { checkProcessDocument, diagramCheckOptions, splitProcessEquations } from '../conversion/processDocument';
import type { ProcessNode } from '../conversion/processLanguage';
import { contextIdentity, isProbability, ActivitySemanticError, validateActivitySemantics, type ActivityPin, type ActivitySemanticDocument } from './semanticDocument';
import { applyActivityTransaction, type ActivityEdit } from './semanticEditing';
import { materializeActivitySemantics, reconcileActivitySemantics, type ProvisionalActivityUsage } from './semanticImport';
import { projectActivitySemantics, type ActivityPadInput } from './semanticProjection';

export type ActivityLayoutMode = 'smart' | 'structured';

type RecordData = Record<string, unknown>;
interface ActivityImportDiagnostic {
  code: string;
  path: string;
  message: string;
}

export interface ActivityEditorInput extends RecordData {
  nodes: (RecordData & { id: string; usageId?: string; ref?: string })[];
  edges: (RecordData & { id: string; conditionId?: string })[];
  meta?: RecordData;
  importDiagnostics?: ActivityImportDiagnostic[];
}

export interface ActivityProjectionEngine {
  PrettyAD: {
    buildActivityDiagram: Parameters<typeof materializeActivitySemantics>[2];
    loopBoundLabel(bounds: unknown): string;
    layoutDiagram(model: ActivityPadInput): ActivityPadInput;
    parseInteractionPin(spec: unknown, direction: 'in' | 'out', owner: string): { name: string; type?: string };
  };
  fromPadModel(model: ActivityPadInput, meta?: RecordData): ActivityEditorInput;
  fromProcessAlgebra(source: string, context: RecordData, layout: ActivityLayoutMode,
    members?: ReadonlyMap<string, string>, decisionInputs?: ReadonlyMap<string, string>): ActivityEditorInput;
}

// The handler builder owns control flow, scopes, catch pins and event IDs.
// Bind only object flows to this graph. Never interpret an extra region or
// interrupt assignment as ordinary data, or discard an unknown overlay field.
function bindHandlerData(input: ActivityEditorInput, options: RecordData) {
  const overlay = Object.hasOwn(options, 'activityDeclaration')
    ? declaredBindings(options.activityDeclaration, options.dataBindings) : options.dataBindings;
  if (!isRecord(overlay) || !Array.isArray(overlay.nodes) || !Array.isArray(overlay.edges))
    throw Error('Handler dataBindings require nodes and edges arrays.');
  function fields(value: unknown, keys: string[], path: string): asserts value is RecordData {
    if (!isRecord(value)) throw Error('Expected an object at ' + path);
    const key = Object.keys(value).find(k => !keys.includes(k));
    if (key) throw Error('Unsupported handler data field: ' + path + '.' + key);
  }
  fields(overlay, ['activity','nodes','edges'], 'dataBindings');
  for (const [i,node] of overlay.nodes.entries()) {
    fields(node, ['id','type','label','objectType','parameterId','state','keyword'], 'dataBindings.nodes['+i+']');
    if (!['object','dataStore','centralBuffer'].includes(String(node.type)))
      throw Error('Handler dataBindings require object nodes: ' + node.id);
    if (node.parameterId !== undefined && (node.label !== undefined || node.objectType !== undefined))
      throw Error('Parameter labels and types must come from the activity declaration: ' + node.id);
  }
  for (const [i,edge] of overlay.edges.entries()) {
    fields(edge, ['id','from','to','kind','sourcePin','targetPin','name','constraint','weight','probability'], 'dataBindings.edges['+i+']');
    if (edge.kind !== undefined && edge.kind !== 'object') throw Error('Expected an object flow: ' + edge.id);
  }
  const lanes = input.lanes;
  if (!Array.isArray(lanes) || lanes.length !== 1 || !lanes[0].implicit)
    throw Error('Mixed handler data requires one implicit lane. Explicit partitions need an owner for each object.');
  const first = input.nodes.length;
  bindData(input, overlay);
  for (const node of input.nodes.slice(first)) {
    node.lane = lanes[0].id;
    node.label ??= '';
  }
  // Check collisions against native region, handler, and pin IDs too.
  const ids = new Set<string>();
  for (const row of [...input.nodes, ...input.edges, ...((input.regions ?? []) as RecordData[])]) {
    for (const item of [row, ...(Array.isArray(row.pins) ? row.pins : [])]) {
      if (typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id))
        throw Error('Duplicate or missing handler/data ID: ' + item.id);
      ids.add(item.id);
    }
  }
  // Reuse direction, parameter, typed pin and endpoint validation without
  // passing native handler exit edges through the structured-data validator.
  const edges = input.edges.filter(e => e.kind === 'object');
  const endpoints = new Set(edges.flatMap(e => [e.from,e.to]));
  const nodes = input.nodes.filter(n => endpoints.has(n.id) || n.parameterId !== undefined ||
    ['object','dataStore','centralBuffer'].includes(String(n.type)));
  dataGraph({nodes,edges,meta:input.meta});
}

// Handler records are derived from the PA and explicit condition/type overrides.
// Keep layout, routing and collapse state out of the behavioral comparison.
export function handlerGraph(input: ActivityEditorInput) {
  const regions = input.regions ?? [];
  if (input.edges.some(e => e.probability !== undefined && !isProbability(e.probability)))
    throw Error('Invalid handler edge probability.');
  if (input.edges.some(e => e.weight !== undefined && (typeof e.weight !== 'string' || !e.weight.trim())))
    throw Error('Invalid handler edge weight.');
  const notes = Array.isArray(input.notes) ? input.notes.map(({id,text,attachTo})=>({id,text,attachTo})) : [];
  if (notes.some(n=>!n.id || typeof n.text!=='string' ||
      (n.attachTo && !input.nodes.some(v=>v.id===n.attachTo))) ||
      new Set(notes.map(n=>n.id)).size!==notes.length) throw Error('Invalid handler note attachment.');
  if (!Array.isArray(regions)) throw Error('Missing handler regions.');
  // Preserve the saved graph shape for existing, handler-only projects.
  const origin = input.meta?.source;
  const opts = isRecord(origin) && isRecord(origin.context) && origin.context.options;
  const mixed = isRecord(opts) && (Object.hasOwn(opts,'activityDeclaration') || Object.hasOwn(opts,'dataBindings'));
  const pins = (value: unknown) => Array.isArray(value)
    ? value.map(({ id, role, dir, type, name, ...rest }) => ({ id, role, dir, type, name, ...flowProperties(rest) })) : [];
  return {
    ...(notes.length && {notes}),
    ...(input.meta?.activity !== undefined && {activity: input.meta.activity}),
    nodes: input.nodes.map(({ id, type, interaction, label, libraryBinding, usageId, pins: ports,
      parameterId, objectType, state, keyword }) =>
      ({ id, type, interaction, label, libraryBinding, usageId, pins: pins(ports), ...(mixed && {parameterId, objectType, state, keyword}) })),
    regions: regions.map(({ id, kind, label, members, pins: ports }) =>
      ({ id, kind, label, members, pins: pins(ports) })),
    edges: input.edges.map(({ id, from, to, kind, handler, name, targetPin, sourcePin, label, constraint, weight, probability, interruptRegionId, loopBounds }) =>
      ({ id, from, to, kind, handler, name, targetPin, sourcePin, label, constraint, weight, probability, interruptRegionId, loopBounds })),
  };
}

// Bind the event to an existing crossing. The original edge ID is also
// the stable key for handler-event overrides when the assignment moves.
function assignInterruptExits(input: ActivityEditorInput, assignments: unknown) {
  if (!isRecord(assignments)) return;
  const regions = input.regions as {id:string;members:string[]}[];
  const edges = new Map(input.edges.map(e=>[e.id,e]));
  for (const [sourceId, targetId] of Object.entries(assignments)) {
    const source = edges.get(sourceId);
    const target = typeof targetId === 'string' && edges.get(targetId);
    const region = regions.find(r=>r.id===source?.interruptRegionId);
    if (!source || !target || !region || !isRecord(source.handler) ||
        source.handler.kind !== 'interrupt' || source.handler.sourceEdgeId ||
        target.kind !== 'control' || target.handler ||
        !region.members.includes(String(target.from)) || region.members.includes(String(target.to))) {
      throw Error('Invalid interrupt exit for ' + sourceId);
    }
    target.handler = { ...source.handler, sourceEdgeId:sourceId };
    target.interruptRegionId = region.id;
    target.kind = 'interrupt';
    source.kind = 'control';
    if (source.name === source.handler.event) delete source.name;
    delete source.handler;
    delete source.interruptRegionId;
  }
}

export type HandlerProjection = {
  path: 'handlers';
  source: string;
  contextKey: string;
  graph: ReturnType<typeof handlerGraph>;
  collapsed: string[];
};

export type ActivityProjection =
  | PartitionProjection
  | DataProjection
  | BranchProjection
  | HandlerProjection
  | { path: 'legacy'; reason: string }
  | {
    path: 'semantic';
    regionPadding?:Record<string,number>;
    notes?: { id: string; text: string; attachTo?: string }[];
    document: ActivitySemanticDocument;
    bindings: readonly ProvisionalActivityUsage[];
    source: string;
    contextKey: string;
    stale?: boolean;
    structuralEdits?: boolean;
  };

interface GenerationOptions {
  checked?: ProcessCheck;
  previous?: ActivityProjection | null;
  /** Keep the existing Shared converter for named, non-semantic AD previews. */
  sharedNamedPreview?: () => ActivityEditorInput;
}

function isRecord(value: unknown): value is RecordData {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export { contextIdentity } from './semanticDocument';

const checkFields = new Set(['library', 'processId', 'externalProcesses', 'definitions', 'sourceMap', 'inlineInteractions', 'structureLibrary']);
const nativeFields = new Set(['interactions', 'objectFlows', 'notes', 'options']);
const basicDefinitionFields = new Set(['label', 'kind', 'inputs', 'outputs', 'guard', 'from', 'to', 'sender', 'receiver',
  'arguments', 'returnValue', 'operation', 'signature', 'behavior', 'reference', 'expression']);
const nativeDefinitionFields = new Set([...basicDefinitionFields, 'lane', 'note', 'state', 'type', 'keyword', 'structuralFeature', 'linkAction', 'target', 'valuePin', 'operationRefId', 'receiverTypeId', 'receiverRoleId']);
const directFlowFields = new Set(['from', 'to', 'fromPin', 'toPin', 'object', 'rateKind', 'rate', 'units',
  'transformationBehavior', 'transformation', 'selectionBehavior', 'weight', 'probability']);

interface DirectPinFlow extends RecordData {
  from: string;
  to: string;
  fromPin: string;
  toPin: string;
  selectionBehavior?: SelectionBehavior;
  weight?: string;
  probability?: number;
}

function isNamedPinFlow(flow: unknown): flow is RecordData & DirectPinFlow {
  return isRecord(flow) && flow.object == null && Object.keys(flow).every(key => directFlowFields.has(key)) &&
    typeof flow.from === 'string' && typeof flow.to === 'string' &&
    !/^n\d+$/.test(flow.from) && !/^n\d+$/.test(flow.to) &&
    typeof flow.fromPin === 'string' && !!flow.fromPin && typeof flow.toPin === 'string' && !!flow.toPin;
}

function activityError(code: string, path: string, message: string): never {
  throw new ActivitySemanticError(code, path, message);
}

function inspectContext(value: unknown, source: string) {
  const context = isRecord(value) ? resolveActivityReferences(source, value) : value ?? {};
  if (!isRecord(context)) activityError('INVALID_CONTEXT', '$.context', 'Interaction definitions must be a JSON object.');
  // A shared process can carry SD lifelines alongside its Activity interactions.
  const isContextField = (key: string) => key === 'weakSequence' || nativeFields.has(key) || checkFields.has(key) ||
    (key === 'libraryReferencesOnly' && context.libraryReferencesOnly === true &&
      context.library !== undefined && context.processId === undefined) ||
    (key === 'participants' && Array.isArray(context.participants));
  const entries = context.interactions ?? Object.fromEntries(Object.entries(context)
    .filter(([key]) => !isContextField(key)));
  if (!isRecord(entries)) activityError('INVALID_CONTEXT', '$.context.interactions', 'interactions must be a JSON object.');
  if (context.interactions != null) {
    const unknown = Object.keys(context).find(key => !isContextField(key));
    if (unknown) activityError('UNSUPPORTED_CONTEXT', '$.context', `Activity generation cannot represent context field "${unknown}".`);
  }
  let legacyReason = context.library === undefined ? undefined : 'Shared library';
  let directFlows: DirectPinFlow[] = [];
  for (const key of ['objectFlows', 'notes'] as const) {
    const data = context[key];
    if (data == null) continue;
    if (!Array.isArray(data)) activityError('INVALID_CONTEXT', `$.context.${key}`, `${key} must be a list.`);
    if (key === 'objectFlows' && data.every(isNamedPinFlow)) directFlows = data;
    else if (data.length) legacyReason ??= `Context contains ${key}.`;
  }
  const opts = context.options;
  if (isRecord(opts) && isRecord(opts.regionConditions)) {
    const allowed = ['handlerIdentity','handlerPinNames','regionConditions','handlerEvents','catchTargets','interruptExits','exceptionTypes',
      'activityDeclaration','dataBindings'];
    const unknown = Object.keys(opts).find(key => !allowed.includes(key));
    if (unknown) activityError('UNSUPPORTED_CONTEXT', '$.context.options.' + unknown,
      'Unsupported field in Activity handler scope: ' + unknown);
  }
  if (isRecord(opts) && opts.partitionBindings && Object.keys(opts).every(k=>k==='partitionBindings' || k==='dataBindings')) {
    legacyReason = 'Activity partition bindings';
  } else if (isRecord(opts) && Object.hasOwn(opts,'activityDeclaration') &&
      Object.keys(opts).every(k => k === 'activityDeclaration' || k === 'dataBindings')) {
    legacyReason = 'Declared Activity parameters';
  } else if (isRecord(opts) && opts.dataBindings && Object.keys(opts).length === 1) {
    legacyReason = 'Local Activity data bindings';
  } else if (isRecord(opts) && isRecord(opts.regionConditions)) {
    for (const key of ['handlerPinNames','handlerEvents','interruptExits','catchTargets','exceptionTypes']) {
      if (opts[key] !== undefined && !isRecord(opts[key]))
        activityError('INVALID_CONTEXT', '$.context.options.' + key, 'Expected a handler mapping for ' + key);
    }
    legacyReason = 'Native region handlers';
  } else if (opts != null && (!isRecord(opts) || Object.keys(opts).length)) {
    activityError('UNSUPPORTED_CONTEXT', '$.context.options', 'Activity generation cannot apply the supplied layout/behavior options.');
  }
  for (const [id, definition] of Object.entries(entries)) {
    if (definition == null || typeof definition === 'string') continue;
    const path = `$.context.interactions.${id}`;
    if (!isRecord(definition)) activityError('INVALID_INTERACTION', path, `Interaction "${id}" must be a label or a definition object.`);
    const sharedDefinition = readDefinition(id, definition);
    for (const [key, value] of Object.entries(definition)) {
      if (value == null) continue;
      if (!nativeDefinitionFields.has(key) && Object.hasOwn(sharedDefinition.extra ?? {}, key)) {
        activityError('UNSUPPORTED_CONTEXT', path, `Activity generation cannot represent interaction "${id}" field "${key}".`);
      }
      if (!basicDefinitionFields.has(key) || key === 'kind' && value !== 'action') legacyReason ??= `Interaction "${id}" uses ${key}.`;
      if ((key === 'inputs' || key === 'outputs') && !Array.isArray(value)) {
        activityError('INVALID_PIN', `${path}.${key}`, `Interaction "${id}" ${key} must be a list.`);
      }
      if (key === 'arguments' && (!Array.isArray(value) || !value.every(v => typeof v === 'string' && v.trim())) ||
          ['returnValue', 'operation', 'signature', 'behavior', 'reference', 'expression'].includes(key) && typeof value !== 'string') {
        activityError('INVALID_INTERACTION', path, 'Invalid action parameter or behavior.');
      }
      if (key === 'guard' && typeof value !== 'string') {
        activityError('INVALID_CONDITION', `${path}.guard`, `Interaction "${id}" guard must be text.`);
      }
    }
  }
  return { context, entries, legacyReason, directFlows };
}

function directFlowEdits(document: ActivitySemanticDocument, flows: DirectPinFlow[]): ActivityEdit[] {
  const actions = document.nodes.filter(node => node.kind === 'action');
  function endpoint(interaction: string, name: string, direction: 'in' | 'out', path: string) {
    const occurrences = actions.filter(node => node.occurrence.interactionId === interaction);
    if (occurrences.length !== 1) activityError('UNRESOLVED_IDENTITY', path,
      `Interaction "${interaction}" needs one occurrence for this object flow (found ${occurrences.length}).`);
    const [node] = occurrences;
    const pins = (node.pins ?? []).filter(pin => pin.direction === direction && pin.name === name);
    if (pins.length !== 1) activityError('INVALID_PIN_ENDPOINT', path,
      `Interaction "${interaction}" needs one ${direction} pin named "${name}" (found ${pins.length}).`);
    return { nodeId: node.id, pinId: pins[0].id };
  }
  return flows.map(({ from, to, fromPin, toPin, ...props }, index) => {
    const path = `$.context.objectFlows[${index}]`;
    const binding = readTransformation(props);
    const { selectionBehavior, weight, probability } = props;
    return { type: 'create-edge', edge: {
      id: crypto.randomUUID(), kind: 'object', ...flowProperties(props),
      ...(selectionBehavior !== undefined && { selectionBehavior }), ...(weight !== undefined && { weight }),
      ...(probability !== undefined && { probability }),
      ...(binding && { transformationBehavior: binding }),
      source: endpoint(from, fromPin, 'out', `${path}.fromPin`),
      target: endpoint(to, toPin, 'in', `${path}.toPin`),
    } };
  });
}

/** Use the Native pin reader before either path can resolve name-based attachments. */
function readContextPins(entries: RecordData, engine: ActivityProjectionEngine) {
  const result = new Map<string, Omit<ActivityPin, 'id'>[]>();
  for (const [id, raw] of Object.entries(entries)) {
    if (!isRecord(raw)) continue;
    const pins = readDefinition(id, raw).ad;
    const declared: Omit<ActivityPin, 'id'>[] = [];
    for (const [direction, specs] of [['in', pins?.inputs], ['out', pins?.outputs]] as const) {
      const names = new Set<string>();
      for (const spec of specs ?? []) {
        if (isRecord(spec) && Object.keys(spec).some(key => !['name', 'type', 'streaming', 'rateKind', 'rate', 'units'].includes(key))) {
          activityError('UNSUPPORTED_CONTEXT', '$.context.interactions', `Interaction "${id}" has unsupported pin fields.`);
        }
        const { name, type } = engine.PrettyAD.parseInteractionPin(spec, direction, `Interaction ${id}`);
        if (names.has(name)) activityError('UNRESOLVED_IDENTITY', '$.context.interactions', `Interaction "${id}" repeats ${direction} pin "${name}".`);
        names.add(name);
        declared.push({ name, type, direction, ...(isRecord(spec) && flowProperties(spec)) });
      }
    }
    if (declared.length) result.set(id, declared);
  }
  return result;
}

/** Collect plain uses from the accepted AST. Unsupported constructs stay on a compatibility path. */
function semanticUses(node: ProcessNode, uses: ProcessNode[]): boolean {
  switch (node.kind) {
    case 'interaction':
      if (node.details?.length || node.children.length) return false;
      uses.push(node);
      return true;
    case 'marker':
      return true;
    case 'strict': case 'group':
      return node.children.every(child => semanticUses(child, uses));
    case 'region':
      return node.attributes?.length === 1 && node.attributes[0].text === 'activityFinal' &&
        node.children.every(child => semanticUses(child, uses));
    default:
      return false;
  }
}

export function drawSemanticActivity(
  document: ActivitySemanticDocument, source: string, context: RecordData, layout: ActivityLayoutMode,
  engine: ActivityProjectionEngine,
): ActivityEditorInput {
  return projectActivitySemantics(document, model =>
    engine.fromPadModel(layout === 'structured' ? engine.PrettyAD.layoutDiagram(model) : model,
      { source: { processAlgebra: source, context } }));
}

/** One production entry point, shared by the native dialog and Process Inspector. */
export function generateActivityProjection(
  project: { name: string; source: string; context: unknown },
  layout: ActivityLayoutMode,
  engine: ActivityProjectionEngine,
  options: GenerationOptions = {},
): { input: ActivityEditorInput; projection: ActivityProjection } {
  const { source } = project;
  const inspected = inspectContext(project.context, source);
  const { entries, legacyReason, directFlows } = inspected;
  let context = inspected.context;
  const checkOptions = diagramCheckOptions({ ...project, context });
  // Native definitions are optional display overrides. The Inspector supplies
  // its own accepted check (including its existing declared-name constraints).
  const checked = activityCheck(options.checked ?? checkProcessDocument(source, 'AD', { ...checkOptions, interactions: undefined }), context);
  if (checked.target !== 'AD' || checked.source !== source) {
    activityError('INCOMPATIBLE_PA', '$.accepted', 'The accepted Activity expression does not match this request.');
  }
  const errors = checked.diagnostics.filter(d => d.severity !== 'warning');
  const legacyBareReference = !options.checked && !Object.keys(checkOptions.definitions ?? {}).length &&
    errors.length > 0 && errors.every(d => d.code === 'PROCESS_UNDEFINED_REFERENCE' &&
      Array.isArray(context.externalProcesses) && context.externalProcesses.includes(d.text));
  if (!checked.compatible && (checked.validSyntax || options.checked || errors.some(d => d.code === 'PROCESS_MIXED_CHAIN_OPERATORS')) && !legacyBareReference) {
    activityError('INCOMPATIBLE_PA', '$.accepted', errors.map(formatProcessDiagnostic).join(' '));
  }
  if (context.weakSequence !== undefined) {
    const {input} = weakGraph(source, context.weakSequence as WeakSequence,context);
    if (context.options || directFlows.length || (Array.isArray(context.notes) && context.notes.length) ||
        (!!context.library !== !!context.processId))
      throw Error('Weak sequence requires plain actions and an explicit occurrence table.');
    for (const node of input.nodes) {
      if (typeof node.interaction !== 'string') continue;
      const definition = entries[node.interaction];
      if (definition == null) continue;
      if (typeof definition === 'string') node.label = definition;
      else if (isRecord(definition)) {
        const op = definition.kind === 'operationCall';
        const keys = ['label','from','to','caller','callee','kind'];
        const operationFields = ['operation','signature','operationRefId','receiverRoleId','receiverTypeId','arguments','returnValue'];
        if (op) keys.push(...operationFields);
        if ((!op && definition.kind && definition.kind!=='action') ||
            Object.keys(definition).some(k=>definition[k] != null && !keys.includes(k)))
          throw Error('Unsupported weak action definition: ' + node.interaction);
        if (op) node.invocation = {kind:'operation', ...Object.fromEntries(operationFields
          .filter(k=>definition[k]!=null).map(k=>[k,definition[k]]))};
        if (typeof definition.label === 'string') node.label = definition.label;
      } else throw Error('Unsupported weak action definition: ' + node.interaction);
    }
    bindLibrary(input,context,source);
    restoreActivityConstraints(input,context);
    const projection: DataProjection = {path:'data',source,contextKey:contextIdentity(context),graph:dataGraph(input)};
    return {input:freshData(projection,layout),projection};
  }
  const equations = splitProcessEquations(source);
  const root = checked.ast;
  const entry = root && equations.find(eq => eq.start <= root.span.start.offset && eq.start + eq.body.length >= root.span.end.offset);
  if (equations.length && !entry) throw Error('Cannot determine the Activity entry equation.');
  if (entry) {
    if (new Set(equations.map(eq=>eq.name)).size !== equations.length)
      activityError('AMBIGUOUS_PROCESS', '$.source', 'Duplicate process equation.');
    const local = equations.filter(eq=>eq!==entry).map(eq=>[eq.name,{kind:'AD',source:eq.body}]);
    if (local.length) context = { ...context, definitions: { ...checkOptions.definitions, ...Object.fromEntries(local) } };
  }
  const attribute = root?.kind === 'region' && root.attributes?.length === 1 ? root.attributes[0] : undefined;
  // Leave arbitrary mixtures of branch ownership and handler scopes on the native route.
  const hasBranch = (n: ProcessNode): boolean => ['alt','loop','par','fork'].includes(n.kind) ||
    n.children.some(hasBranch) || !!n.attributes?.some(a => a.bodies.some(hasBranch));
  // A protected sequence can have an ordinary continuation after its catches.
  const first = root?.kind === 'strict' ? root.children[0] : undefined;
  const followedCatch = root && first?.kind === 'region' && first.attributes?.length === 1 &&
    first.attributes[0].text === 'catch' && root.children.slice(1).every(n => semanticUses(n, []));
  // The PA owns the protected body, back edge and exit. Only promote a
  // linear interrupt with one simple loop and a declared event occurrence.
  const parts = root?.children[0]?.kind === 'strict' ? root.children[0].children : root?.children ?? [];
  const protectedLoop = attribute?.text === 'interrupt' && attribute.values.length === 1 &&
    Object.hasOwn(entries, attribute.values[0].text) && attribute.bodies.every(n => semanticUses(n, [])) &&
    parts.filter(n => n.kind === 'loop').length === 1 &&
    parts.every(n => n.kind === 'loop' ? n.children.every(c => semanticUses(c, [])) : semanticUses(n, []));
  const handlers=root?.kind==='region' && root.attributes?.length &&
    root.attributes.every(a=>['interrupt','catch','accept'].includes(a.text));
  if (root && (followedCatch || handlers) && !context.options &&
      !context.objectFlows && (!hasBranch(root) || protectedLoop)) {
    context = { ...context, options: { regionConditions: {} } };
  }
  const uses: ProcessNode[] = [];
  const simple = checked.compatible && checked.ast && semanticUses(checked.ast, uses);
  const contextPins = readContextPins(entries, engine);
  const contextKey = contextIdentity(context);
  const previous = options.previous;
  if (previous?.path === 'semantic' && previous.source === source && previous.contextKey === contextKey && previous.stale) {
    activityError('STALE_ACTIVITY', '$.previous', 'The graph has unsynchronized edits. Open a new diagram before rebuilding this PA.');
  }

  if (legacyReason || !simple) {
    const expansion = attribute?.text === 'expansion' ? root : undefined;
    const structured = attribute?.text.startsWith('"') ? root : undefined;
    const body = (expansion || structured)?.children[0];
    const nativeSource = body ? source.slice(body.span.start.offset, body.span.end.offset) : entry?.body ?? source;
    const augmented = (n:ProcessNode):boolean => n.kind==='interaction' && !!n.details?.length || n.children.some(augmented);
    const input = root && augmented(root) && options.sharedNamedPreview
      ? options.sharedNamedPreview()
      : engine.fromProcessAlgebra(nativeSource, context, body ? 'smart' : layout);
    if (entry || body) input.meta = { ...input.meta, source: { processAlgebra: source, context } };
    if (structured) {
      const members = input.nodes.filter(n => !['initial','connector'].includes(String(n.type))).map(n => n.id);
      if (!members.length || (input.regions as unknown[])?.length) throw Error('Expected a single structured body.');
      input.regions = [{id:'group', kind:'structured', label:JSON.parse(attribute!.text), members}];
    }
    bindLibrary(input, context, source);
    input.edges = input.edges.map(normalizeTransformationEdge);
    if (input.activityData && Array.isArray(input.notes) && input.notes.length) {
      const projection: DataProjection = previous?.path === 'data' && previous.source === source &&
        previous.contextKey === contextKey ? previous : { path: 'data', source, contextKey, graph: dataGraph(input) };
      return { input: freshData(projection, layout), projection };
    }
    const ambiguous = input.importDiagnostics?.find(item => item.code === 'AMBIGUOUS_INTERACTION_OCCURRENCE');
    if (ambiguous) activityError('UNRESOLVED_IDENTITY', ambiguous.path, ambiguous.message);
    const requiresData = input.nodes.some(n => n.invocation || n.specialAction || isDataAction(n.type)) || input.edges.some(e => e.transformationBehavior !== undefined ||
      e.kind === 'object' && (e.name || e.constraint || e.label));
    if (requiresData && (input.partitionSeed || (isRecord(context.options) && context.options.regionConditions))) {
      throw Error('Unsupported combined Activity data scope');
    }
    if (isRecord(context.options) && context.options.regionConditions) {
      if (!input.edges.some(e => isRecord(e.handler))) {
        throw Error('Expected a native handler.');
      }
      for (const edge of input.edges) {
        if (isRecord(edge.handler) && edge.handler.kind === 'interrupt') {
          const trigger = input.nodes.find(n => n.id === edge.from);
          // A shared message's label describes its action. The event is
          // identified by its interaction symbol, independently of that label.
          const definition = entries[String(trigger?.interaction)];
          if (trigger && isRecord(definition) && definition.from && definition.to) {
            trigger.label = edge.handler.event;
            edge.name = edge.handler.event;
          }
        }
      }
      if (context.options.handlerIdentity!==undefined &&
          (!!context.library!==!!context.processId || context.options.dataBindings || context.options.activityDeclaration))
        throw Error('Local handler identities cannot override external bindings.');
      verifyHandlerIdentity(input,source,context.options.handlerIdentity);
      assignInterruptExits(input, context.options.interruptExits);
      if (isRecord(context.options.handlerPinNames)) {
        for (const [id,name] of Object.entries(context.options.handlerPinNames)) {
          const edge=input.edges.find(e=>e.id===id && isRecord(e.handler) && e.handler.kind==='catch');
          const owner=[...input.nodes,...(Array.isArray(input.regions)?input.regions:[])].find(n=>isRecord(n) && n.id===edge?.to);
          const pin=isRecord(owner) && Array.isArray(owner.pins) &&
            owner.pins.find(p=>p.id===edge?.targetPin && p.role==='exception' && p.dir==='in');
          if (!edge || !pin || typeof name!=='string' || !name.trim()) throw Error('Invalid handler input pin ' + id);
          pin.name=name.trim();
        }
      }
      if (Object.hasOwn(context.options,'activityDeclaration') || Object.hasOwn(context.options,'dataBindings')) {
        bindHandlerData(input, context.options);
      }
      if (previous?.path === 'handlers' && previous.source === source && previous.contextKey === contextKey) {
        applyHandlerAnnotations(input.edges, previous.graph.edges, engine);
      }
      const projection: HandlerProjection = {
        path: 'handlers', source, contextKey, graph: structuredClone(handlerGraph(input)), collapsed: [],
      };
      verifyActivityPreview(input, projection);
      return { input, projection };
    }
    if (input.partitionSeed) {
      const projection: PartitionProjection = previous?.path === 'partitions' && previous.source === source &&
        previous.contextKey === contextKey ? previous :
        {path:'partitions',source,contextKey,graph:input.partitionSeed as PartitionProjection['graph']};
      if (isRecord(context.options) && context.options.dataBindings && projection!==previous) {
        bindData(input,context.options.dataBindings);
        const mixed=editPartitions(projection,input);
        return {input:freshPartitions(mixed,layout),projection:mixed};
      }
      return {input:freshPartitions(projection,layout),projection};
    }
    const dataOptions = isRecord(context.options) ? context.options : {};
    const overlay = Object.hasOwn(dataOptions,'activityDeclaration')
      ? declaredBindings(dataOptions.activityDeclaration, dataOptions.dataBindings) : dataOptions.dataBindings;
    // Unpinned shorthand between an object and a control node still needs native layout.
    const endpoints = new Set(input.nodes.filter(n =>
      ['action', 'object', 'dataStore'].includes(String(n.type))).map(n => n.id));
    const plainObjects = input.nodes.some(n => n.type === 'object' || n.type === 'dataStore') &&
      input.edges.every(e => e.kind !== 'object' || (endpoints.has(String(e.from)) && endpoints.has(String(e.to))));
    const basicData = (plainObjects || input.nodes.some(n => n.type === 'centralBuffer')) &&
      !input.nodes.some(n => ['decision','merge','join','fork'].includes(String(n.type))) &&
      !(Array.isArray(input.lanes) && input.lanes.some(lane => !lane.implicit));
    const processCalls = input.nodes.filter(n => n.type === 'call' && n.ref &&
      isRecord(context.definitions) && Object.hasOwn(context.definitions, n.ref));
    for (const call of processCalls) {
      const ref = call.ref!;
      const definition = readDefinition(ref, entries[ref]);
      const values = actionValues(definition);
      if (Object.keys(values).length) {
        call.interaction = ref;
        call.invocation = {kind:'behavior',reference:ref,...values};
      }
      const pins = contextPins.get(ref);
      if (!call.pins && pins) call.pins = pins.map(({direction, ...pin}, index) =>
        ({ ...pin, id: call.id + '.parameter.' + index, dir: direction }));
    }
    if (expansion) {
      if (body?.kind === 'ref' && (!checked.compatible || !processCalls.length))
        throw Error('Missing expansion process definition');
      expandBody(input, expansion, overlay);
    }
    // External symbols have no library id or body. A linear drawing can retain
    // the reference itself and note attachments without inventing a definition.
    const external = context.externalProcesses;
    const calls = input.nodes.filter(n => n.type === 'call');
    const externalCalls = Array.isArray(external) && calls.length > 0 &&
      calls.every(n => n.ref && external.includes(n.ref));
    const annotated = Array.isArray(input.notes) && input.notes.length > 0;
    const linear = (externalCalls || annotated) && !context.objectFlows && !input.branchGroups &&
      input.edges.every(e => e.kind === 'control' && !e.label && !e.loopBounds) &&
      input.nodes.every(n => ['initial','action','flowFinal','activityFinal','connector','send','accept','acceptTime','call'].includes(String(n.type))) &&
      (!calls.length || externalCalls);
    if ((linear || structured || context.library || processCalls.length || expansion || overlay || basicData || requiresData) &&
        (structured || expansion || !(input.regions as unknown[])?.length) && input.edges.every(e => ['control', 'object'].includes(String(e.kind)))) {
      if (overlay) bindData(input, overlay);
      restoreActivityConstraints(input,context);
      const projection: DataProjection = previous?.path === 'data' && previous.source === source &&
        previous.contextKey === contextKey ? previous : { path: 'data', source, contextKey, graph: dataGraph(input) };
      return { input: freshData(projection, layout), projection };
    }
    if (expansion || overlay || requiresData) throw Error('Unsupported combined Activity data scope');
    if (supportsBranches(input)) {
      if (previous?.path === 'branches' && previous.source === source && previous.contextKey === contextKey) {
        return { input: freshBranches(previous, layout, engine), projection: previous };
      }
      const graph = branchGraph(input, input.branchGroups as Parameters<typeof branchGraph>[1]);
      return { input, projection: { path: 'branches', source, contextKey, graph, strictSequences: input.strictSequences } };
    }
    return {
      input, projection: { path: 'legacy', reason: legacyReason ?? (checked.ast
        ? `Accepted Activity constructs require compatibility.` : 'Source uses the native Activity syntax path.') },
    };
  }

  const reuse = previous?.path === 'semantic' && previous.source === source && previous.contextKey === contextKey
    ? previous : undefined;
  // The unchanged PA describes the import baseline, not subsequent graph edits.
  if (reuse?.structuralEdits) {
    const input = drawSemanticActivity(reuse.document, source, context, layout, engine);
    if (reuse.notes) input.notes = structuredClone(reuse.notes);
    return { input, projection: reuse };
  }
  const bindings = reuse?.bindings ?? uses.map(use => ({
    sourceOffset: use.operator.span.start.offset,
    symbol: use.operator.text,
    interactionId: use.operator.text,
    usageId: crypto.randomUUID(),
  }));
  const interactions = [...new Set([...Object.keys(entries), ...bindings.map(binding => binding.interactionId)])]
    .map(id => {
      const raw = Object.hasOwn(entries, id) ? entries[id] : undefined;
      const def = readDefinition(id, raw);
      // Preserve the Native label convention, including an explicitly blank label.
      return { ...sharedAction(def), name: isRecord(raw) && raw.label != null ? String(raw.label) : def.name };
    });
  const importOptions = { interactions, provisionalUsages: bindings };
  let document = reuse
    ? reconcileActivitySemantics(reuse.document, checked, importOptions, engine.PrettyAD.buildActivityDiagram)
    : materializeActivitySemantics(checked, importOptions, engine.PrettyAD.buildActivityDiagram);
  if (!reuse) {
    const edits: ActivityEdit[] = [];
    const incomingByNode = new Map(document.edges.filter(edge => edge.kind === 'control')
      .map(edge => [edge.target.nodeId, edge.id]));
    for (const node of document.nodes) {
      if (node.kind !== 'action') continue;
      const id = node.occurrence.interactionId;
      const raw = Object.hasOwn(entries, id) ? entries[id] : undefined;
      const definition = readDefinition(id, raw);
      const values = actionValues(definition);
      if (Object.keys(values).length) {
        edits.push({ type: 'set-action-input', usageId: node.occurrence.usageId,
          definition: document.interactions.find(item => item.id === id)!, values });
      }
      if (definition.guard) {
        const edgeId = incomingByNode.get(node.id);
        if (!edgeId) activityError('INVALID_CONDITION_REFERENCE', '$.edges', `Interaction "${id}" has no entry edge for its guard.`);
        // The Shared AD builder binds an interaction guard to its incoming flow.
        const expression = definition.guard.trim().replace(/^\[(.*)\]$/s, '$1').trim();
        const conditionId = crypto.randomUUID();
        edits.push(
          { type: 'create-condition', condition: { id: conditionId, expression } },
          { type: 'set-edge-guard', edgeId, conditionId },
        );
      }
      for (const pin of contextPins.get(id) ?? []) {
        edits.push({ type: 'create-pin', nodeId: node.id, pin: { ...pin, id: crypto.randomUUID() } });
      }
    }
    if (edits.length) {
      const result = applyActivityTransaction(document, edits, { mode: 'complete' });
      if (!result.ok) throw result.error;
      document = result.document;
    }
    if (directFlows.length) {
      const result = applyActivityTransaction(document, directFlowEdits(document, directFlows), { mode: 'complete' });
      if (!result.ok) throw result.error;
      document = result.document;
    }
  }
  return {
    input: drawSemanticActivity(document, source, context, layout, engine),
    projection: { path: 'semantic', document, bindings, source, contextKey },
  };
}

// Copy only editable annotations. Keep every PA-derived handler binding intact.
export function applyHandlerAnnotations(edges: ActivityEditorInput['edges'], saved: ActivityEditorInput['edges'], engine: ActivityProjectionEngine) {
  const byId = new Map(saved.map(e => [e.id, e]));
  for (const edge of edges) {
    const prior = byId.get(edge.id);
    if (edge.loopBounds !== undefined && prior?.loopBounds !== undefined) {
      const original = engine.PrettyAD.loopBoundLabel(edge.loopBounds);
      engine.PrettyAD.loopBoundLabel(prior.loopBounds);
      if (original && edge.constraint === original && prior.constraint === undefined) delete edge.constraint;
      edge.loopBounds = structuredClone(prior.loopBounds);
    }
    for (const key of ['weight', 'probability']) {
      if (prior?.[key] !== undefined) edge[key] = prior[key];
      else delete edge[key];
    }
  }
}

/** The preview handoff is separate from normal file/project import. */
export function verifyActivityPreview(input: ActivityEditorInput, projection: ActivityProjection) {
  if (projection.path === 'legacy') return;
  if (projection.path === 'partitions') return verifyPartitions(input,projection);
  if (projection.path === 'data') {
    verifyWeak(input, projection.source, JSON.parse(projection.contextKey));
    checkLibraryGraph(input, JSON.parse(projection.contextKey));
    const source = input.meta?.source;
    if (!isRecord(source) || source.processAlgebra !== projection.source ||
        contextIdentity(source.context) !== projection.contextKey ||
        contextIdentity(dataGraph(input)) !== contextIdentity(projection.graph)) {
      throw Error('Data bindings do not match the diagram.');
    }
    return;
  }
  if (projection.path === 'branches') {
    const source = input.meta?.source;
    if (!isRecord(source) || source.processAlgebra !== projection.source ||
        contextIdentity(source.context) !== projection.contextKey ||
        contextIdentity(branchGraph(input, projection.graph.branches)) !== contextIdentity(projection.graph)) {
      throw Error('Branch structure or source does not match the diagram.');
    }
    return;
  }
  if (projection.path === 'handlers') {
    const source = input.meta?.source;
    const graph = handlerGraph(input);
    if (!isRecord(source) || source.processAlgebra !== projection.source ||
        contextIdentity(source.context) !== projection.contextKey ||
        contextIdentity(graph) !== contextIdentity(projection.graph) ||
        !Array.isArray(projection.collapsed) || new Set(projection.collapsed).size !== projection.collapsed.length ||
        projection.collapsed.some(id => !graph.regions.some(region => region.id === id))) {
      throw Error('Handler scope, pin or source does not match the diagram.');
    }
    return;
  }
  validateActivitySemantics(projection.document);
  const { nodes, edges, interruptibleRegions = [], interruptBindings = [] } = projection.document;
  const exits = new Map(interruptBindings.map(binding => [binding.exitEdgeId, binding.regionId]));
  const regions = Array.isArray(input.regions) ? input.regions : [];
  const source = input.meta?.source;
  const indexedNodes = new Map(input.nodes.map(node => [node.id, node]));
  const indexedEdges = new Map(input.edges.map(edge => [edge.id, edge]));
  const definitions = new Map(projection.document.interactions.map(definition => [definition.id, definition]));
  const conditions = new Map(projection.document.conditions.map(condition => [condition.id, condition.expression]));
  if (projection.path !== 'semantic' || projection.stale || !isRecord(source) || source.processAlgebra !== projection.source ||
    contextIdentity(source.context) !== projection.contextKey ||
    regions.length !== interruptibleRegions.length ||
    interruptibleRegions.some(region => {
      const drawn = regions.find(item => item?.id === region.id);
      const members = new Set(drawn && Array.isArray(drawn.members) ? drawn.members : []);
      return drawn?.kind !== 'interruptible' ||
        (drawn.pins !== undefined && (!Array.isArray(drawn.pins) || drawn.pins.length > 0)) ||
        members.size !== region.memberNodeIds.length ||
        drawn.members.length !== members.size || region.memberNodeIds.some(id => !members.has(id));
    }) ||
    nodes.length !== input.nodes.length || edges.length !== input.edges.length ||
    nodes.some(node => {
      const drawing = indexedNodes.get(node.id);
      if (!drawing || drawing.type !== node.kind) return true;
      if (node.kind === 'action') {
        const { usageId, interactionId, local } = node.occurrence;
        const label = local?.label ?? definitions.get(interactionId)?.name ?? interactionId;
        if (drawing.usageId !== usageId || drawing.interaction !== interactionId || drawing.label !== label) return true;
      }
      if (node.kind === 'call' && (drawing.ref !== node.processReference.processId || drawing.label !== node.processReference.label)) {
        return true;
      }
      const pins = 'pins' in node ? node.pins ?? [] : [];
      const drawingPins = Array.isArray(drawing.pins) ? drawing.pins : [];
      return pins.length !== drawingPins.length || pins.some((pin, index) => {
        const drawn = drawingPins[index];
        return !isRecord(drawn) || drawn.id !== pin.id || drawn.dir !== pin.direction ||
          (pin.side !== undefined && drawn.side !== pin.side) || (pin.role !== undefined && drawn.role !== pin.role) ||
          (pin.offset !== undefined && drawn.offset !== pin.offset) ||
          JSON.stringify(flowProperties(drawn)) !== JSON.stringify(flowProperties({ ...pin })) ||
          drawn.name !== pin.name || drawn.type !== (pin.type || undefined);
      });
    }) ||
    edges.some(edge => {
      const drawing = indexedEdges.get(edge.id);
      const interruptRegionId = exits.get(edge.id);
      if (!drawing || drawing.from !== edge.source.nodeId || drawing.to !== edge.target.nodeId ||
        drawing.kind !== (interruptRegionId ? 'interrupt' : edge.kind) ||
        drawing.interruptRegionId !== interruptRegionId) return true;
      if (drawing.probability !== edge.probability || drawing.weight !== edge.weight || (edge.name !== undefined && drawing.name !== edge.name) ||
        (edge.constraint !== undefined && drawing.constraint !== edge.constraint)) return true;
      if (edge.kind === 'object') return contextIdentity(drawing.selectionBehavior ?? null) !== contextIdentity(edge.selectionBehavior ?? null) ||
        JSON.stringify(flowProperties(drawing)) !== JSON.stringify(flowProperties({ ...edge })) ||
        contextIdentity(drawing.transformationBehavior ?? null) !== contextIdentity(edge.transformationBehavior ?? null) ||
        drawing.sourcePin !== edge.source.pinId || drawing.targetPin !== edge.target.pinId;
      const label = edge.conditionId ? `[${conditions.get(edge.conditionId)}]` : undefined;
      return drawing.conditionId !== edge.conditionId || drawing.label !== label;
    })) {
    activityError('INVALID_ACTIVITY_PREVIEW', '$.projection', 'The Activity preview does not match its semantic model.');
  }
}
