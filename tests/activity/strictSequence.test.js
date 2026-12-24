import { describe, expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { editBranches } from '../../src/activity/semanticBranches';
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

for (const layout of ['smart','structured']) {
  it('binds repeated uses and compound boundaries in '+layout,()=>{
    const pa='((i1 strict i1 . C) alt [go, else] C) >> fork(i2 . C, i3 . C, i4 . 0) >> join >> ([activityFinal]: i5 . 0)';
    const {doc,projection}=start(layout,pa,{interactions:{i1:'Same',i2:'Same'}});
    expect(projection.path).toBe('branches');
    const seq=projection.strictSequences;
    expect(new Set(seq.map(s=>s.operator))).toEqual(new Set(['strict','.','>>']));
    const uses=doc.nodes.filter(n=>n.interaction==='i1');
    expect(uses).toHaveLength(2);
    const strict=seq.find(s=>s.operator==='strict');
    expect(strict.operands.map(o=>o.entry)).toEqual(uses.map(n=>n.id));
    const chain=seq.find(s=>s.operator==='>>');
    expect(chain.operands.map(o=>o.entry)).toEqual(['decision','fork','join','action'].map(k=>
      k==='action'?doc.nodes.find(n=>n.interaction==='i5').id:ofKind(doc,k).id));
    expect(chain.operands[1].exits).toHaveLength(2);
    expect(chain.flows).toHaveLength(4);
    expect(chain.operands[0].exits).toEqual([ofKind(doc,'merge').id]);
    expect(doc.edges.filter(e=>chain.flows.includes(e.id)&&e.to===ofKind(doc,'join').id)).toHaveLength(2);
    expect(doc.edges.some(e=>doc.nodes.some(n=>n.type.endsWith('Final')&&n.id===e.from))).toBe(false);
    const edge=doc.edges.find(e=>e.id===strict.flows[0]);
    edge.constraint='{batch}';
    const changed=editBranches(projection,doc);
    const file=save(doc,changed);
    const restored=restoreActivity(file,uml);
    expect(restored.strictSequences).toEqual(seq);
    const fresh=model.prepare(freshActivity(restored,layout,uml)).doc;
    verifyActivityPreview(fresh,restored);
    expect(fresh.edges.find(e=>e.id===edge.id)).toMatchObject({constraint:'{batch}',to:edge.to});
    file.activityBranches.strictSequences[0].operands[0].entry='invalid';
    expect(()=>restoreActivity(file,uml)).toThrow(/strict sequence/);
  });
  it('preserves a parallel join before an alternative '+layout,()=>{
    const {projection}=start(layout,'((i1 . C) par (i2 . C)) >> ((i3 . C) alt (i4 . C))',{});
    const seq=projection.strictSequences.find(s=>s.operator==='>>');
    expect(projection.graph.edges.find(e=>e.id===seq.flows[0])).toMatchObject({
      from:seq.operands[0].exits[0],to:seq.operands[1].entry});
  });
}
it('rejects unreachable suffixes and unsupported weak sequencing',()=>{
  for(const pa of ['(i1 . 0) >> i2 . C','i1 seq i2 . C']) expect(()=>start('smart',pa,{})).toThrow();
});

for(const layout of ['smart','structured']) {
  it('imports shared AD bare actions on both sides of compounds '+layout,()=>{
    const pa='(i1 alt [yes, else] i2) strict (i3 par i4) . i1 >> i5';
    const {doc,projection}=start(layout,pa,{});
    const [seq]=projection.strictSequences;
    expect(seq.operators.map(o=>o.operator)).toEqual(['strict','.','>>']);
    expect(seq.operands).toHaveLength(4);
    expect(seq.flows).toHaveLength(3);
    expect(new Set(seq.operands.map(o=>o.id)).size).toBe(4);
    for(const [i,id] of seq.flows.entries()){
      expect(doc.edges.find(e=>e.id===id)).toMatchObject({from:seq.operands[i].exits[0],to:seq.operands[i+1].entry});
    }
    const restored=restoreActivity(save(doc,projection),uml);
    verifyActivityPreview(model.prepare(freshActivity(restored,layout,uml)).doc,restored);
  });
  it('keeps bare linear occurrences separate '+layout,()=>{
    const {doc,projection}=start(layout,'i1 strict i1 >> i2',{});
    expect(projection.path).toBe('semantic');
    expect(new Set(projection.bindings.map(b=>b.usageId)).size).toBe(3);
    const restored=restoreActivity(save(doc,projection),uml);
    verifyActivityPreview(model.prepare(freshActivity(restored,layout,uml)).doc,restored);
  });
}
