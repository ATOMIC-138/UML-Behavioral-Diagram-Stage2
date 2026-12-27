import {it, expect} from 'vitest';
import {weakPlan,confirmOrder,verifyOrder} from '../../src/activity/weakPlan';
import {weakGraph} from '../../src/activity/weakSequence';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {generateProcessDiagram} from '../../src/conversion/convertDiagram';
import {checkProcessDocument} from '../../src/conversion/processDocument';
import {editBranches} from '../../src/activity/semanticBranches';
import {freshActivity,restoreActivity,saveActivity} from '../../src/activity/semanticPersistence';
import {loadActivityLib} from './loadActivityLib';

const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
const choice='i1 seq (i2 alt[x,else] i3)';
const loop='i1 seq (loop(2,4)[ok]: i2 . C)';
const order=(s,ids)=>confirmOrder(weakPlan(s,{}),ids);

function project(source,route,ids){
  const context=ids?{weakSequence:order(source,ids)}:{};
  const p={source,context,name:'Controls'};
  if(route==='native') return generateActivityProjection(p,'smart',uml);
  const input=JSON.parse(generateProcessDiagram(p,'activity').file);
  return {input,projection:restoreActivity(input,uml)};
}
function replay({input,projection},check){
  const doc=model.prepare(input).doc;
  verifyActivityPreview(doc,projection);
  check(doc);
  const restored=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection))),uml);
  for(const mode of ['smart','structured']){
    const fresh=model.prepare(freshActivity(restored,mode,uml)).doc;
    verifyActivityPreview(fresh,restored);
    check(fresh);
    const svg=uml.exportSVG(model.toDrawing(fresh));
    expect(svg).not.toMatch(/NaN|Infinity/);
    if(projection.source===loop) expect(svg).toMatch(/max = 4/);
  }
}
for(const route of ['native','common']){
  it(route+' renders open fork targets without inventing a join, final or C',()=>{
    const source='fork(i1,i2)';
    expect(checkProcessDocument(source,'AD').compatible).toBe(true);
    const pair=project(source,route);
    const {input,projection}=pair;
    const check=d=>{
      expect(d.nodes.map(n=>n.type).sort()).toEqual(['action','action','fork','initial']);
      const head=d.nodes.find(n=>n.type==='fork');
      expect(d.edges).toHaveLength(3);
      expect(d.edges.filter(e=>e.from===head.id).map(e=>d.nodes.find(n=>n.id===e.to).interaction).sort()).toEqual(['i1','i2']);
    };
    replay(pair,check);
    const d=model.prepare(input).doc;
    const [a,b]=d.edges.filter(e=>e.from===projection.graph.branches[0].head);
    [a.to,b.to]=[b.to,a.to];
    replay({input:model.serialize(d),projection:editBranches(projection,d)},fresh=>{
      check(fresh);
      expect(fresh.edges.find(e=>e.id===a.id).to).toBe(a.to);
    });
  });
  it(route+' keeps guarded arms exclusive and uses a merge, never an AND join',()=>{
    replay(project(choice,route,['p','p','p']),d=>{
      const decision=d.nodes.find(n=>n.type==='decision').id;
      const merge=d.nodes.find(n=>n.type==='merge').id;
      expect(d.edges.filter(e=>e.from===decision).map(e=>[e.label,e.to])).toEqual([['[x]','a1'],['[else]','a2']]);
      expect(d.edges.filter(e=>e.to===merge).map(e=>e.from)).toEqual(['a1','a2']);
      expect(d.edges.some(e=>e.from==='a0'&&e.to===decision)).toBe(true);
      expect(d.nodes.some(n=>n.type==='join')).toBe(false);
    });
  });
  it(route+' preserves loop bounds and consumes predecessor only at entry',()=>{
    replay(project(loop,route,['p','p']),d=>{
      const test=d.nodes.find(n=>n.type==='decision').id;
      const merge=d.nodes.find(n=>n.type==='merge').id;
      expect(d.edges.find(e=>e.from===test&&e.to==='a1')).toMatchObject({label:'[ok]',loopBounds:{min:2,max:4}});
      expect(d.edges.filter(e=>e.to===merge).map(e=>e.from).sort()).toEqual(['a0','a1']);
      expect(d.edges.find(e=>e.from===test&&e.to!=='a1').label).toBe('[else]');
    });
  });
  it(route+' keeps unrelated parallel work independent of a conditional operand',()=>{
    replay(project('(i1 alt[x,y] i2) seq (i3 par i4)',route,['p','p','p','r']),d=>{
      const merge=d.nodes.find(n=>n.type==='merge').id;
      const fork=d.nodes.find(n=>n.type==='fork').id;
      expect(d.edges.some(e=>e.from===merge&&e.to==='a2')).toBe(true);
      expect(d.edges.some(e=>e.from===fork&&e.to==='a3')).toBe(true);
    });
  });
}
it('rejects partial arm order instead of ordering an independent branch',()=>{
  expect(()=>weakGraph(choice,order(choice,['p','p','r']))).toThrow(/branch-specific/);
});
it('rejects malformed participant IDs in existing tables',()=>{
 const source='i1 seq i2', context={interactions:{i1:{from:'A'}}};
 const weakSequence=confirmOrder(weakPlan(source,context),['A','B']);
 weakSequence.sites[0].participants='AAA';
 expect(()=>verifyOrder(source,{...context,weakSequence})).toThrow();
});
it('isolates the shared checker rejection from AD projection with confirmed dependencies',()=>{
  const s='i1 seq (i2 par i3)';
  const check=checkProcessDocument(s,'AD');
  expect(check.validSyntax).toBe(true);
  expect(check.compatible).toBe(false);
  expect(check.diagnostics).toContainEqual(expect.objectContaining({code:'PROCESS_UNSUPPORTED',text:'seq'}));
  expect(()=>generateProcessDiagram({name:'A',source:s,context:{}},'activity')).toThrow(/seq/);
  const {input}=project(s,'common',['p,q','p','r']);
  expect(input.edges.filter(e=>e.from==='a0').map(e=>e.to)).toEqual(['a1']);
  expect(input.edges.find(e=>e.to==='a2').from).toBe('startFork');
});
it('preserves an independent loop and waits for the exit on fan-out',()=>{
 const s='(loop(2,4)[ok]: i1 . C) seq (i2 par i3)';
 const {input}=project(s,'native',['p','p','p']);
 expect(input.edges.find(e=>e.from==='d0'&&e.to==='f0')).toMatchObject({label:'[else]'});
 expect(input.edges.filter(e=>e.from==='f0').map(e=>e.to)).toEqual(['a1','a2']);
 const separate=project(s,'native',['p','q','r']).input;
 expect(separate.edges.filter(e=>e.from==='startFork').map(e=>e.to)).toEqual(['m0','a1','a2']);
});
it.each([loop,choice])('rejects a changed guard on restore for %s',s=>{
 const {projection}=project(s,'native',s===loop?['p','p']:['p','p','p']);
 projection.graph.edges.find(e=>e.label).label='[forged]';
 expect(()=>freshActivity(projection,'smart',uml)).toThrow();
});
it('requires explicit synchronization before another action',()=>{
 expect(()=>project('fork(i1,i2) >> i3','native')).toThrow();
});
it.each(['common','native'])('%s releases a successor on the selected arm only',route=>{
  replay(project('(i1 alt[x,else] i2) seq i3',route,['p','q','p']),d=>{
    const decision=d.nodes.find(n=>n.type==='decision').id;
    const split=d.edges.find(e=>e.from===decision&&e.label==='[else]').to;
    const merge=d.nodes.find(n=>n.type==='merge').id;
    expect(d.nodes.find(n=>n.id===split).type).toBe('fork');
    expect(d.edges.filter(e=>e.from===split).map(e=>e.to).sort()).toEqual(['a1',merge].sort());
    expect(d.edges.some(e=>e.from==='a0'&&e.to===merge)).toBe(true);
    expect(d.edges.some(e=>e.from===merge&&e.to==='a2')).toBe(true);
    expect(d.nodes.some(n=>n.type==='join')).toBe(false);
  });
});
