// Recheck captured browser downloads without loading a saved drawing into the projector.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const root='docs/ghip/phase5-evidence/';
const names=[
  "scenario-a",
  "nested",
  "branch",
  "d",
  "e",
  "station-operation",
  "station-process",
  "station-event",
  "expansion-partition",
  "interruptible-partition",
  "dense",
  "handlers",
  "entry",
  "special",
  "decision-input",
  "process",
  "calls",
  "collection-ids",
  "loop-loop",
  "loop-conditional",
  "conditional-conditional",
  "conditional-expansion",
  "expansion-expansion",
  "interruptible-conditional"
];
for(const name of names){
  const snapshots=['smart','structured'].map(mode=>{
    const prefix=root+name+'-'+mode;
    const json=JSON.parse(fs.readFileSync(prefix+'.json','utf8'));
    const svg=fs.readFileSync(prefix+'.svg','utf8');
    assert.ok(!/NaN|Infinity/.test(svg));
    const ids=json.edges.map(e=>e.id);
    assert.equal(new Set(ids).size,ids.length);
    assert.equal(new Set(json.nodes.map(n=>n.id)).size,json.nodes.length);
    const drawn=Array.from(svg.matchAll(/data-edge="([^"]+)"/g),m=>m[1]);
    assert.deepEqual(drawn.sort(),ids.sort(),prefix);
    const payload=json.activitySemantic?.document ?? json.activityBranches?.graph ?? json.activityHandlers?.graph ??
      json.activityPartitions?.graph ?? json.activityData?.graph;
    assert.ok(payload,prefix);
    return payload;
  });
  assert.deepEqual(snapshots[0],snapshots[1],name);
  assert.ok(fs.statSync(root+name+'-smart.png').size>1000);
}
console.log('PASS',names.length,'paired browser exports');
