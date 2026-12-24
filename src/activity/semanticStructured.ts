type Container = {id:string; kind?:unknown; label?:unknown; members:string[]};
type Link = {id:string; from?:unknown; to?:unknown; kind?:unknown};

// Direct ownership is stored in members. Rebuild the index from identities only.
export function structuredIndex(regions:Container[], edges:Link[], boundaries:[string,string][] = []) {
  const groups = regions.filter(r=>r.kind==='structured');
  const owners = new Map<string,string>(boundaries);
  for (const r of regions.filter(r=>r.kind==='structured' || r.kind==='expansion')) {
    if (r.kind==='structured' && (typeof r.label !== 'string' || !r.label.trim())) throw Error('Structured node requires a name');
    for (const id of r.members) {
      if (owners.has(id)) throw Error('Multiple structured parents');
      owners.set(id,r.id);
    }
  }
  function contains(owner:string, id:string) {
    const seen = new Set<string>();
    for (let p=owners.get(id); p; p=owners.get(p)) {
      if (seen.has(p)) throw Error('Cyclic structured containment');
      seen.add(p);
    }
    return seen.has(owner);
  }
  for (const r of regions) contains(r.id,r.id);
  const index = groups.map(r=>{
    const parent = owners.get(r.id);
    contains(r.id,r.id);
    const internal:string[] = [], external:string[] = [];
    for (const edge of edges) {
      const from = String(edge.from), to = String(edge.to);
      const a = contains(r.id,from), b = contains(r.id,to);
      if (a && b || from===r.id && b || to===r.id && a) internal.push(edge.id);
      else if (from===r.id || to===r.id || a!==b) {
        if (edge.kind==='object' && a!==b) throw Error('Use a structured boundary pin');
        external.push(edge.id);
      }
    }
    return {id:r.id, parent:parent ?? null, internal, external};
  });
  return {index,contains};
}
