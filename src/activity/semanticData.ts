import { verifyWeak } from './weakSequence';
import { checkLibraryGraph } from './libraryBindings';
import { validateEntries, validateInputs, validateSpecial } from './semanticRoles';
import { validateConditional } from './semanticConditional';
import { validateStructuredLoop } from './semanticStructuredLoop';
import { validateSelectionOwners } from './semanticSelection';
import { structuredIndex } from './semanticStructured';
import { validFlow } from './semanticFlowRates';
import { normalizeTransformationEdge } from './semanticTransformation';
import { readDecisionInputBehavior } from './semanticDecisionInput';
import { actionKeys, isDataAction, validateAction } from './semanticActions';
import {parameterIndex, type StoredActivity as Activity} from './activityDeclaration';
import type { ProcessNode } from '../conversion/processLanguage';
import { contextIdentity, isProbability } from './semanticDocument';
import type { ActivityEditorInput, ActivityLayoutMode } from './semanticIntegration';

type Row = Record<string, unknown> & {id: string};
type Region = Row & {members: string[]; pins?:Pin[]};
type Pin = Row & {dir: 'in' | 'out'};
type Node = Row & {pins?: Pin[], boundary?: {regionId: string; dir: 'in' | 'out'; collection: string; elementType: string; collectionId?:string; elementTypeId?:string}};
export interface DataProjection {
  path: 'data';
  source: string;
  contextKey: string;
  graph: ReturnType<typeof dataGraph>;
}
const objects = ['centralBuffer', 'object', 'dataStore'];
const valid = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}

// Only semantic fields cross the projection boundary. Ports, routes and boxes are derived.
function fields<T extends Row>(row: T, keys: string): T {
  return structuredClone(Object.fromEntries(['id', ...keys.split(' ')].filter(k =>
    row[k] != null && row[k] !== '').map(k => [k, row[k]]))) as T;
}

export function dataGraph(input: ActivityEditorInput) {
  validateSelectionOwners(input);
  const nodes = input.nodes.map(n => fields<Node>({lane: 'main', ...n,
    decisionInputBehavior: readDecisionInputBehavior(n.type, n.decisionInputBehavior)},
    'type referenceId targetProcessId libraryBinding invocation specialAction interaction usageId ref label lane pins boundary parameterId objectType state keyword joinSpec orientation continuation selectionBehavior decisionInputBehavior ' + actionKeys(n.type)));
  const activity = input.meta?.activity as Activity | undefined;
  const parameters = activity === undefined ? undefined : parameterIndex(activity);
  for (const n of input.nodes) {
    if (n.parameterId !== undefined) check(valid(n.parameterId), 'Invalid activity parameter ID');
  }
  const edges = input.edges.map(e => {
    check(e.weight === undefined || valid(e.weight), 'Invalid edge weight expression');
    check(e.probability === undefined || isProbability(e.probability), 'Invalid edge probability');
    check(validFlow(e) && (e.rateKind === undefined || e.kind === 'object'), 'Invalid object flow rate');
    return fields<Row>({kind: 'control', ...normalizeTransformationEdge(e)},
      'from to kind interruptRegionId triggerUsageId triggerEdgeId decisionInput sourcePin targetPin label name constraint loopBounds weight probability conditionId rateKind rate units selectionBehavior transformationBehavior');
  });
  for (const r of (input.regions ?? []) as Region[]) {
    check(r.conditional === undefined || (r.kind === 'structured' && r.loop === undefined &&
      r.conditional && typeof r.conditional === 'object'), 'Conditional requires an exclusive structured owner');
    check(r.loop === undefined || r.kind === 'structured', 'Loop requires a structured owner');
  }
  const regions = ((input.regions ?? []) as Region[]).map(r => fields(r, r.kind === 'structured' ? 'kind label members pins entry loop conditional' : 'kind label members mode unbound'));
  const lanes = ((input.lanes ?? []) as Row[]).map((l, order) => ({...fields({...l, order}, 'implicit order'), name: l.name ?? ''}));
  const notes = ((input.notes ?? []) as Row[]).map(n => fields(n, 'text attachTo'));
  const ids = new Set<string>();
  for (const row of [...nodes, ...edges, ...regions, ...regions.flatMap(r=>r.pins ?? []), ...nodes.flatMap(n => n.pins ?? [])]) {
    check(valid(row.id) && !ids.has(row.id), 'Duplicate or missing ID: ' + row.id);
    ids.add(row.id);
  }
  validateInputs(nodes,edges);
  validateEntries(nodes,edges,regions);
  const byId = new Map(nodes.map(n => [n.id, n]));
  for (const note of notes) {
    check(valid(note.id) && !ids.has(note.id) && typeof note.text === 'string' &&
      (note.attachTo === undefined || (valid(note.attachTo) &&
        (byId.has(note.attachTo) || regions.some(r => r.id === note.attachTo)))), 'Invalid note or attachment');
    ids.add(note.id);
  }
  for (const n of nodes) {
    check(valid(n.type), 'Missing node type');
    if (n.parameterId != null) {
      const p = parameters?.get(String(n.parameterId));
      check(p && p.id === n.parameterId && n.type === 'object' && !n.boundary &&
        n.label === p.name && n.objectType === p.typeId, 'Invalid activity parameter binding');
    }
    check(!n.pins?.length || isDataAction(n.type) || ['action','call','send','accept','raise','acceptTime'].includes(n.type),
      'Only action nodes can own data pins');
    for (const pin of n.pins ?? []) check(validFlow(pin) && ['in','out'].includes(pin.dir), 'Invalid pin direction or flow properties');
    validateSpecial(n);
    if (n.invocation !== undefined) {
      const a=n.invocation as Record<string,unknown>;
      // Optional AD-local pin IDs keep value bindings stable through label edits.
      if (a?.argumentPins!==undefined) {
        check(Array.isArray(a.argumentPins) && Array.isArray(a.arguments) &&
          a.argumentPins.length===a.arguments.length &&
          new Set(a.argumentPins).size===a.argumentPins.length &&
          a.argumentPins.every(id=>n.pins?.some(p=>p.id===id && p.dir==='in' && valid(p.type))),
          'Each argument requires a distinct typed input pin');
      }
      if (a?.resultPin!==undefined) check(valid(a.returnValue) &&
        n.pins?.some(p=>p.id===a.resultPin && p.dir==='out' && valid(p.type)),
        'Result requires a typed output pin');
      check(a && valid(n.interaction) && (a.kind==='operation'
        ? n.type==='action' && valid(a.operation) && (a.operationRefId===undefined || valid(a.operationRefId)) &&
          (a.signature===undefined || valid(a.signature)) && !a.reference
        : a.kind==='behavior' && n.type==='call' && valid(a.reference) && !a.operationRefId) &&
        (a.arguments===undefined || Array.isArray(a.arguments) && a.arguments.every(valid)) &&
        (a.returnValue===undefined || valid(a.returnValue)), 'Invalid invocation binding');
    }
    validateAction({...n, type:n.type});
    if (!n.boundary) continue;
    const b = n.boundary;
    check(n.type === 'object' && !n.pins?.length && ['in','out'].includes(b.dir) &&
      valid(b.collection) && valid(b.elementType) &&
      (b.collectionId===undefined || valid(b.collectionId)) && (b.elementTypeId===undefined || valid(b.elementTypeId)) &&
      regions.some(r => r.id === b.regionId && r.kind === 'expansion'), 'Invalid expansion binding');
  }
  const owners = [...nodes,...regions.map(r=>({...r,type:r.kind}))];
  for (const r of regions) {
    check(['structured','interruptible','expansion'].includes(String(r.kind)), 'Unknown region kind');
    check(Array.isArray(r.members) && r.members.length && new Set(r.members).size === r.members.length &&
      r.members.every(id => (byId.has(id) && !byId.get(id)?.boundary) ||
        (regions.some(child=>child.id===id && ['structured','expansion'].includes(String(child.kind))))), 'Invalid region membership');
    for (const pin of r.pins ?? []) {
      check(valid(pin.name) && ['in','out'].includes(pin.dir) && validFlow(pin), 'Invalid structured pin');
    }
    if (r.kind==='structured') validateStructuredLoop(r,owners,ids);
    validateConditional(r,owners,ids);
    if (r.kind !== 'expansion') continue;
    check(r.members.some(id => ['action','call'].includes(String(byId.get(id)?.type)) || regions.some(child=>child.id===id && child.kind==='expansion')), 'Expansion requires a body action');
    check(['iterative','parallel','stream'].includes(String(r.mode)), 'Invalid expansion mode');
    if (r.unbound === true) {
      check(!nodes.some(n => n.boundary?.regionId === r.id), 'Unexpected collection on unbound expansion');
      continue;
    }
    for (const dir of ['in','out']) {
      const ports = nodes.filter(n => n.boundary?.regionId === r.id && n.boundary.dir === dir);
      check(ports.length && new Set(ports.map(n=>n.boundary!.collection.trim())).size === ports.length,
        'Provide at least one distinct collection per direction');
    }
  }
  const {index,contains} = structuredIndex(regions,edges,nodes.filter(n=>n.boundary).map(n=>[n.id,n.boundary!.regionId]));
  for (const r of regions) if (r.kind==='structured') byId.set(r.id,{...r,type:'structured'});
  for (const e of edges) {
    check(valid(e.from) && valid(e.to), 'Missing flow endpoint');
    const a = byId.get(e.from), b = byId.get(e.to);
    check(a && b && a !== b, 'Invalid flow endpoints');
    if (e.kind==='interrupt') {
      const region=regions.find(r=>r.id===e.interruptRegionId && r.kind==='interruptible');
      const trigger=nodes.filter(n=>n.usageId && n.usageId===e.triggerUsageId);
      const inside=(id:string)=>region?.members.some(member=>member===id || contains(member,id));
      const observer=edges.find(row=>row.id===e.triggerEdgeId);
      const validTrigger=e.triggerEdgeId!==undefined
        ? e.triggerUsageId===undefined && observer && inside(String(observer.from)) &&
          (observer.kind==='control'||observer.kind==='interrupt') && !observer.decisionInput
        : trigger.length===1 && inside(trigger[0].id);
      check(region && validTrigger && inside(a.id) && !inside(b.id) &&
        !e.sourcePin && !e.targetPin, 'Invalid protected exit');
      continue;
    }
    check(e.triggerEdgeId===undefined && !e.triggerUsageId && !e.interruptRegionId,'Unexpected interrupt reference');
    if (e.kind !== 'object') {
      check(!a.parameterId && !b.parameterId, 'Activity parameters require object flows');
      check(e.kind === 'control' && !a.boundary && !b.boundary && !e.sourcePin && !e.targetPin, 'Invalid control flow');
      continue;
    }
    const endpoint = (n: Node, peer: Node, pin: unknown, dir: string) => {
      if (n.parameterId) {
        const p = parameters!.get(String(n.parameterId))!;
        check(p.direction === 'inout' || (p.direction === 'in') === (dir === 'out'),
          '活動輸入須流向內部，輸出須由內部流入。');
        const otherPin = peer.pins?.find(x => x.id === (dir === 'out' ? e.targetPin : e.sourcePin));
        const type = otherPin?.type ?? peer.objectType;
        check(!type || type === p.typeId, '活動參數與端點型別不符。');
      }
      if (n.type==='structured' && contains(n.id,peer.id)) dir = dir==='in' ? 'out' : 'in';
      if (objects.includes(String(n.type))) check(!pin, 'Object endpoints cannot use a pin');
      // PrettyAD's inline shorthand permits an unpinned action adjacent to an object.
      else if (!pin && n.type === 'action' && objects.includes(String(peer.type)) && !peer.boundary &&
        !n.pins?.some(p => p.dir === dir)) return;
      else check(n.pins?.some(p => p.id === pin && p.dir === dir), 'Expected ' + dir + ' pin on ' + n.id);
      if (n.boundary) {
        const owner = regions.find(r => r.id === n.boundary?.regionId)!;
        check((peer.boundary ? peer.boundary.dir===n.boundary.dir && (owner.members.includes(peer.boundary.regionId) ||
          regions.some(r=>r.id===peer.boundary?.regionId && r.members.includes(owner.id))) : true) &&
          contains(owner.id,peer.id) === (n.boundary.dir !== dir),
          'Wrong side of expansion boundary');
      }
    };
    endpoint(a, b, e.sourcePin, 'out');
    if (b.type==='decision') check(!e.targetPin,'Invalid decision pin'); else endpoint(b, a, e.targetPin, 'in');
    for (const r of regions.filter(r => r.kind === 'expansion')) {
      if (contains(r.id,a.id) !== contains(r.id,b.id))
        check(a.boundary?.regionId === r.id || b.boundary?.regionId === r.id, 'Use an expansion node');
    }
  }
  return { nodes, edges, regions, lanes, notes, ...(activity && { meta: { activity: structuredClone(activity) } }), ...(index.length && { structured: index }) };
}

export function editData(previous: DataProjection, input: ActivityEditorInput): DataProjection {
  const graph = dataGraph(input);
  const edges = new Map(graph.edges.map(e => [e.id, e]));
  for (const edge of previous.graph.edges) {
    const current = edges.get(edge.id);
    if (edge.decisionInput && current && !current.decisionInput &&
        (current.from !== edge.from || current.sourcePin !== edge.sourcePin || current.to !== edge.to))
      throw Error('Clear the decision input role before reconnecting');
    if (!current) continue;
    for (const [owner, key] of [['from', 'sourcePin'], ['to', 'targetPin']]) {
      if (edge[key] && current[owner] === edge[owner])
        check(current[key], 'Disconnect the flow before deleting its pin');
    }
  }
  for (const r of previous.graph.regions) if (r.entry !== undefined)
    check(graph.regions.find(g=>g.id===r.id)?.entry===r.entry,'Lost nested entry');
  const nodes = new Map(graph.nodes.map(n => [n.id, n]));
  for (const old of previous.graph.nodes) {
    const next = nodes.get(old.id);
    if (next && old.invocation) check(next.invocation,'Lost invocation');
    if (next && old.ref) {
      const defs = JSON.parse(previous.contextKey).definitions;
      check(next.type==='call' && valid(next.ref) && (next.ref===old.ref ||
        defs?.[next.ref]?.kind==='AD' && valid(defs[next.ref].source)), 'Missing process target');
    }
    if (next && old.specialAction) check(next.specialAction,'Lost specialized binding');
    if (next && old.boundary) check(next.boundary && (next.boundary.dir === old.boundary.dir ||
      !previous.graph.edges.some(e=>e.from===old.id || e.to===old.id)) &&
      next.boundary.regionId === old.boundary.regionId, 'Cannot reassign a boundary');
  }
  verifyWeak(graph, previous.source, JSON.parse(previous.contextKey));
  checkLibraryGraph(graph, JSON.parse(previous.contextKey));
  return { ...previous, graph };
}

export function startLocalData(input: ActivityEditorInput): DataProjection {
  return { path: 'data', source: '', contextKey: contextIdentity({}), graph: dataGraph(input) };
}

export function freshData(p: DataProjection, layout: ActivityLayoutMode): ActivityEditorInput {
  const graph = dataGraph(p.graph);
  verifyWeak(graph, p.source, JSON.parse(p.contextKey));
  checkLibraryGraph(graph, JSON.parse(p.contextKey));
  check(contextIdentity(graph) === contextIdentity(p.graph), 'Invalid data graph');
  return { ...graph, meta: { ...graph.meta, dataLayout: layout, source: { processAlgebra: p.source, context: JSON.parse(p.contextKey) } } };
}

// Local AD overlay on accepted native PA. Resolve occurrence and pin IDs once at import.
export function bindData(input: ActivityEditorInput, overlay: unknown) {
  const extra = overlay as {nodes: Node[]; edges: Row[]; activity?: Activity};
  check(Array.isArray(extra.nodes) && Array.isArray(extra.edges), 'Invalid local Activity overlay');
  const resolve = (key: unknown) => {
    const matches = [...input.nodes.filter(n => n.interaction === key || n.id === key),
      ...((input.regions ?? []) as Region[]).filter(r=>r.kind==='structured' && r.id===key)];
    check(matches.length === 1, 'Ambiguous or missing occurrence: ' + key);
    return matches[0] as Node;
  };
  input.nodes.push(...structuredClone(extra.nodes));
  if (extra.activity !== undefined) {
    const parameters = parameterIndex(extra.activity);
    input.meta = { ...input.meta, activity: structuredClone(extra.activity) };
    for (const node of input.nodes) if (node.parameterId != null) {
      const parameter = parameters.get(String(node.parameterId));
      check(parameter, 'Unknown activity parameter');
      Object.assign(node, { label: parameter.name, objectType: parameter.typeId });
    }
  }
  // Optional local IDs for PA-generated ports. The display name remains independent.
  const refs = (overlay as {collectionRefs?: Record<string,{collectionId:string;elementTypeId:string}>}).collectionRefs;
  for (const [id,ref] of Object.entries(refs ?? {})) {
    const port = resolve(id);
    check(port.boundary && valid(ref.collectionId) && valid(ref.elementTypeId),'Invalid collection reference');
    Object.assign(port.boundary,{collectionId:ref.collectionId,elementTypeId:ref.elementTypeId});
  }
  const containers = (overlay as {structured?:Region[]}).structured;
  if (containers !== undefined) {
    check(Array.isArray(containers) && containers.every(r=>['structured','expansion','interruptible'].includes(String(r.kind))), 'Invalid structured nodes');
    input.regions = [...((input.regions ?? []) as Region[]), ...structuredClone(containers)];
    for (const r of input.regions as Region[]) {
      if (r.entry === undefined) continue;
      const initial = input.nodes.find(n=>n.type==='initial' && r.members.includes(n.id));
      const id = initial?.id ?? r.id+'.initial';
      if (!initial) {
        input.nodes.push({id,type:'initial'});
        r.members.push(id);
      }
      if (!input.edges.some(e=>e.from===id))
        input.edges.push({id:r.id+'.start',kind:'control',from:id,to:r.entry});
    }
  }
  const interrupts=(overlay as {interruptBindings?:{regionId:string;exitEdgeId:string;triggerUsageId?:string;triggerEdgeId?:string}[]}).interruptBindings;
  for (const binding of interrupts ?? []) {
    const exit=input.edges.find(e=>e.id===binding.exitEdgeId);
    if (binding.triggerEdgeId!==undefined) {
      check(exit?.kind==='control' && valid(binding.triggerEdgeId) && binding.triggerUsageId===undefined,
        'Expected one trigger and one existing control exit');
      Object.assign(exit,{kind:'interrupt',interruptRegionId:binding.regionId,triggerEdgeId:binding.triggerEdgeId});
      continue;
    }
    const matches=input.nodes.filter(n=>(n.usageId ?? n.id)===binding.triggerUsageId && n.interaction);
    const trigger=matches.length===1 && matches[0];
    check(exit?.kind==='control' && trigger,'Missing or duplicate interrupt exit');
    trigger.usageId??=trigger.id;
    Object.assign(exit,{kind:'interrupt',interruptRegionId:binding.regionId,triggerUsageId:trigger.usageId});
  }
  for (const edge of extra.edges) {
    const a = resolve(edge.from), b = resolve(edge.to);
    const pin = (n: Node, dir: string, id: unknown) => {
      const pins = n.pins?.filter(p => p.dir === dir);
      return id ?? (pins?.length === 1 ? pins[0].id : undefined);
    };
    input.edges.push({...edge, kind: 'object', from: a.id, to: b.id,
      sourcePin: pin(a, 'out', edge.sourcePin), targetPin: pin(b, 'in', edge.targetPin)});
  }
}

// The shared checker owns the attribute grammar. PrettyAD only sees the accepted body span.
export function expandBody(input: ActivityEditorInput, ast: ProcessNode, overlay?:unknown) {
  const attr = ast.attributes![0];
  const body = input.nodes.filter(n => n.type !== 'initial' && n.type !== 'connector' && n.type !== 'activityFinal');
  check(!(input.regions as Region[])?.length && body.length && body.every(n => ['action','call'].includes(String(n.type))),
    'Expansion requires a simple action or reference body');
  const regionId = 'batch';
  input.regions = [{ id: regionId, kind: 'expansion', mode: attr.mode, members: body.map(n => n.id) }];
  // A mode alone supplies no collection identity or element type. Do not
  // invent pins, and still require complete bindings for a supplied collection.
  if (!attr.binding && !body.some(n => Array.isArray(n.pins) && n.pins.length)) {
    (input.regions as Region[])[0].unbound = true;
    return;
  }
  for (const dir of ['in', 'out'] as const) {
    const incoming = dir === 'in';
    const owner = (incoming ? body[0] : body[body.length - 1]) as Node;
    // Explicit boundary flows in the existing AD overlay disambiguate additional pins.
    // Only the one remaining typed pin can take the PA binding.
    const extra = overlay as {nodes:Node[];edges:Row[]} | undefined;
    const bound = new Set(extra?.edges?.filter(e=>
      (incoming ? e.to : e.from)===owner.id && extra.nodes.some(n=>
        n.id===(incoming ? e.from : e.to) && n.boundary?.regionId===regionId && n.boundary.dir===dir)
    ).map(e=>incoming ? e.targetPin : e.sourcePin));
    const pins = owner.pins?.filter(p => p.dir === dir && !bound.has(p.id)) ?? [];
    check(pins.length <= 1, 'Ambiguous expansion pin binding');
    const pin = pins[0];
    check(pin && valid(pin.type), 'Missing typed expansion ' + dir + ' pin. Supply inputs and outputs in interactions.');
    const id = incoming ? 'items' : 'results';
    const collection = incoming && attr.binding ? JSON.parse(attr.binding) : id;
    const boundary = { regionId, dir, collection, elementType: pin.type };
    input.nodes.push({ id, type: 'object', lane: owner.lane, boundary });
    pin.side = incoming ? 'top' : 'bottom';
    input.edges.push(incoming
      ? { id: 'consume', kind: 'object', from: id, to: owner.id, targetPin: pin.id }
      : { id: 'produce', kind: 'object', from: owner.id, to: id, sourcePin: pin.id });
  }
}
