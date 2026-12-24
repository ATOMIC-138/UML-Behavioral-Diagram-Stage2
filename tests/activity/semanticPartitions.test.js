import { it, expect } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { changePartition, editPartitions, freshPartitions, validatePartitions } from '../../src/activity/semanticPartitions';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { partitionExample, objectExample } from '../../src/activity/partitionExample';

const uml = loadActivityLib('uml-bridge.js'), model = loadActivityLib('model.js');
const examples = uml.examples().filter(item => !/^Invalid/.test(item.category));
const from = (example = partitionExample, mode='smart') => {
  const {input,projection} = generateActivityProjection({name:'E',source:example.pa,context:example.context ?? {}},mode,uml);
  expect(projection.path).toBe('partitions');
  const {doc,warnings} = model.prepare(input);
  expect(warnings).toEqual([]);
  verifyActivityPreview(doc,projection);
  return {doc,projection};
};
const op = (p,action,id,value,nodeId,newId) => changePartition(p,{action,id,value,nodeId,newId});
const member = (p,key) => p.graph.plan.members.find(m => m.nodeId === p.graph.nodes.find(n => n.interaction === key).id);
const part = (p,key) => p.graph.plan.parts.find(l => l.id === key);
const draw = (p,layout='smart') => {
  const doc = model.prepare(freshActivity(p,layout,{})).doc;
  verifyActivityPreview(doc,p);
  return doc;
};
const svg = d => uml.exportSVG(model.toDrawing(d),'E');
const round = p => restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(draw(p)),p))));
const plain = () => from(examples[11]).projection;

it.each([12,13,14,15,16,17,18])('round trips built-in lane example %i and both layouts',i => {
  for (const layout of ['smart','structured']) {
    const {projection} = from(examples[i-1],layout);
    expect(round(projection)).toEqual(projection);
    const doc = draw(projection,layout);
    expect(svg(doc)).not.toMatch(/NaN|Infinity/);
    expect(doc.nodes.every(n => {
      const l = doc.lanes.find(x => x.id === n.lane);
      return n.x >= l.x && n.x+n.width <= l.x+l.width;
    })).toBe(true);
  }
});
it('creates, renames and deletes a free lane without changing membership',() => {
  const p = plain();
  const added = op(p,'add','d1','Sales',null,'lane');
  const renamed = op(added,'name','lane','Orders');
  expect(draw(renamed).lanes.at(-1)).toMatchObject({id:'lane',name:'Orders'});
  expect(op(renamed,'delete','lane')).toEqual(p);
  expect(() => op(p,'delete','p1')).toThrow();
});
it('reorders and resizes without changing usage IDs or behavior',() => {
  const {projection,doc} = from(examples[11]);
  model.resizeLane(doc,'p1',410);
  expect(editPartitions(projection,doc)).toEqual(projection);
  model.moveLane(doc,'p1',1);
  const next = editPartitions(projection,doc);
  expect(next.graph.plan.members).toEqual(projection.graph.plan.members);
  expect(draw(next).lanes.map(x => x.id)).toEqual(['p2','p1']);
  expect(round(next)).toEqual(next);
});
it('records cross-lane drag and ignores movement inside the same lane',() => {
  const {doc,projection} = from(examples[11]);
  const n = doc.nodes.find(n => n.interaction === 'i1');
  model.moveNode(doc,n.id,n.x,n.y+2);
  expect(editPartitions(projection,doc)).toEqual(projection);
  model.moveNode(doc,n.id,doc.lanes[1].x+15,n.y);
  const next = editPartitions(projection,doc);
  expect(member(next,'i1').explicit).toEqual(['p2']);
  expect(next.graph.edges).toEqual(projection.graph.edges);
});
it('preserves independent dimensions and explicit versus inferred exclusions',() => {
  const {projection:p} = from(examples[17]);
  expect(member(p,'i1').explicit).toEqual(['d1-p1','d2-p1']);
  expect(member(p,'i2')).toMatchObject({lanes:['d1-p2','d2-p2'],explicit:['d2-p2'],excluded:['d1-p1']});
  const q = op(op(p,'dimension','d2','Stage'),'swap');
  expect(q.graph.plan.members).toEqual(p.graph.plan.members);
  expect(draw(q).lanes.map(l => l.id)).toEqual(['d2-p1','d2-p2']);
  expect(round(q)).toEqual(q);
});
it('retains invisible exclusions through edits and rejects contradictions',() => {
  const p = from().projection;
  const id = member(p,'iCheck').nodeId;
  const q = op(p,'exclude','d1-p3','on',id);
  expect(member(q,'iCheck').lanes).toEqual(member(p,'iCheck').lanes);
  const r = op(op(q,'move','d1-p1',1),'name','d1-p3','Dispatch');
  expect(member(round(r),'iCheck').excluded).toEqual(['d1-p1','d1-p3']);
  expect(() => op(r,'assign','','d1-p3',id)).toThrow();
  expect(() => op(r,'exclude','d1-p2','on',id)).toThrow();
  expect(op(q,'exclude','d1-p3','off',id)).toEqual(p);
});
it('preserves more than one explicitly supplied ordinary membership',() => {
  const p = from({pa:'([swimlanes["A","B"]]: ([inlane["A","B"]]: i1 . C))'}).projection;
  expect(member(round(p),'i1')).toMatchObject({explicit:['p1','p2'],lanes:['p1','p2']});
});
it('retains parent assignments, independent same-name groups and child order',() => {
  const p = from(examples[13]).projection;
  expect(member(p,'i2').explicit).toEqual(['p2','p3']);
  const q = op(op(p,'name','p2','Company'),'child','p1','West',null,'west');
  const r = op(op(q,'name','p1','Company'),'move','p3',1);
  expect(part(r,'west').parent).toBe('p1');
  expect(draw(r).lanes.map(l => l.id)).toEqual(['west','p4','p3']);
  expect(svg(draw(r)).match(/>Company<\/text>/g)).toHaveLength(2);
  expect(round(r)).toEqual(r);
});
it('supports editing a hierarchy and rejects cycles and missing parents',() => {
  const p = op(plain(),'add','d1','Branch',null,'new');
  const q = op(p,'child','new','Local',null,'branch');
  const r = op(q,'parent','branch','');
  expect(part(r,'branch').parent).toBeNull();
  expect(() => op(q,'parent','new','branch')).toThrow();
  expect(() => op(q,'parent','new','missing')).toThrow();
  expect(() => op(q,'delete','new')).toThrow();
});
it('adds a dimension and keeps membership independently editable',() => {
  const p = op(plain(),'addDimension','','Location',null,'loc');
  const q = op(p,'add','loc','North',null,'north');
  const r = op(q,'assign','','north',member(q,'i1').nodeId);
  expect(member(round(r),'i1').lanes).toEqual(['p1','north']);
  expect(member(q,'i1').lanes).toEqual(['p1','loc-1']);
});
it('uses receiverRoleId for object-derived lanes even when display names collide',() => {
  const p = from(objectExample).projection;
  const q = op(p,'renameTarget','R1','right');
  expect(draw(q).lanes.map(l => l.name)).toEqual(['right','right']);
  expect(part(q,'p2').objectId).toBe('R1');
  expect(part(q,'p3').objectId).toBe('R2');
  const r = op(q,'renameTarget','R2','secondary');
  expect(member(round(r),'iRead').lanes).toEqual(['p2']);
  expect(svg(draw(r))).toContain('secondary');
});
it('binds, reassigns, renames and removes an allocation with stable structural identity',() => {
  const p = from().projection;
  const q = op(op(p,'allocation','d1-p2','R2'),'renameTarget','R2','backup');
  expect(svg(draw(q))).toContain('«allocate» backup');
  expect(part(round(q),'d1-p2').allocation).toBe('R2');
  expect(svg(draw(op(q,'allocation','d1-p2','')))).not.toContain('«allocate»');
  expect(() => op(q,'allocation','d1-p2','unknown')).toThrow();
  expect(part(p,'d1-p2').allocation).toBe('R1');
});
it('marks an unresolved ID without rebinding it by name',() => {
  const p = from().projection;
  p.graph.plan.targets = [];
  expect(svg(draw(p))).toContain('未解析 R1');
  expect(part(round(p),'d1-p2').allocation).toBe('R1');
});
it('preserves typed pins and object flows after moving a node and rebuilding',() => {
  const p = from({pa:'([swimlanes["A","B"]]: ([inlane["A"]]: i1 . C) >> ([inlane["B"]]: i2 . C))',
    context:{interactions:{i1:{outputs:['result : Order']},i2:{inputs:['item : Order']}},
      objectFlows:[{from:'i1',to:'i2',fromPin:'result',toPin:'item'}]}}).projection;
  const q = op(p,'assign','','p1',member(p,'i2').nodeId);
  expect(q.graph.edges.find(e => e.kind === 'object').sourcePin).toBeTruthy();
  expect(round(q).graph.edges).toEqual(p.graph.edges);
  expect(svg(draw(q))).toContain('Order');
});
it.each(['smart','structured'])('rebuilds without source or drawing data in %s',mode => {
  const p = op(op(from().projection,'renameTarget','R1','orderSensor'),'move','d1-p2',-1);
  const only = {...round(p),source:'',contextKey:'{}'};
  expect(JSON.stringify(only.graph)).not.toMatch(/"(x|y|width|waypoints|sourcePort|manual|partitionBands)":/);
  const doc = draw(only,mode);
  expect(doc.lanes[0].id).toBe('d1-p2');
  expect(svg(doc)).toContain('orderSensor');
  expect(member(only,'iCheck').excluded).toEqual(['d1-p1']);
  expect(doc.nodes.every(n => {
    const row = doc.meta.partitionView.assignments.find(a => a.nodeId === n.id).row;
    const band = doc.meta.partitionBands.find(b => b.id === row);
    return n.y >= band.top+30 && n.y+n.height <= band.bottom;
  })).toBe(true);
});
it('keeps full long names in exported titles',() => {
  const name = '國際訂單部門'.repeat(12);
  expect(svg(draw(op(plain(),'name','p1',name)))).toContain('<title>'+name+'</title>');
});
it.each([
  p => p.parts.push({...p.parts[0]}),
  p => p.members[0].excluded.push('missing'),
  p => p.members[0].lanes.pop(),
  p => p.members.push({...p.members[0]}),
  p => { p.parts[0].dimension = 'other'; },
])('rejects inconsistent graphs before projection',mutate => {
  const p = from().projection;
  mutate(p.graph.plan);
  expect(() => validatePartitions(p.graph)).toThrow();
  expect(() => freshPartitions(p,'smart')).toThrow();
});
it('rejects tampering with the displayed membership',() => {
  const p = plain();
  const file = saveActivity(model.serialize(draw(p)),p);
  file.nodes[0].lane = 'bad';
  expect(() => restoreActivity(file)).toThrow();
});

const checks = [
  ['7.6',p=>op(p,'move','d1-p2',-1), (p,d)=>expect(d.lanes[0].id).toBe('d1-p2')],
  ['7.7',p=>op(p,'name','company','Parent'), (p,d)=>expect(d.lanes.every(l=>l.headings[0].id==='company' && l.headings[0].name==='Parent')).toBe(true)],
  ['7.8',p=>op(p,'include','d1-p3','on',member(p,'iQuote').nodeId),p=>expect(member(p,'iQuote').explicit).toContain('d1-p3')],
  ['7.9',p=>op(p,'name','d1-p1','Excluded'),p=>expect(member(p,'iCheck').excluded).toEqual(['d1-p1'])],
  ['7.10',p=>op(p,'renameTarget','R1','other'),(p,d)=>{
    expect(part(p,'p2').objectId).toBe('R1');
    expect(svg(d)).toContain('other');
  }],
  ['7.11',p=>op(p,'move','d2-p2',-1),(p,d)=>{
    expect(d.meta.partitionView.rows[0].id).toBe('d2-p2');
    expect(d.lanes[0].id).toBe('d1-p1');
  }],
  ['7.12',p=>op(p,'child','d1-p1','Local',null,'child'),(p,d)=>{
    expect(part(p,'child').parent).toBe('d1-p1');
    expect(member(p,'iQuote').lanes).toContain('child');
    expect(svg(d)).toContain('Local');
  }],
  ['7.13',p=>op(p,'allocation','d1-p2','R2'),(p,d)=>{
    expect(part(p,'d1-p2').allocation).toBe('R2');
    expect(svg(d)).toContain('data-allocation="R2"');
  }]
];
it.each(checks)('%s retains partition edits through JSON and both projections',(row,change,check)=>{
  const {projection}=from(row==='7.10'?objectExample:partitionExample);
  const next=change(projection), restored=round(next);
  expect(restored).toEqual(next);
  expect(restored.graph.edges).toEqual(projection.graph.edges);
  for(const layout of ['smart','structured']){
    const doc=draw(restored,layout);
    check(restored,doc);
    expect(svg(doc)).not.toMatch(/NaN|Infinity/);
  }
});
it('imports explicit group order without reordering another dimension',()=>{
  const example=structuredClone(partitionExample);
  const group=example.context.options.partitionBindings.groups[0];
  group.children.reverse();
  const {projection}=from(example);
  const doc=draw(round(projection));
  expect(doc.lanes.map(l=>l.id)).toEqual(group.children);
  expect(doc.meta.partitionView.rows.map(r=>r.id)).toEqual(['d2-p1','d2-p2']);
  group.children.push('d1-p1');
  expect(()=>from(example)).toThrow();
});
it('drops obsolete explicit parent only after the last assigned descendant leaves',()=>{
  const p=from(examples[13]).projection;
  const id=member(p,'i2').nodeId;
  const q=op(op(p,'include','p1','on',id),'include','p3','off',id);
  expect(member(round(q),'i2')).toMatchObject({explicit:['p1'],lanes:['p1']});
});
