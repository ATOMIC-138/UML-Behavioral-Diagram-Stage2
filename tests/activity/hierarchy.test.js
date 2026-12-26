/**
 * Group I&P subactivity hierarchy tests, ported from julie0128ni/activity_diagram_IP
 * (tests/hierarchy.test.js @ 16ab261) and run against the unified Q&T engine
 * (public/activity-lib/hierarchy.js + model.js).
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { loadActivityLib } from './loadActivityLib.js';

const H = loadActivityLib('hierarchy.js');
const M = loadActivityLib('model.js');
function graph(names,links,types={}){return {meta:{},lanes:[{id:'L',name:'L',order:0,width:300}],nodes:names.map((id,i)=>({id,label:id,lane:'L',type:types[id]||'action',x:100,y:80+i*100,width:70,height:35})),edges:links.map(([from,to,type],i)=>({id:'e'+i,from,to,type,waypoints:[]}))};}
const chain=()=>graph(['A','B','C','D','E'],[['A','B'],['B','C'],['C','D'],['D','E']]);
test('maximal sequence and reversible draft',()=>{const d=chain(),h=H.create(d,'B');assert.deepEqual(h.memberNodes,['B','C','D','E']);let ids=h.memberNodes.slice(0,-1);assert.equal(H.candidates(d,h,ids).E,'addable');assert.equal(H.candidates(d,h,ids).D,'removable');assert.equal(h.memberNodes.length,4);H.accept(d,h,ids);assert.equal(h.memberNodes.length,3);H.accept(d,h,['C','D']);assert.equal(h.entryNode,'C');assert.equal(H.candidates(d,h,h.memberNodes).B,'addable');});
test('side entry stops maximal region',()=>{const d=graph(['A','B','C','D','X'],[['A','B'],['B','C'],['C','D'],['X','C']]);assert.deepEqual(H.maximal(d,'B'),['B']);});
test('an action can create a single-node region when downstream control has a side entry',()=>{
 const d=graph(['A','B','X'],[['A','B'],['X','B']]);
 const h=H.create(d,'A');
 assert.equal(h.entryNode,'A');
 assert.deepEqual(h.memberNodes,['A']);
 assert.deepEqual(h.geometry,{x:88,y:68,width:94,height:59});
});
test('a join entry excludes a loop input when another control input is external',()=>{
 const d=graph(['J','A','B','D','X'],[['J','A'],['A','B'],['B','J'],['J','D'],['X','J']],{J:'join'});
 const h=H.create(d,'J');
 assert.equal(h.entryNode,'J');
 assert.deepEqual(h.memberNodes,['J','A','D']);
});
test('nested equal regions and parent constraints',()=>{const d=chain(),h=H.create(d,'B'),c=H.create(d,null,'nested',h.id);assert.equal(c.parentId,h.id);assert.deepEqual(c.memberNodes,h.memberNodes);assert.equal(H.proposal(d,c,['A',...c.memberNodes]).ok,false);assert.equal(H.proposal(d,h,['B','C']).ok,false);const outer=H.create(d,null,'enclosing',h.id);assert.equal(h.parentId,outer.id);assert.equal(H.get(d,c.id).parentId,h.id);});
test('removing a boundary keeps the graph and reparents its nested regions',()=>{
 const d=chain(),outer=H.create(d,'A'),middle=H.create(d,'B'),inner=H.create(d,'C');
 const nodes=structuredClone(d.nodes),edges=structuredClone(d.edges);
 H.remove(d,middle.id);
 assert.deepEqual(outer.childIds,[inner.id]);
 assert.equal(inner.parentId,outer.id);
 H.remove(d,outer.id);
 assert.equal(inner.parentId,null);
 assert.deepEqual(d.hierarchies,[inner]);
 assert.deepEqual(d.nodes,nodes);
 assert.deepEqual(d.edges,edges);
});
test('decision and merge',()=>{const d=graph(['A','Q','B','C','M','D'],[['A','Q'],['Q','B'],['Q','C'],['B','M'],['C','M'],['M','D']],{Q:'decision',M:'merge'});assert.equal(H.create(d,'A').memberNodes.length,6);assert.deepEqual(H.maximal(d,'B',H.list(d)[0].id),['B']);});
test('fork and join; no absorption of external join',()=>{const d=graph(['F','B','C','J','D'],[['F','B'],['F','C'],['B','J'],['C','J'],['J','D']],{F:'fork',J:'join'});assert.deepEqual(H.maximal(d,'B'),['B']);const h=H.create(d,'F');assert.equal(h.memberNodes.length,5);assert.equal(H.proposal(d,h,['B','C','J','D']).ok,false);});
test('ForkNode and JoinNode imports retain the parallel boundary rules', () => {
 const input = graph(['F','B','C','J','D'], [['F','B'],['F','C'],['B','J'],['C','J'],['J','D']], { F:'ForkNode', J:'JoinNode' });
 const { doc } = M.prepare(input);
 assert.deepEqual(doc.nodes.filter(n => n.id === 'F' || n.id === 'J').map(n => n.type), ['fork','join']);
 const region = H.create(doc, 'F');
 assert.deepEqual([...region.memberNodes].sort(), ['B','C','D','F','J']);
 assert.equal(H.candidates(doc, region, ['F','B','C']).C, 'fixed');
 assert.throws(() => H.accept(doc, region, ['F','B']), /Fork F.*join J/);
 assert.deepEqual([...region.memberNodes].sort(), ['B','C','D','F','J']);
});
test('object flow boundaries and persistence',()=>{const d=graph(['A','B','X','Y'],[['A','B'],['X','B','objectFlow'],['B','Y','objectFlow']],{X:'object',Y:'object'});const h=H.create(d,'A');H.accept(d,h,['A','B']);assert.equal(h.boundaryObjectFlows.length,2);assert.equal(h.interface.inputs[0].from,'X');const restored=M.normalize(M.serialize(d)).doc;assert.deepEqual(restored.hierarchies,d.hierarchies);assert.equal(restored.nodes.find(n=>n.id==='X').type,'object');});

test('sequence edits recalculate both ends and restore the original entry',()=>{
 const d=chain(),h=H.create(d,'B');
 let ids=['B','C','D','E'];
 for(const [removed,tail] of [['E','D'],['D','C']]){
  assert.equal(H.candidates(d,h,ids)[removed],'removable');
  ids=ids.filter(id=>id!==removed);
  assert.equal(H.candidates(d,h,ids)[tail],'removable');
  assert.equal(H.candidates(d,h,ids)[removed],'addable');
 }
 for(const id of ['D','E']){
  assert.equal(H.candidates(d,h,ids)[id],'addable');
  ids.push(id);
 }
 for(const [removed,root] of [['B','C'],['C','D']]){
  ids=ids.filter(id=>id!==removed);
  assert.equal(H.proposal(d,h,ids).root,root);
  assert.equal(H.candidates(d,h,ids)[removed],'addable');
 }
 for(const [id,root] of [['C','C'],['B','B']]){
  assert.equal(H.candidates(d,h,ids)[id],'addable');
  ids.push(id);
  assert.equal(H.proposal(d,h,ids).root,root);
 }
 assert.deepEqual(ids.sort(),h.memberNodes);
 assert.equal(H.proposal(d,h,[]).ok,false);
});

test('synchronized branches cannot start on opposite sides of an included fork boundary',()=>{
 const d=graph(['F','B','C','J','D','X'],[['F','B'],['F','C'],['B','J'],['C','J'],['J','D'],['X','C']],{F:'fork',J:'join'});
 assert.match(H.validate(d,['F','B'],'F').message,/Fork F.*join J/);
 assert.deepEqual(H.maximal(d,'F'),['F']);
 assert.deepEqual(H.create(d,'F').memberNodes,['F']);
 assert.deepEqual(H.maximal(d,'B'),['B']);
 const complete=graph(['F','B','C','J','D'],d.edges.slice(0,5).map(e=>[e.from,e.to]),{F:'fork',J:'join'});
 assert.equal(H.validate(complete,['F','B','C'],'F').ok,true);
 const h=H.create(complete,'F');
 assert.equal(H.candidates(complete,h,h.memberNodes).F,'fixed');
 assert.match(H.proposal(complete,h,['B','C','J','D']).message,/independent entry branches/);
});

test('fork branches without a common join can retain multiple exits; alternatives remain valid',()=>{
 for(const type of ['fork','decision']){
  const d=graph(['S','B','C','X','Y'],[['S','B'],['S','C'],['B','X'],['C','Y']],{S:type});
  assert.equal(H.validate(d,['S','B'],'S').ok,true);
  const h=H.create(d,'S');
  assert.match(H.proposal(d,h,['B','C','X','Y']).message,/independent entry branches/);
  H.accept(d,h,['S','B','C']);
  assert.deepEqual(h.interface.outputs.map(e=>[e.id,e.from,e.to]),[['e2','B','X'],['e3','C','Y']]);
 }
});

test('cycles terminate and the maximal subset is independent of edge ordering',()=>{
 const d=graph(['A','B','C','D','X'],[['A','B'],['B','C'],['C','B'],['C','D'],['X','D']]);
 assert.deepEqual(H.maximal(d,'B').sort(),['B','C']);
 d.edges.reverse();
 assert.deepEqual(H.maximal(d,'B').sort(),['B','C']);
});

test('siblings cannot partially overlap and an accepted expansion adopts complete siblings',()=>{
 const d=chain();
 const base=H.create(d,'B');
 H.accept(d,base,['B','C']);
 const sibling=H.create(d,'D');
 const nested=H.create(d,null,'nested',sibling.id);
 assert.match(H.proposal(d,base,['B','C','D']).message,/partially overlap/);
 H.accept(d,base,['B','C','D','E']);
 assert.equal(sibling.parentId,base.id);
 assert.equal(nested.parentId,sibling.id);
 assert.deepEqual(base.childIds,[sibling.id]);
});

test('failed acceptance and a discarded proposal leave the whole document intact',()=>{
 const d=chain(),h=H.create(d,'A'),before=structuredClone(d);
 assert.equal(H.proposal(d,h,['B','C']).root,'B');
 assert.throws(()=>H.accept(d,h,['B','D']),/independent entry branches/);
 assert.deepEqual(d,before);
 H.accept(d,h,['B','C']);
 assert.equal(h.entryNode,'B');
 assert.deepEqual(h.interface.inputs.map(e=>e.id),['e0']);
 assert.deepEqual(h.interface.outputs.map(e=>e.id),['e2']);
 assert.equal(d.meta.processAlgebraSynchronized,false);
});

test('nested serialization and the conversion interface preserve mixed flow fields',()=>{
 // As in the editor, the document is normalised (edge kinds made canonical) before hierarchies are built.
 const d=M.prepare(graph(['A','B','C','X','Y','Z'],[['A','B'],['B','C'],['X','B','objectFlow'],['B','Y','objectFlow'],['B','Z','objectFlow']])).doc;
 const parent=H.create(d,'A'),middle=H.create(d,null,'nested',parent.id),inner=H.create(d,null,'nested',middle.id);
 H.accept(d,inner,['B']);
 assert.deepEqual(inner.interface.inputs.map(e=>[e.id,e.type,e.from,e.to]),[['e0','control','A','B'],['e2','object','X','B']]);
 assert.deepEqual(inner.interface.outputs.map(e=>[e.id,e.type,e.from,e.to]),[['e1','control','B','C'],['e3','object','B','Y'],['e4','object','B','Z']]);
 const reopened=M.normalize(M.serialize(d)).doc;
 assert.deepEqual(reopened.hierarchies,d.hierarchies);
 assert.deepEqual(reopened.hierarchies.map(h=>h.parentId),[null,parent.id,middle.id]);
 const data=H.conversionData(reopened);
 assert.deepEqual(data.hierarchies,reopened.hierarchies);
 assert.equal(data.processAlgebraSynchronized,false);
 data.hierarchies[0].memberNodes.length=0;
 assert.ok(reopened.hierarchies[0].memberNodes.length);
});


test('conversionData resolves native region endpoints and detaches nested members and pins', () => {
 const input = graph(['A','B','C','X'], [
  ['A','B'], ['B','C'], ['X','unit','objectFlow'], ['producer','X','objectFlow']
 ], {X:'object'});
 input.regions = [
  {id:'unit', kind:'structured', members:['nested'], pins:[{id:'in', dir:'in', type:'Order'}]},
  {id:'nested', kind:'structured', members:['B','C']},
  {id:'producer', kind:'structured', members:['A'], pins:[{id:'out', dir:'out', type:'Order'}]}
 ];
 input.edges[2].targetPin = 'in';
 input.edges[3].sourcePin = 'out';
 const {doc, warnings} = M.prepare(input);
 assert.deepEqual(warnings, []);
 const h = H.create(doc,'X');
 assert.equal(H.validateDocument(doc).ok, true);
 const before = structuredClone(doc);
 const data = H.conversionData(doc);
 const ports = H.get(data,h.id).interface;
 assert.deepEqual(ports.inputs.map(e=>[e.id,e.from,e.type]), [['e3','producer','object']]);
 assert.deepEqual(ports.outputs.map(e=>[e.id,e.to,e.type]), [['e2','unit','object']]);
 assert.deepEqual(data.edges, doc.edges);
 assert.deepEqual(data.regions, doc.regions);
 const byId = new Map(data.regions.map(r=>[r.id,r]));
 const source = byId.get(ports.inputs[0].from);
 const target = byId.get(ports.outputs[0].to);
 assert.equal(source.pins[0].id, data.edges[3].sourcePin);
 assert.equal(target.pins[0].id, data.edges[2].targetPin);
 assert.deepEqual(byId.get(target.members[0]).members, ['B','C']);
 target.pins[0].type = 'Changed';
 byId.get('nested').members.pop();
 assert.deepEqual(doc, before);
});

test('conversionData preserves the existing shape without native regions', () => {
 const doc = chain();
 H.create(doc,'A');
 doc.meta.processAlgebraSynchronized = true;
 const expected = {nodes: doc.nodes, edges: doc.edges, hierarchies: doc.hierarchies, processAlgebraSynchronized: true};
 assert.deepEqual(H.conversionData(doc), expected);
 doc.regions = [];
 assert.deepEqual(H.conversionData(doc), expected);
});

test('saved hierarchy validation rejects malformed forests beyond individual regions',()=>{
 const make=(id,memberNodes,parentId=null)=>({id,entryNode:memberNodes[0],memberNodes,parentId});
 const cases=[
  {hierarchies:[make('p',['B'],'q'),make('q',['B'],'p')],reason:/cycle/i},
  {hierarchies:[make('p',['B']),make('p',['C'])],reason:/duplicate/i},
  {hierarchies:[make('p',['B'],'missing')],reason:/parent/i},
  {hierarchies:[make('p',['B','C']),make('q',['C','D'])],reason:/overlap/i},
  {hierarchies:[make('p',['B','C']),make('q',['C'])],reason:/overlap/i},
  {hierarchies:[make('p',['B','B'])],reason:/duplicate/i},
  {hierarchies:[make('p',['missing'])],reason:/valid entry/i},
  {hierarchies:[null],reason:/record/i},
 ];
 for(const {hierarchies,reason} of cases){
  const doc={...chain(),hierarchies};
  const before=structuredClone(doc);
  const result=H.validateDocument(doc);
  assert.equal(result.ok,false);
  assert.match(result.message,reason);
  assert.deepEqual(doc,before);
 }
 const doc={...chain(),hierarchies:[make('p',['B','C']),make('q',['B','C'],'p')]};
 assert.equal(H.validateDocument(doc).ok,true);
});

test('an Action with distinct control inputs from the same Fork cannot mix internal and external inputs',()=>{
 const d=graph(['F','B','C','A','D','X'],[['F','B'],['F','C'],['B','A'],['C','A'],['A','F'],['A','D'],['X','C']],{F:'fork'});
 assert.match(H.validate(d,['A','F','B','D'],'A').message,/synchroniz/i);
 assert.deepEqual(H.maximal(d,'A'),['A','F','D']);
 d.edges.pop();
 const full=H.create(d,'F');
 assert.equal(full.memberNodes.length,5);
});

test('a shared downstream Join is identified by distinct input edges, not shared reachability after a Merge',()=>{
 const d=graph(['F','B','C','M','J','X'],[['F','B'],['F','C'],['B','M'],['C','M'],['M','J'],['X','J']],{F:'fork',M:'merge',J:'join'});
 assert.equal(H.validate(d,['F','B'],'F').ok,true);
});

// Integration note: the unified Q&T engine has its own canonical node kinds
// (AcceptEventAction -> accept, SendSignalAction -> send, FlowFinal -> flowFinal);
// structured nodes are regions and exception handlers are edge kinds there.
// The two IP tests about IP-only type names are restated against those kinds.
test('UML node type spellings are canonicalised by the Q&T engine and survive hierarchy save/reopen',()=>{
 const d=graph(['A','S','F'],[['A','S'],['S','F']],{A:'AcceptEventAction',S:'SendSignalAction',F:'FlowFinal'});
 const first=M.prepare(d).doc;
 H.create(first,'A');
 const expected=['accept','send','flowFinal'];
 assert.deepEqual(first.nodes.map(n=>n.type),expected);
 const reopened=M.prepare(M.serialize(first)).doc;
 assert.deepEqual(H.conversionData(reopened).nodes.map(n=>n.type),expected);
 assert.equal(reopened.hierarchies.length,1);
 assert.equal(H.validateDocument(reopened).ok,true);
 M.updateNode(reopened,'A',{type:'action'});
 assert.equal(M.prepare(M.serialize(reopened)).doc.nodes[0].type,'action');
});

test('IP-style objectFlow edges become Q&T object flows and keep their hierarchy boundary type',()=>{
 const d=graph(['A','B','X'],[['A','B'],['X','B','objectFlow']],{X:'object'});
 const doc=M.prepare(d).doc;
 assert.equal(doc.edges[1].kind,'object');
 const h=H.create(doc,'A');
 assert.equal(h.boundaryObjectFlows.length,1);
 assert.equal(h.boundaryObjectFlows[0].from,'X');
});

test('malformed saved hierarchy collections cannot be silently discarded on import',()=>{
 const d=chain();
 d.hierarchies={id:'h',entryNode:'A',memberNodes:['A']};
 assert.throws(()=>M.prepare(d),/hierarchy records/i);
});

test('maximal regions match exhaustive subset validation on small cyclic mixed-flow graphs',()=>{
 let seed=17;
 function random(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
 }
 const types=['fork','join','action','action','merge','action'];
 for(let index=0;index<80;index++){
  const nodes=types.map((type,i)=>({id:String(i),type}));
  const edges=[];
  for(const a of nodes)for(const b of nodes){
   if(a!==b&&random()<0.18)edges.push({from:a.id,to:b.id,type:random()<0.13?'objectFlow':'controlFlow'});
  }
  const d={nodes,edges};
  for(const {id:root} of nodes){
   const actual=H.maximal(d,root);
   for(let mask=1;mask<1<<nodes.length;mask++){
    const other=nodes.filter((_,i)=>mask&(1<<i)).map(n=>n.id);
    if(!other.includes(root)||!H.validate(d,other,root).ok)continue;
    assert.equal(H.validate(d,actual,root).ok,true);
    assert.equal(other.length>actual.length&&actual.every(id=>other.includes(id)),false);
   }
  }
 }
});

test('alternative inputs after a common Merge do not inherit an earlier Fork',()=>{
 const d=graph(['F','B','C','M','Q','U','V','A'],[['F','B'],['F','C'],['B','M'],['C','M'],['M','Q'],['Q','U'],['Q','V'],['U','A'],['V','A']],{F:'fork',M:'merge',Q:'decision'});
 assert.equal(H.validate(d,['F','B'],'F').ok,true);
});

test('unequal branch cuts retain two distinct exits to the external synchronization',()=>{
 const d=graph(['F','B','C','D','E','J','Z'],[['F','B'],['F','C'],['B','D'],['C','E'],['D','J'],['E','J'],['J','Z']],{F:'fork',J:'join'});
 const h=H.create(d,'F'),edges=structuredClone(d.edges);
 const members=['F','B','C','D'];
 assert.equal(H.proposal(d,h,members).ok,true);
 H.accept(d,h,members);
 assert.deepEqual(h.interface.outputs.map(e=>[e.id,e.from,e.to]),[['e3','C','E'],['e4','D','J']]);
 assert.deepEqual(d.edges,edges);
 assert.equal(H.validate(d,[...members,'J'],'F').ok,false);
 assert.equal(H.validate(d,['F','B','D'],'F').ok,false);
 assert.deepEqual(M.normalize(M.serialize(d)).doc.hierarchies[0].interface,h.interface);
});


test('hierarchy synchronization signature tracks meaning rather than layout',()=>{
 const d=chain();
 H.create(d,'B');
 const baseline=H.semanticSignature(d);
 const layout=structuredClone(d);
 layout.nodes[1].x+=100;
 layout.nodes[1].width+=10;
 layout.edges[0].waypoints=[{x:123,y:456}];
 layout.edges[0].isBackEdge=true;
 layout.nodes.reverse();
 layout.edges.reverse();
 H.refresh(layout);
 assert.equal(H.semanticSignature(layout),baseline);
 for(const edit of [
  doc=>{doc.nodes[1].type='decision';},
  doc=>{doc.edges[0].type='objectFlow';},
  doc=>{doc.edges[0].from='E';},
  doc=>{doc.edges[0].label='[accepted]';},
  doc=>{doc.hierarchies[0].entryNode='C';},
 ]){
  const changed=structuredClone(d);
  edit(changed);
  assert.notEqual(H.semanticSignature(changed),baseline);
 }
});


test('untyped Action feedback preserves all flows without inferring token synchronization',()=>{
 const d=graph(['X','A','B'],[['X','A'],['A','B'],['B','A']]);
 const original=structuredClone(d.edges);
 const h=H.create(d,'A');
 assert.deepEqual(h.memberNodes,['A','B']);
 assert.deepEqual(h.interface.inputs.map(e=>[e.id,e.from,e.to]),[['e0','X','A']]);
 assert.equal(H.proposal(d,h,['A']).ok,true);
 H.accept(d,h,['A']);
 assert.deepEqual(h.interface.inputs.map(e=>[e.id,e.from,e.to]),[['e0','X','A'],['e2','B','A']]);
 assert.deepEqual(h.interface.outputs.map(e=>[e.id,e.from,e.to]),[['e1','A','B']]);
 assert.deepEqual(d.edges,original);
 assert.deepEqual(M.normalize(M.serialize(d)).doc.hierarchies[0].interface,h.interface);
});
