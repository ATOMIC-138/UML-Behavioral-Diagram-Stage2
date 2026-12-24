import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { dataExample } from '../../src/activity/dataExample';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { editData } from '../../src/activity/semanticData';
import { restoreActivity, saveActivity, freshActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
function sample() {
  const { input, projection } = generateActivityProjection({ ...dataExample, source:dataExample.pa }, 'smart', uml);
  return { doc:model.prepare(input).doc, projection };
}
const rows = [
  ['items','in','consume','collect','web','webOrder'],
  ['results','out','produce','archive','queue',undefined],
];
for (const [id,dir,inside,outside,peer,pinId] of rows) {
  it(id + ' preserves both bindings and stable flow IDs through model-only regeneration', () => {
    const {doc,projection} = sample();
    const node = doc.nodes.find(n => n.id === id);
    const body = doc.nodes.find(n => n.interaction === 'iWork');
    const extra = { ...body.pins.find(p => p.dir === dir), id:'other', name:'alternate' };
    model.setPins(doc,body.id,[...body.pins,extra]);
    const edge = doc.edges.find(e => e.id === inside);
    edge.constraint = '{keep}';
    model.bindExpansion(doc,id,'element',inside,body.id,extra.id);
    model.bindExpansion(doc,id,'collection',outside,peer,pinId);
    node.boundary.collection = 'renamed';
    const edited = editData(projection,doc);
    const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),edited)));
    const only = { ...restoreActivity(saved), source:'',contextKey:'{}' };
    for (const layout of ['smart','structured']) {
      const rebuilt = model.prepare(freshActivity(only,layout,{})).doc;
      expect(rebuilt.nodes.find(n => n.id === id).boundary).toEqual(node.boundary);
      const [element,collection] = model.expansionBindings(rebuilt,id);
      expect(element.choices[element.selected]).toMatchObject({nodeId:body.id,pinId:'other'});
      expect(collection.choices[collection.selected].nodeId).toBe(peer);
      expect(collection.choices[collection.selected].pinId).toBe(pinId);
      expect(rebuilt.edges.find(e => e.id === inside).constraint).toBe('{keep}');
      expect([element.edgeId,collection.edgeId]).toEqual([inside,outside]);
    }
  });
  it(id + ' rejects wrong side, direction and unrelated edge without mutations', () => {
    const {doc} = sample();
    const body = doc.nodes.find(n => n.interaction === 'iWork');
    const before = structuredClone(doc);
    for (const args of [['element',inside,body.id,body.pins.find(p => p.dir !== dir).id],
      ['collection',outside,body.id],['element',inside,'queue'],['element','deskFlow',body.id]]) {
      expect(() => model.bindExpansion(doc,id,...args)).toThrow();
    }
    expect(doc).toEqual(before);
  });
  it(id + ' can bind an unconnected boundary without duplicating existing flows', () => {
    const {doc,projection} = sample();
    for (const edgeId of [inside,outside]) model.deleteEdge(doc,edgeId);
    for (const row of model.expansionBindings(doc,id)) {
      expect(row.selected).toBe(-1);
      const {nodeId,pinId} = row.choices[0];
      model.bindExpansion(doc,id,row.side,undefined,nodeId,pinId);
    }
    expect(editData(projection,doc).graph.edges.length).toBe(projection.graph.edges.length);
  });
}
