import { expect, it } from 'vitest';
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
const choices = doc => doc.edges.filter(e => e.from === ofKind(doc, 'decision').id);


const pa = '((i1 . C) alt [yes, else] C) >> i2 . ©';
for (const layout of ['smart','structured']) {
  for (const source of [pa, '((i1 . 0) alt [yes, else] C) >> i2 . C',
    '((i1 . C) alt C alt C) >> i2 . C',
    '(((i1 . C) alt [yes, else] C) alt [left, right] (i3 . C)) >> i2 . C']) {
    it(layout + ' restores bypass ' + source, () => {
      const {doc,projection} = start(layout,source,{interactions:{i1:'Same',i2:'Same',i3:'Same'}});
      const [one,two] = choices(doc);
      const old = one.to;
      [one.to,two.to] = [two.to,one.to];
      one.constraint = '{limit}';
      one.weight = '2';
      one.probability = 0.4;
      const changed = editBranches(projection,doc);
      const restored = restoreActivity(save(doc,changed),uml);
      expect(restored.graph).toEqual(changed.graph);
      const fresh = model.prepare(freshActivity(restored,layout,uml)).doc;
      verifyActivityPreview(fresh,restored);
      expect(fresh.edges.find(e=>e.id===one.id)).toMatchObject({to:one.to,constraint:'{limit}',weight:'2',probability:0.4});
      expect(fresh.edges.find(e=>e.id===two.id)).toMatchObject({to:old});
      for (const edge of [one,two]) expect(fresh.edges.find(e=>e.id===edge.id).label).toBe(edge.label);
      expect(changed.graph.branches[0].operands.some(o=>!o.entry && o.exitIds.includes(one.id))).toBe(true);
    });
  }
}
it('rejects missing and foreign exits without mutating the projection',()=>{
  const {doc,projection} = start('smart',pa,{});
  const before = structuredClone(projection);
  const [one,two] = choices(doc);
  for (const id of [one.to,ofKind(doc,'initial').id,'missing']) {
    two.to=id;
    expect(()=>editBranches(projection,doc)).toThrow();
    expect(projection).toEqual(before);
  }
});
