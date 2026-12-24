type Pin = {id:string; dir:string; type?:unknown};
type Owner = {id:string; pins?:Pin[]; type?:unknown};
type Clause = {
  id:string; test:string[]; body:string[]; condition:string; decider:string;
  bindings:{bodyOutput:string; result:string}[];
  predecessors?:string[];
};

function requireValid(ok:unknown, reason:string):asserts ok {
  if (!ok) throw Error('Conditional Node: '+reason);
}

export function validateConditional(r:Owner & {members:string[]; conditional?:unknown}, nodes:Owner[], ids:Set<string>) {
  if (r.conditional === undefined) return;
  const {clauses} = r.conditional as {clauses:Clause[]};
  requireValid(Array.isArray(clauses) && clauses.length, 'Missing clauses');
  const actions = new Map(nodes.filter(n=>r.members.includes(n.id) &&
    ['action','call','send','accept','acceptTime','structured','expansion'].includes(String(n.type))).map(n=>[n.id,n]));
  const remaining = new Set(r.members);
  const named = (s:unknown) => typeof s==='string' && !!s.trim();
  const outputs = (group:string[]) => {
    requireValid(Array.isArray(group) && group.length, 'Missing test or body');
    return group.flatMap(id=>{
      const action = actions.get(id);
      requireValid(action && remaining.delete(id), 'Unknown or repeated member '+id);
      return (action.pins ?? []).filter(p=>p.dir==='out');
    });
  };
  const results = (r.pins ?? []).filter(p=>p.dir==='out');
  const dependencies = new Map<string,string[]>();
  for (const c of clauses) {
    requireValid(c && named(c.id) && !ids.has(c.id), 'Missing or duplicate clause ID');
    ids.add(c.id);
    const deps = c.predecessors ?? [];
    requireValid(Array.isArray(deps) && new Set(deps).size===deps.length, 'Invalid predecessors');
    dependencies.set(c.id,deps);
    const test = outputs(c.test), body = outputs(c.body);
    requireValid(named(c.condition) && test.some(p=>p.id===c.decider && String(p.type).toLowerCase()==='boolean'),
      'Expected a condition and Boolean test output');
    requireValid(Array.isArray(c.bindings) && c.bindings.length===results.length, 'Bind every result in each clause');
    const used = new Set<string>();
    for (const {bodyOutput,result} of c.bindings) {
      const pin = results.find(p=>p.id===result);
      requireValid(pin && named(pin.type) && body.some(p=>p.id===bodyOutput && p.type===pin.type),
        'Missing or incompatible body output or result');
      requireValid(!used.has(result) && !used.has(bodyOutput), 'Duplicate binding');
      used.add(result);
      used.add(bodyOutput);
    }
  }
  requireValid(!remaining.size, 'Unassigned member');
  const visiting = new Set<string>();
  function visit(id:string) {
    const deps = dependencies.get(id);
    requireValid(deps && !visiting.has(id), 'Missing or cyclic predecessor');
    visiting.add(id);
    deps.forEach(visit);
    visiting.delete(id);
    dependencies.set(id,[]);
  }
  dependencies.forEach((_,id)=>visit(id));
}
