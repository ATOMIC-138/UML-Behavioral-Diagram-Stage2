type Node = {id:string; kind:string; combinedForkId?:string};
type Flow = {from:string; to:string; guard?:string; name?:string; constraint?:string};

// The bridge stays in the semantic graph. Only an unannotated one-to-one
// connection may disappear from the drawing.
export function validateCombined(nodes: Node[], edges: Flow[]) {
  for (const join of nodes) {
    if (join.combinedForkId === undefined) continue;
    const fork = nodes.find(n => n.id === join.combinedForkId);
    const links = edges.filter(e => e.from === join.id);
    if (join.kind !== 'join' || fork?.kind !== 'fork' ||
        links.length !== 1 || links[0].to !== fork.id ||
        links[0].guard || links[0].name || links[0].constraint ||
        edges.filter(e => e.to === fork.id).length !== 1 ||
        edges.filter(e => e.to === join.id).length < 2 ||
        edges.filter(e => e.from === fork.id).length < 2) {
      throw Error('Invalid combined join/fork binding.');
    }
  }
}
