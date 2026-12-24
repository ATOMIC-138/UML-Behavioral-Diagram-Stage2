type Pin = {id:string; dir:string; type?:unknown};
type Owner = {id:string; pins?:Pin[]; type?:unknown};
type Variable = {id:string; name:string; input:string; bodyOutput:string; result:string};
type Loop = {
  setup:string[]; test:string[]; body:string[]; testedFirst:boolean;
  condition:string; decider:string; variables:Variable[];
};

export function validateStructuredLoop(r:Owner & {members:string[];loop?:unknown}, nodes:Owner[], ids:Set<string>) {
  if (r.loop === undefined) return;
  const loop = r.loop as Loop;
  const fail = (message:string):never => { throw Error('Loop Node: '+message); };
  const named = (s:unknown) => typeof s==='string' && !!s.trim();
  if (!loop || typeof loop.testedFirst!=='boolean' || !named(loop.condition) ||
      ![loop.setup,loop.test,loop.body,loop.variables].every(Array.isArray) ||
      !loop.test.length || !loop.body.length) fail('Missing condition, position, test or body');
  const members = [...loop.setup,...loop.test,...loop.body];
  const actions = nodes.filter(n=>r.members.includes(n.id));
  if (members.length!==r.members.length || new Set(members).size!==members.length ||
      members.some(id=>!actions.some(n=>n.id===id && ['action','call','send','accept','acceptTime','structured','expansion'].includes(String(n.type)))))
    fail('Each action needs exactly one role');
  const outputs = (group:string[]) => actions.filter(n=>group.includes(n.id))
    .flatMap(n=>n.pins ?? []).filter(p=>p.dir==='out');
  const decider = outputs(loop.test).find(p=>p.id===loop.decider);
  if (!decider || String(decider.type).toLowerCase()!=='boolean') fail('Expected a Boolean test output');
  const used = new Set<string>();
  for (const v of loop.variables) {
    if (!v || !named(v.id) || ids.has(v.id) || !named(v.name)) fail('Invalid loop variable');
    ids.add(v.id);
    const input = r.pins?.find(p=>p.id===v.input && p.dir==='in');
    const result = r.pins?.find(p=>p.id===v.result && p.dir==='out');
    const update = outputs(loop.body).find(p=>p.id===v.bodyOutput);
    if (!input || !result || !update || !named(input.type) ||
        input.type!==result.type || input.type!==update.type) fail('Missing or incompatible variable pins');
    for (const pin of [v.input,v.bodyOutput,v.result]) {
      if (used.has(pin)) fail('Reused variable pin');
      used.add(pin);
    }
  }
}
