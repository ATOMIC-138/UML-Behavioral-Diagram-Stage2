import {it,expect} from 'vitest';
import sample from './conditionalSample.cjs';
import loop from './structuredLoopSample.cjs';
import {loadActivityLib} from './loadActivityLib';
import {checkProcessDocument} from '../../src/conversion/processDocument';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {editData} from '../../src/activity/semanticData';
import {saveActivity,restoreActivity,freshActivity} from '../../src/activity/semanticPersistence';
const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
function start(example=structuredClone(sample),layout='smart'){
  const checked=checkProcessDocument(example.source,'AD');
  expect(checked.compatible).toBe(true);
  const {input,projection}=generateActivityProjection(example,layout,uml,{checked});
  expect(projection.path).toBe('data');
  const {doc,warnings}=model.prepare(input);
  expect(warnings).toEqual([]);
  verifyActivityPreview(doc,projection);
  return {projection,doc};
}
it.each(['smart','structured'])('projects accepted PA, edits and rebuilds without a drawing in %s',layout=>{
  const {doc,projection}=start(undefined,layout);
  const uses=doc.nodes.filter(n=>n.interaction==='i1');
  expect(uses).toHaveLength(2);
  expect(doc.edges.find(e=>e.id==='before').from).toBe(uses[1].id);
  const r=doc.regions[0];
  expect(r.conditional).toEqual(sample.context.options.dataBindings.structured[0].conditional);
  expect(doc.nodes.some(n=>['decision','merge'].includes(n.type))).toBe(false);
  doc.nodes[1].x+=30;
  doc.nodes[1].width+=50;
  doc.edges[0].waypoints=[{x:10,y:40}];
  expect(editData(projection,doc).graph).toEqual(projection.graph);
  const [high]=r.conditional.clauses.reverse();
  high.condition='x < 5';
  high.bindings.reverse();
  [high.bindings[0].result,high.bindings[1].result]=['price','fee'];
  r.pins[1].name='renamed';
  doc.edges.find(e=>e.id==='after').sourcePin='fee';
  const next=editData(projection,doc);
  const file=JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),next)));
  const restored=restoreActivity(file,uml);
  expect(restored.graph).toEqual(next.graph);
  const input=freshActivity(restored,layout,uml);
  expect(input.nodes.every(n=>n.x===undefined)).toBe(true);
  expect(input.edges.every(e=>e.waypoints===undefined)).toBe(true);
  const fresh=model.prepare(input).doc;
  verifyActivityPreview(fresh,restored);
  expect(editData(restored,fresh).graph).toEqual(next.graph);
  const node=id=>fresh.nodes.find(n=>n.id===id);
  expect(node('test-high').y).toBeLessThan(node('test-low').y);
  expect(node('test-high').x).toBeLessThan(node('body-high').x);
  const svg=uml.exportSVG(model.toDrawing(fresh));
  for(const token of ['«conditional»','x &lt; 5','highFee → price','test-high','body-low','data-pin="fee"','data-edge="after"'])
    expect(svg).toContain(token);
  expect(svg.indexOf('data-clause="high"')).toBeLessThan(svg.indexOf('data-clause="low"'));
  file.activityData.graph.regions[0].conditional.clauses[0].decider='missing';
  expect(()=>restoreActivity(file,uml)).toThrow();
});
it.each(['smart','structured'])('nests alongside a loop with internal and external links in %s',layout=>{
  const example=structuredClone(sample), data=example.context.options.dataBindings;
  const other=structuredClone(loop.context.options.dataBindings);
  data.nodes.push(...other.nodes);
  data.structured.push(...other.structured,{id:'parent',kind:'structured',label:'Container',
    members:['quote','repeat'],pins:data.structured[0].pins.map(p=>({...p,id:'outer-'+p.id}))});
  data.edges=[{id:'in',from:'n2',to:'parent',targetPin:'outer-amount'},
    {id:'internal',from:'parent',sourcePin:'outer-amount',to:'quote',targetPin:'amount'},
    {id:'link',from:'quote',sourcePin:'price',to:'repeat',targetPin:'seed'}];
  const {doc,projection}=start(example,layout);
  expect(projection.graph.structured.find(r=>r.id==='quote')).toMatchObject({parent:'parent',external:['internal','link']});
  doc.regions[0].conditional.clauses[1].condition='updated';
  const next=editData(projection,doc);
  const fresh=model.prepare(freshActivity(next,layout,uml)).doc;
  verifyActivityPreview(fresh,next);
  const svg=uml.exportSVG(model.toDrawing(fresh));
  for(const token of ['«conditional»','«loop»','Container','updated','data-edge="link"']) expect(svg).toContain(token);
});
it.each(['smart','structured'])('uses the actual repeated PA tests and body pins in %s',layout=>{
  const context={interactions:{i1:{outputs:['ok : Boolean']},i2:{outputs:['value : Integer']}},
    options:{dataBindings:{nodes:[],edges:[],structured:[{id:'choice',kind:'structured',label:'Selection',
      members:['n1','n2','n3','n4'],pins:[{id:'result',name:'result',dir:'out',type:'Integer'}],
      conditional:{clauses:[1,3].map(i=>({id:'case'+i,test:['n'+i],body:['n'+(i+1)],
        condition:'check '+i,decider:'n'+i+'.out.ok',bindings:[{bodyOutput:'n'+(i+1)+'.out.value',result:'result'}]}))}}]}}};
  const {doc,projection}=start({name:'Repeated uses',source:'i1 . i2 . i1 . i2 . C',context},layout);
  expect(doc.nodes.filter(n=>n.interaction==='i1').map(n=>n.id)).toEqual(['n1','n3']);
  expect(projection.graph.structured[0].internal).toEqual(doc.edges.filter(e=>['n1','n2','n3'].includes(e.from)).map(e=>e.id));
  const fresh=model.prepare(freshActivity(projection,layout,uml)).doc;
  verifyActivityPreview(fresh,projection);
  expect(fresh.regions[0].conditional.clauses[1].decider).toBe('n3.out.ok');
});
it('keeps a normal guarded alt separate',()=>{
  const {doc}=start({name:'Choice',source:'(i1 . C) alt [yes, no] (i2 . C)',context:{options:{dataBindings:{nodes:[],edges:[]}}}});
  for(const type of ['decision','merge']) expect(doc.nodes.filter(n=>n.type===type)).toHaveLength(1);
  expect(doc.regions).toEqual([]);
});
it.each([
 ['empty',(_,r)=>r.conditional.clauses=[]],['duplicate',c=>c.id='high'],['collision',c=>c.id='price'],
 ['role',c=>c.test.push('body-high')],['missing',c=>c.body=['bad']],['unassigned',c=>c.body=[]],
 ['condition',c=>c.condition=' '],['decider',c=>c.decider='highOK'],['type',(_,r,d)=>d.nodes.find(n=>n.id==='test-low').pins[0].type='String'],
 ['result',c=>c.bindings.pop()],['duplicate result',c=>c.bindings[0].result='fee'],
 ['body',c=>c.bindings[0].bodyOutput='highPrice'],['direction',c=>c.bindings[0].result='amount'],
 ['incompatible',(_,r)=>r.pins[1].type='String'],['cycle',c=>c.predecessors=['high']],
 ['dangling',c=>c.predecessors=['bad']],['wrong owner',(_,r)=>r.kind='interruptible'],
 ['loop conflict',(_,r)=>r.loop={}],['containment',(_,r)=>r.members.push('quote')]
])('rejects %s atomically',(_,change)=>{
  const {doc,projection}=start(), prior=structuredClone(projection), r=doc.regions[0];
  change(r.conditional.clauses[0],r,doc);
  expect(()=>editData(projection,doc)).toThrow();
  expect(projection).toEqual(prior);
});
