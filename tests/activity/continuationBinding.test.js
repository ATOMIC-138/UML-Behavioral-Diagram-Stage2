import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { branchGraph } from '../../src/activity/semanticBranches';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const source = '((i1 . C) alt (i2 . 0) alt (i3 . C)) >> fork(i4 . C, i5 . C, i6 . 0) >> join[ready] >> ([activityFinal]: i7 . 0)';
const context = { interactions: { i1: { guard: 'yes' }, i2: { guard: 'no' }, i3: { guard: 'else' } } };
function start(layout = 'smart', pa = source, definitions = context) {
  const { input, projection } = generateActivityProjection({ name: 'C', source: pa, context: definitions }, layout, uml);
  const doc = model.prepare(input).doc;
  verifyActivityPreview(doc, projection);
  return { doc, projection };
}
const save = (doc, projection) => JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), projection)));
const ofKind = (doc, kind) => doc.nodes.find(n => n.type === kind);

for (const mode of ['smart','structured']) {
  for (const symbol of ['C','©']) {
    it(mode+' shares a single exposed connector across nested '+symbol,()=>{
      const pa = '(((i1 . C) alt [yes, else] '+symbol+') par (i2 . '+symbol+')) >> i3 . '+symbol;
      const {doc,projection} = start(mode,pa,{});
      expect(projection.path).toBe('branches');
      const restored = restoreActivity(save(doc,projection),uml);
      const fresh = model.prepare(freshActivity(restored,mode,uml)).doc;
      verifyActivityPreview(fresh,restored);
      const connectors = fresh.nodes.filter(n=>n.type==='connector');
      expect(connectors).toHaveLength(1);
      const connector = connectors[0];
      expect(connector).toMatchObject({id:ofKind(doc,'connector').id,label:'C',continuation:true});
      const reaches = (from,to)=>expect(fresh.edges.some(e=>e.from===from.id && e.to===to.id)).toBe(true);
      const last = fresh.nodes.find(n=>n.interaction==='i3');
      reaches(ofKind(fresh,'merge'),ofKind(fresh,'join'));
      reaches(ofKind(fresh,'join'),last);
      reaches(last,connector);
      expect(fresh.edges.some(e=>e.from===connector.id)).toBe(false);
    });
    it(mode+' consumes '+symbol+' before local termination',()=>{
      const {doc,projection}=start(mode,'((i1 . 0) alt [stop, else] '+symbol+') >> i2 . 0',{});
      const fresh=model.prepare(freshActivity(restoreActivity(save(doc,projection),uml),mode,uml)).doc;
      verifyActivityPreview(fresh,projection);
      expect(ofKind(fresh,'connector')).toBeUndefined();
      expect(fresh.nodes.filter(n=>n.type==='flowFinal')).toHaveLength(2);
      expect(fresh.edges.find(e=>e.label==='[else]').to).toBe(fresh.nodes.find(n=>n.interaction==='i2').id);
    });
  }
}
it('rejects a duplicated, outgoing or relabelled continuation',()=>{
  const {doc,projection}=start('smart','(i1 . C) alt [yes, else] C',{});
  const check=()=>branchGraph(doc,projection.graph.branches);
  const node=ofKind(doc,'connector');
  doc.nodes.push({...node,id:'extra'});
  expect(check).toThrow(/continuation/);
  doc.nodes.pop();
  doc.edges.push({id:'illegal',kind:'control',from:node.id,to:ofKind(doc,'initial').id});
  expect(check).toThrow(/continuation/);
  doc.edges.pop();
  node.label='Final';
  expect(check).toThrow(/continuation/);
});
