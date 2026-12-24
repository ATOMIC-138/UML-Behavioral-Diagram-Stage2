import type { BranchProjection } from './semanticBranches';

type Graph = BranchProjection['graph'];

// The PA builder records inner groups before enclosing ones. An action inside
// a nested alt/fork is not an interchangeable member of its enclosing par.
function owners(graph: Graph) {
  const owner = new Map<string, string>();
  for (const group of graph.branches) {
    for (const operand of group.operands) for (const id of operand.members) {
      if (!owner.has(id)) owner.set(id, group.kind === 'par' ? group.head : '');
    }
  }
  return owner;
}

export function remapMembers(graph: Graph, changes: ReadonlyMap<string, string>) {
  const result = structuredClone(graph);
  const resolve = (id: string) => changes.get(id) ?? id;
  for (const edge of result.edges) {
    edge.from = resolve(edge.from);
    edge.to = resolve(edge.to);
  }
  for (const group of result.branches) for (const operand of group.operands) {
    operand.members = operand.members.map(resolve);
    operand.exits = operand.exits.map(resolve);
    if (operand.entry) operand.entry = resolve(operand.entry);
  }
  return result;
}

// Validate against the trusted PA (or last accepted revision), never the
// submitted group kind, terminal flags, labels or graphical positions.
export function parallelChanges(base: Graph, next: Graph) {
  const owner = owners(base);
  const actions = new Set(base.nodes.filter(n => n.kind === 'action').map(n => n.id));
  const changes = new Map<string, string>();
  for (const group of base.branches) {
    if (group.kind !== 'par') continue;
    const candidate = next.branches.find(g => g.head === group.head);
    for (const operand of group.operands) {
      const after = candidate?.operands.find(o => o.id === operand.id);
      if (!after || operand.members.length !== after.members.length) throw Error('Invalid parallel operand.');
      operand.members.forEach((id, i) => {
        const replacement = after.members[i];
        if (id === replacement || owner.get(id) !== group.head) return;
        if (!actions.has(id) || !actions.has(replacement) || owner.get(replacement) !== group.head)
          throw Error('Invalid parallel member.');
        changes.set(id, replacement);
      });
    }
  }
  if (new Set(changes.values()).size !== changes.size || [...changes.values()].some(id => !changes.has(id)))
    throw Error('Parallel members must occur exactly once.');
  return changes;
}

export function exchangeMembers(graph: Graph, head: string, first: string, second: string) {
  const group = graph.branches.find(g => g.kind === 'par' && g.head === head);
  const member = (id: string) => group?.operands.find(o => o.members.includes(id));
  const owner = owners(graph);
  if (!group || owner.get(first) !== head || owner.get(second) !== head || member(first) === member(second) ||
      ![first,second].every(id => graph.nodes.some(n => n.id === id && n.kind === 'action'))) {
    throw Error('Select actions from two different operands of the same par.');
  }
  return remapMembers(graph, new Map([[first,second],[second,first]]));
}
