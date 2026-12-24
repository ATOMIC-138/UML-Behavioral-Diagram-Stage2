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
  for (const body of ['i2 . i3 . C','((i2 . C) alt [ok, else] (i3 . 0))','(loop[again]: i2 . C)']) {
    it(layout+' keeps loop topology and transaction '+body,()=>{
      const {doc,projection}=start(layout,'i1 . C >> (loop(1,3)[retry]: '+body+') >> i4 . C',{});
      expect(projection.path).toBe('branches');
      const loop=projection.graph.branches.at(-1);
      expect(loop.kind).toBe('loop');
      const [bodyArm,exitArm]=loop.operands;
      const flow=id=>doc.edges.find(e=>e.id===id);
      const test=flow(bodyArm.entryEdgeId);
      expect(test).toMatchObject({from:loop.head,to:bodyArm.entry,label:'[retry]',constraint:'{min = 1, max = 3}'});
      expect(flow(exitArm.entryEdgeId).label).toBe('[else]');
      expect(bodyArm.exitIds.length).toBeGreaterThan(0);
      for(const id of bodyArm.exitIds) expect(flow(id).to).toBe(loop.tail);
      test.label='[repeat]';
      test.constraint='{max = 7}';
      const next=editBranches(projection,doc);
      const restored=restoreActivity(save(doc,next),uml);
      expect(restored.graph).toEqual(next.graph);
      const rebuilt=model.prepare(freshActivity(restored,layout,uml)).doc;
      verifyActivityPreview(rebuilt,restored);
      expect(uml.exportSVG(model.toDrawing(rebuilt))).toContain('max = 7');
      delete test.constraint;
      expect(editBranches(next,doc).graph.edges.find(e=>e.id===test.id).constraint).toBeUndefined();
    });
  }
}
it('rejects reversed bounds, missing tests, rewired back edges and changed else',()=>{
  const {doc,projection}=start('smart','(loop[retry]: i1 . C) >> i2 . C',{});
  const before=structuredClone(projection);
  const [body,exit]=projection.graph.branches[0].operands;
  for(const [id,patch] of [[body.entryEdgeId,{constraint:'{min = 7, max = 2}'}],[body.entryEdgeId,{label:''}],
    [body.exitIds[0],{to:body.entry}],[exit.entryEdgeId,{label:'[other]'}]]){
    const bad=structuredClone(doc);
    Object.assign(bad.edges.find(e=>e.id===id),patch);
    expect(()=>editBranches(projection,bad)).toThrow();
    expect(projection).toEqual(before);
  }
});
