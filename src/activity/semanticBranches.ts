import { splitProcessEquations, checkProcessDocument } from '../conversion/processDocument';
import { validateLoop } from './semanticLoop';
import { validateCombined } from './semanticCombined';
import { exchangeMembers, parallelChanges, remapMembers } from './semanticParallel';
import { contextIdentity, isProbability } from './semanticDocument';
import { readDecisionInputBehavior } from './semanticDecisionInput';
import type { ActivityEditorInput, ActivityProjectionEngine, ActivityLayoutMode } from './semanticIntegration';

interface BranchGroup {
  kind: 'alt' | 'par' | 'fork' | 'loop';
  head: string;
  tail?: string;
  operands: { id: string; entry: string | null; members: string[]; exits: string[] }[];
}

export interface BranchProjection {
  path: 'branches';
  source: string;
  contextKey: string;
  // Immutable source operands. Edited targets and parallel membership live in graph.
  strictSequences?: unknown;
  graph: ReturnType<typeof branchGraph>;
}

function text(value: unknown) {
  if (value == null || value === '') return undefined;
  if (typeof value !== 'string' || !value.trim()) throw Error('Invalid branch text.');
  return value;
}

const byId = (a: {id: string}, b: {id: string}) => a.id.localeCompare(b.id);
const kinds = new Set(['initial', 'action', 'connector', 'decision', 'merge', 'fork', 'join', 'flowFinal', 'activityFinal']);

export function supportsBranches(input: ActivityEditorInput) {
  return Array.isArray(input.branchGroups) && input.branchGroups.length > 0 &&
    ![input.notes, input.regions].some(items => Array.isArray(items) && items.length) &&
    !(Array.isArray(input.lanes) && input.lanes.some(lane => !lane.implicit)) &&
    input.nodes.every(n => kinds.has(String(n.type)) && !(Array.isArray(n.pins) && n.pins.length)) &&
    input.edges.every(e => e.kind === 'control');
}

// Extract identities and behavior, never editor coordinates or routing points.
export function branchGraph(input: ActivityEditorInput, groups: BranchGroup[]) {
  if (!supportsBranches({ ...input, branchGroups: groups })) throw Error('Unsupported branch structure.');
  const edges = input.edges.map(e => {
    if (typeof e.from !== 'string' || typeof e.to !== 'string' || e.sourcePin || e.targetPin) throw Error('Invalid control flow.');
    if (e.probability !== undefined && !isProbability(e.probability)) throw Error('Invalid branch probability.');
    return { id: e.id, from: e.from, to: e.to, guard: text(e.label), name: text(e.name),
      ...(e.loopBounds !== undefined && {loopBounds: structuredClone(e.loopBounds)}), constraint: text(e.constraint), weight: text(e.weight), probability: e.probability };
  }).sort(byId);
  // Inner C / © exits are consumed by the enclosing sequence. Only the
  // outermost open exit may be represented by a shared connector.
  const connectors = input.nodes.filter(n => n.type === 'connector');
  if (connectors.length > 1 || connectors.some(n => n.label !== 'C' || n.continuation === false ||
    !edges.some(e => e.to === n.id) || edges.some(e => e.from === n.id))) {
    throw Error('Invalid exposed continuation.');
  }
  const nodes = input.nodes.map(n => {
    const kind = String(n.type);
    if ((kind === 'flowFinal' || kind === 'activityFinal') && edges.some(e => e.from === n.id)) {
      throw Error('A terminal path cannot continue.');
    }
    if (n.combinedForkId !== undefined && (typeof n.combinedForkId !== 'string' || !n.combinedForkId))
      throw Error('Invalid combined fork ID.');
    return { id: n.id, kind, ...(n.combinedForkId && { combinedForkId: n.combinedForkId }), label: n.label, interaction: n.interaction, joinSpec: text(n.joinSpec),
      decisionInputBehavior: readDecisionInputBehavior(kind, n.decisionInputBehavior),
      incoming: kind === 'join' ? edges.filter(e => e.to === n.id).map(e => e.id) : undefined };
  }).sort(byId);
  validateCombined(nodes, edges);
  const branches = groups.map(group => {
    const outgoing = edges.filter(e => e.from === group.head);
    if (group.kind === 'alt' && outgoing.some(e => e.guard && !/^\[.+\]$/.test(e.guard))) {
      throw Error('A guard must be a bracketed condition.');
    }
    if (outgoing.filter(e => e.guard?.slice(1, -1).trim().toLowerCase() === 'else').length > 1) throw Error('Duplicate else guard.');
    const available = new Set(outgoing);
    const operands = group.operands.map(({ id, entry, members, exits }) => {
      const edge = [...available].find(e => entry ? e.to === entry : !group.operands.some(p => p.entry === e.to));
      if (!edge) throw Error('Missing branch entry.');
      available.delete(edge);
      const exitIds = entry ? edges.filter(e => exits.includes(e.from) && !members.includes(e.to)).map(e => e.id) : [edge.id];
      return { id, entry, members, exits, entryEdgeId: edge.id, exitIds };
    });
    if (group.kind === 'loop') validateLoop(group.head, group.tail, operands, edges);
    if (available.size) throw Error('Unexpected branch entry.');
    return { kind: group.kind, head: group.head, tail: group.tail, operands };
  });
  return { nodes, edges, branches };
}

type Graph = ReturnType<typeof branchGraph>;

// A par owns a synchronization structure. Only alt and explicit fork allow
// existing entry flows to exchange targets within their own group.
function targetGroup(graph: Graph, head: string) {
  return graph.branches.find(g => g.head === head && (g.kind === 'alt' || g.kind === 'fork'));
}

// Compare against a known graph so a saved file cannot invent a continuation.
export function validateBranchChange(base: Graph, next: Graph) {
  const changes = parallelChanges(base, next);
  const expected = remapMembers(base, changes);
  for (const node of expected.nodes) {
    const edited = next.nodes.find(n => n.id === node.id);
    if (node.kind === 'action' && typeof edited?.label === 'string') node.label = edited.label;
    if (node.kind === 'join') {
      node.joinSpec = edited?.joinSpec;
      if (edited?.combinedForkId !== undefined) node.combinedForkId = edited.combinedForkId;
      else delete node.combinedForkId;
    }
    if (node.kind === 'decision') node.decisionInputBehavior = readDecisionInputBehavior(node.kind, edited?.decisionInputBehavior);
  }
  for (const edge of expected.edges) {
    const changed = next.edges.find(e => e.id === edge.id);
    if (!changed) throw Error('Missing control flow.');
    edge.name = changed.name;
    edge.constraint = changed.constraint;
    if (changed.loopBounds !== undefined) {
      if (!base.branches.some(g=>g.kind==='loop' && g.operands[0].entryEdgeId===edge.id)) throw Error('Unexpected bounds');
      edge.loopBounds = changed.loopBounds;
    }
    edge.weight = changed.weight;
    edge.probability = changed.probability;
    edge.guard = changed.guard;
    // Carry annotations by flow ID; editing them belongs to the annotation inspector.
    if (edge.from !== changed.from || edge.to === changed.to) continue;
    const group = targetGroup(expected, edge.from);
    if (!group || !base.edges.some(e => e.from === edge.from && e.to === changed.to)) {
      throw Error('Targets must belong to the same decision or explicit fork.');
    }
    edge.to = changed.to;
  }
  for (const group of expected.branches) {
    // A bypass goes to the enclosing continuation, without an entry node.
    const destinations = (graph: Graph) => graph.edges.filter(e => e.from === group.head).map(e => e.to).sort();
    if (group.kind === 'alt' && contextIdentity(destinations(base)) !== contextIdentity(destinations(expected)))
      throw Error('A branch cannot lose its entry.');
    const bypass = expected.edges.filter(e => e.from === group.head && !group.operands.some(o => o.entry === e.to)).sort(byId);
    for (const operand of group.operands) {
      if (!operand.entry) {
        const flow = bypass.shift();
        if (!flow) throw Error('Missing bypass.');
        operand.entryEdgeId = flow.id;
        operand.exitIds = [flow.id];
        continue;
      }
      const entry = expected.edges.find(e => e.from === group.head && e.to === operand.entry);
      if (!entry) throw Error('A branch cannot lose its entry.');
      operand.entryEdgeId = entry.id;
    }
  }
  for (const group of expected.branches) {
    if (group.kind === 'loop') validateLoop(group.head, group.tail, group.operands, expected.edges);
  }
  validateCombined(expected.nodes, expected.edges);
  if (contextIdentity(expected) !== contextIdentity(next)) throw Error('Invalid branch topology or terminal flow.');
  return changes;
}

export function editBranches(projection: BranchProjection, drawing: ActivityEditorInput,
  exchange?: { head:string; first:string; second:string }): BranchProjection {
  const graph = branchGraph(drawing, projection.graph.branches);
  validateBranchChange(projection.graph, graph);
  if (exchange) {
    const next = exchangeMembers(graph, exchange.head, exchange.first, exchange.second);
    validateBranchChange(graph, next);
    return { ...projection, graph:next };
  }
  return { ...projection, graph };
}

export function freshBranches(projection: BranchProjection, layout: ActivityLayoutMode, engine: ActivityProjectionEngine) {
  const computations = new Map<string, string>();
  for (const node of projection.graph.nodes) {
    const behavior = readDecisionInputBehavior(node.kind, node.decisionInputBehavior);
    if (behavior !== undefined) computations.set(node.id, behavior);
  }
  const context = JSON.parse(projection.contextKey);
  const equations = splitProcessEquations(projection.source);
  let source = projection.source;
  if (equations.length) {
    const { ast } = checkProcessDocument(source, 'AD', { definitions: context.definitions });
    const entry = ast && equations.find(eq => eq.start <= ast.span.start.offset && eq.start + eq.body.length >= ast.span.end.offset);
    if (!entry) throw Error('Missing branch entry equation');
    source = entry.body;
  }
  let input = engine.fromProcessAlgebra(source, context, layout, undefined, computations);
  if (projection.strictSequences !== undefined &&
    contextIdentity(projection.strictSequences) !== contextIdentity(input.strictSequences))
    throw Error('Invalid strict sequence source binding.');
  const base = branchGraph(input, input.branchGroups as BranchGroup[]);
  const changes = validateBranchChange(base, projection.graph);
  if (changes.size) input = engine.fromProcessAlgebra(source, context, layout, changes, computations);
  if (equations.length) input.meta = { ...input.meta, source: { processAlgebra: projection.source, context } };
  for (const n of input.nodes) {
    if (n.type === 'action') n.label = projection.graph.nodes.find(node => node.id === n.id)?.label;
    if (n.type === 'join') {
      const join = projection.graph.nodes.find(node => node.id === n.id);
      n.joinSpec = join?.joinSpec;
      if (join?.combinedForkId) n.combinedForkId = join.combinedForkId;
    }
  }
  // Follow the route to the desired target. The edge ID and guard travel together.
  const fields = projection.graph.edges;
  for (const e of input.edges) {
    const original = base.edges.find(item => item.id === e.id)!;
    const group = targetGroup(base, original.from);
    const slot = group?.operands.find(o => o.entryEdgeId === original.id);
    const id = slot ? projection.graph.branches.find(g => g.head === original.from)!
      .operands.find(o => o.id === slot.id)!.entryEdgeId : original.id;
    const updated = fields.find(item => item.id === id)!;
    if (updated.weight !== undefined) e.weight = updated.weight;
    if (updated.probability !== undefined) e.probability = updated.probability;
    if (updated.loopBounds !== undefined) e.loopBounds = structuredClone(updated.loopBounds);
    Object.assign(e, { id: updated.id, name: updated.name, label: updated.guard, constraint: updated.constraint });
  }
  return input;
}
