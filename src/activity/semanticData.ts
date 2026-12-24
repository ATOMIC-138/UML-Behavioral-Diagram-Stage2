import { validateConditional } from './semanticConditional';
import { validateStructuredLoop } from './semanticStructuredLoop';
import { structuredIndex } from './semanticStructured';
import { validFlow } from './semanticFlowRates';
import { actionKeys, validateAction } from './semanticActions';
import type { ProcessNode } from '../conversion/processLanguage';
import { contextIdentity } from './semanticDocument';
import type { ActivityEditorInput, ActivityLayoutMode } from './semanticIntegration';

type Row = Record<string, unknown> & {id: string};
type Region = Row & {members: string[]; pins?:Pin[]};
type Pin = Row & {dir: 'in' | 'out'};
type Node = Row & {pins?: Pin[], boundary?: {regionId: string; dir: 'in' | 'out'; collection: string; elementType: string}};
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
  const nodes = input.nodes.map(n => fields<Node>({lane: 'main', ...n},
    'type interaction usageId ref label lane pins boundary objectType state keyword joinSpec orientation continuation ' + actionKeys(n.type)));
  const edges = input.edges.map(e => {
    check(validFlow(e) && (e.rateKind === undefined || e.kind === 'object'), 'Invalid object flow rate');
    return fields<Row>({kind: 'control', ...e}, 'from to kind sourcePin targetPin label name constraint conditionId rateKind rate units');
  });
  for (const r of (input.regions ?? []) as Region[]) {
    check(r.conditional === undefined || (r.kind === 'structured' && r.loop === undefined &&
      r.conditional && typeof r.conditional === 'object'), 'Conditional requires an exclusive structured owner');
    check(r.loop === undefined || r.kind === 'structured', 'Loop requires a structured owner');
  }
  const regions = ((input.regions ?? []) as Region[]).map(r => fields(r, r.kind === 'structured' ? 'kind label members pins loop conditional' : 'kind label members mode'));
  const lanes = ((input.lanes ?? []) as Row[]).map((l, order) => ({...fields({...l, order}, 'implicit order'), name: l.name ?? ''}));
  const notes = ((input.notes ?? []) as Row[]).map(n => fields(n, 'text attachTo'));
  const ids = new Set<string>();
  for (const row of [...nodes, ...edges, ...regions, ...regions.flatMap(r=>r.pins ?? []), ...nodes.flatMap(n => n.pins ?? [])]) {
    check(valid(row.id) && !ids.has(row.id), 'Duplicate or missing ID: ' + row.id);
    ids.add(row.id);
  }
  const byId = new Map(nodes.map(n => [n.id, n]));
  for (const n of nodes) {
    check(valid(n.type), 'Missing node type');
    check(!n.pins?.length || ['action','call','send','accept','raise','acceptTime'].includes(n.type),
      'Only action nodes can own data pins');
    for (const pin of n.pins ?? []) check(validFlow(pin) && ['in','out'].includes(pin.dir), 'Invalid pin direction or flow properties');
    validateAction({...n, type:n.type});
    if (!n.boundary) continue;
    const b = n.boundary;
    check(n.type === 'object' && !n.pins?.length && ['in','out'].includes(b.dir) &&
      valid(b.collection) && valid(b.elementType) &&
      regions.some(r => r.id === b.regionId && r.kind === 'expansion'), 'Invalid expansion binding');
  }
  for (const r of regions) {
    check(['structured','interruptible','expansion'].includes(String(r.kind)), 'Unknown region kind');
    check(Array.isArray(r.members) && r.members.length && new Set(r.members).size === r.members.length &&
      r.members.every(id => (byId.has(id) && !byId.get(id)?.boundary) ||
        (r.kind==='structured' && regions.some(child=>child.id===id && ['structured','expansion'].includes(String(child.kind))))), 'Invalid region membership');
    for (const pin of r.pins ?? []) {
      check(valid(pin.name) && ['in','out'].includes(pin.dir) && validFlow(pin), 'Invalid structured pin');
    }
    if (r.kind==='structured') validateStructuredLoop(r,nodes,ids);
    validateConditional(r,nodes,ids);
    if (r.kind !== 'expansion') continue;
    check(r.members.some(id => ['action','call'].includes(String(byId.get(id)?.type))), 'Expansion requires a body action');
    check(['iterative','parallel','stream'].includes(String(r.mode)), 'Invalid expansion mode');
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
    if (e.kind !== 'object') {
      check(e.kind === 'control' && !a.boundary && !b.boundary && !e.sourcePin && !e.targetPin, 'Invalid control flow');
      continue;
    }
    const endpoint = (n: Node, peer: Node, pin: unknown, dir: string) => {
      if (n.type==='structured' && contains(n.id,peer.id)) dir = dir==='in' ? 'out' : 'in';
      if (objects.includes(String(n.type))) check(!pin, 'Object endpoints cannot use a pin');
      // PrettyAD's inline shorthand permits an unpinned action adjacent to an object.
      else if (!pin && n.type === 'action' && objects.includes(String(peer.type)) && !peer.boundary &&
        !n.pins?.some(p => p.dir === dir)) return;
      else check(n.pins?.some(p => p.id === pin && p.dir === dir), 'Expected ' + dir + ' pin on ' + n.id);
      if (n.boundary) {
        const owner = regions.find(r => r.id === n.boundary?.regionId)!;
        check(!peer.boundary && owner.members.includes(peer.id) === (n.boundary.dir !== dir),
          'Wrong side of expansion boundary');
      }
    };
    endpoint(a, b, e.sourcePin, 'out');
    endpoint(b, a, e.targetPin, 'in');
    for (const r of regions.filter(r => r.kind === 'expansion')) {
      if (r.members.includes(a.id) !== r.members.includes(b.id))
        check(a.boundary?.regionId === r.id || b.boundary?.regionId === r.id, 'Use an expansion node');
    }
  }
  return { nodes, edges, regions, lanes, notes, ...(index.length && {structured:index}) };
}

export function editData(previous: DataProjection, input: ActivityEditorInput): DataProjection {
  const graph = dataGraph(input);
  const edges = new Map(graph.edges.map(e => [e.id, e]));
  for (const edge of previous.graph.edges) {
    const current = edges.get(edge.id);
    if (!current) continue;
    for (const [owner, key] of [['from', 'sourcePin'], ['to', 'targetPin']]) {
      if (edge[key] && current[owner] === edge[owner])
        check(current[key], 'Disconnect the flow before deleting its pin');
    }
  }
  const nodes = new Map(graph.nodes.map(n => [n.id, n]));
  for (const old of previous.graph.nodes) {
    const next = nodes.get(old.id);
    if (next && old.boundary) check(next.boundary && (next.boundary.dir === old.boundary.dir ||
      !previous.graph.edges.some(e=>e.from===old.id || e.to===old.id)) &&
      next.boundary.regionId === old.boundary.regionId, 'Cannot reassign a boundary');
  }
  return { ...previous, graph };
}

export function freshData(p: DataProjection, layout: ActivityLayoutMode): ActivityEditorInput {
  const graph = dataGraph(p.graph);
  check(contextIdentity(graph) === contextIdentity(p.graph), 'Invalid data graph');
  return { ...graph, meta: { dataLayout: layout, source: { processAlgebra: p.source, context: JSON.parse(p.contextKey) } } };
}

// Local AD overlay on accepted native PA. Resolve occurrence and pin IDs once at import.
export function bindData(input: ActivityEditorInput, overlay: unknown) {
  const extra = overlay as {nodes: Node[]; edges: Row[]};
  check(Array.isArray(extra.nodes) && Array.isArray(extra.edges), 'Invalid local Activity overlay');
  const resolve = (key: unknown) => {
    const matches = [...input.nodes.filter(n => n.interaction === key || n.id === key),
      ...((input.regions ?? []) as Region[]).filter(r=>r.kind==='structured' && r.id===key)];
    check(matches.length === 1, 'Ambiguous or missing occurrence: ' + key);
    return matches[0] as Node;
  };
  input.nodes.push(...structuredClone(extra.nodes));
  const containers = (overlay as {structured?:Region[]}).structured;
  if (containers !== undefined) {
    check(Array.isArray(containers) && containers.every(r=>r.kind==='structured'), 'Invalid structured nodes');
    input.regions = [...((input.regions ?? []) as Region[]), ...structuredClone(containers)];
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
