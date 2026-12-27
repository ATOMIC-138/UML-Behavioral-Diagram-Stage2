import { it, expect } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { checkProcessDocument } from '../../src/conversion/processDocument';
import { editData } from '../../src/activity/semanticData';
const uml = loadActivityLib('uml-bridge.js'), model = loadActivityLib('model.js');
import { weakGraph } from '../../src/activity/weakSequence';
const bind=(source,ps,deps)=>({source,sites:source.match(/i\d+/g).map((token,i)=>({token,participants:ps[i]})),dependencies:deps});
function check(nodes,edges,want){
 const active=nodes.filter(n=>/^a\d+$/.test(n.id)).map(n=>n.id);
 const reachable=[];
 for(const a of active){
 const seen=new Set([a]);
 for(const id of seen)for(const e of edges)if((e.source??e.from)===id)seen.add(e.target??e.to);
 for(const b of active)if(a!==b&&seen.has(b))reachable.push(a+'>'+b);
 }
 expect(reachable.sort()).toEqual(want.slice().sort());
}
it.each([
 ['i1 seq i2',[['p'],['p']],[[0,1]],['a0>a1']],
 ['i1 seq i2',[['p'],['q']],[],[]],
 ['i1 seq (i2 strict i3)',[['p'],['p'],['r']],[[0,1]],['a0>a1','a1>a2','a0>a2']],
 ['i1 seq (i2 par i3)',[['p','q'],['q'],['r']],[[0,1]],['a0>a1']],
 ['i1 seq i2 seq i1',[['p'],['p'],['p']],[[0,1],[1,2]],['a0>a1','a1>a2','a0>a2']],
 ['i1 seq i2 seq i3',[['p'],['q'],['p']],[[0,2]],['a0>a2']],
 ['(i1 par i2) seq (i3 par i4)',[['p'],['q'],['p'],['q']],[[0,2],[1,3]],['a0>a2','a1>a3']],
 ['i1 seq ((i2 par i3) seq i4)',[['p','q'],['p'],['q'],['p','q']],[[0,1],[0,2],[1,3],[2,3]],['a0>a1','a0>a2','a0>a3','a1>a3','a2>a3']]
])('weak DAG %s %j',(source,ps,deps,want)=>{
 const b=bind(source,ps,deps),g=weakGraph(source,b);
 expect(g.ast.kind).toBe('seq');expect(g.sites.map(s=>source.slice(s.start,s.end))).toEqual(b.sites.map(s=>s.token));
 check(g.input.nodes,g.input.edges,want);
 const project={source,context:{weakSequence:b},name:'Weak'};
 expect(checkProcessDocument(source,'AD',{}).compatible).toBe(false);
 for(const layout of ['smart','structured']){
   const {input,projection}=generateActivityProjection(project,layout,uml);
   const doc=model.prepare(input).doc;
   verifyActivityPreview(doc,projection);
   check(doc.nodes,doc.edges,want);
   const edit=structuredClone(doc);
   edit.nodes.find(n=>n.id==='a0').label='Edited';
   const updated=editData(projection,edit);
   const saved=JSON.parse(JSON.stringify(saveActivity(model.serialize(edit),updated)));
   const restored=restoreActivity(saved,uml);
   const fresh=model.prepare(freshActivity(restored,layout,uml)).doc;
   verifyActivityPreview(fresh,restored);
   expect(fresh.meta.source.context.weakSequence).toEqual(b);
   check(fresh.nodes,fresh.edges,want);
   expect(uml.exportSVG(model.toDrawing(fresh))).toContain('Edited');
   edit.edges.pop();
   expect(()=>editData(projection,edit)).toThrow();
 }
 const preview=JSON.parse(generateProcessDiagram(project,'activity').file);
 check(preview.nodes,preview.edges,want);
 expect(restoreActivity(preview,uml).path).toBe('data');
});
it('rejects unknown, incomplete, reversed, parallel, stale and invalid input',()=>{
 const s='i1 seq (i2 par i3)',b=bind(s,[['p'],['p'],['q']],[[0,1]]);
 for(const deps of [undefined,[],[[1,0]],[[1,2]],[[0,2]],[[0,3]]])expect(()=>weakGraph(s,{...b,dependencies:deps})).toThrow();
 expect(()=>weakGraph(s,undefined)).toThrow();
 expect(()=>weakGraph(s,{...b,sites:[]})).toThrow();
 expect(()=>weakGraph('i1 seq i3',b)).toThrow();
 expect(()=>weakGraph('i1 seq',b)).toThrow();
});
it.each([
  ['(i1 par i2)',1,1], ['(i1 par i2) par i3',2,2], ['i1 par i1',1,1],
  ['(i1 par i2) >> i3',1,1], ['i1 par (i2 >> i3)',1,1],
  ['i1 par (i2 alt [x,y] i3)',1,1], ['(i1 . C) par (i2 . C)',1,1],
  ['i1 par (i2 . 0)',1,0], ['i1 par (i2 par (i3 par i4))',3,3]
])('parallel operands %s retain splits and only synchronize survivors',(source,forks,joins)=>{
  const project={name:'Parallel',source,context:{}};
  const {input,projection}=generateActivityProjection(project,'smart',uml);
  const common=JSON.parse(generateProcessDiagram(project,'activity').file);
  expect(projection.path).toBe('branches');
  const doc=model.prepare(input).doc;
  const saved=JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection)));
  for(const file of [common,saved]){
    const restored=restoreActivity(file,uml);
    expect(restored.graph).toEqual(projection.graph);
    for(const layout of ['smart','structured']){
      const fresh=model.prepare(freshActivity(restored,layout,uml)).doc;
      verifyActivityPreview(fresh,restored);
      const count=kind=>fresh.nodes.filter(n=>n.type===kind).length;
      expect(count('fork')).toBe(forks);
      expect(count('join')).toBe(joins);
      expect(count('action')).toBe(source.match(/i\d/g).length);
      expect(count('flowFinal')).toBe(joins?0:1);
      for(const n of fresh.nodes.filter(n=>n.type==='flowFinal')){
        expect(fresh.edges.some(e=>e.from===n.id)).toBe(false);
      }
      expect(uml.exportSVG(model.toDrawing(fresh))).not.toMatch(/NaN|Infinity/);
    }
  }
});
it('never grants generic seq compatibility, discards rich inputs or accepts fabricated endpoints',()=>{
  const source='i1 seq i2',b=bind(source,[['p'],['p']],[[0,1]]);
  const context={weakSequence:b,interactions:{i1:{label:'Read'},i2:'Send'}};
  const generate=context=>generateActivityProjection({source,context,name:'Weak'},'smart',uml);
  expect(checkProcessDocument(source,'SD',{}).compatible).toBe(true);
  expect(()=>generate({})).toThrow(/seq/);
  expect(()=>generateProcessDiagram({source,context:{},name:'Weak'},'activity')).toThrow(/seq/);
  expect(()=>generate({...context,options:{dataBindings:{}}})).toThrow();
  expect(()=>generate({...context,interactions:{i2:{outputs:['x : Box']}}})).toThrow();
  expect(()=>generate({...context,weakSequence:{...b,dependencies:[[0,1],[0,1]]}})).toThrow();
  const {input,projection}=generate(context);
  expect(input.nodes.slice(0,2).map(n=>n.label)).toEqual(['Read','Send']);
  projection.graph.edges[0].to='a1';
  expect(()=>freshActivity(projection,'structured',uml)).toThrow();
});
