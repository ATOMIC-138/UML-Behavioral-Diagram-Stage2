import {it,expect} from 'vitest';
import sample from './structuredSample.cjs';
import {loadActivityLib} from './loadActivityLib';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {editData} from '../../src/activity/semanticData';
import {saveActivity,restoreActivity,freshActivity} from '../../src/activity/semanticPersistence';
const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
function start(){
  const {input,projection}=generateActivityProjection(structuredClone(sample),'smart',uml);
  expect(projection.path).toBe('data');
  return {projection,doc:model.prepare(input).doc};
}
it.each(['smart','structured'])('retains a declared activity input on a nested boundary in %s', layout => {
  const project = structuredClone(sample);
  const data = project.context.options.dataBindings;
  data.activity = { version: 1, id: 'orders', name: 'Orders',
    parameters: [{ id: 'item', name: 'Input item', direction: 'in', typeId: 'Item' }] };
  data.nodes.push({ id: 'source', type: 'object', parameterId: 'item' });
  const entry = data.edges.find(e => e.id === 'enter');
  Object.assign(entry, { from: 'source', weight: '2', probability: 0 });
  const { input, projection } = generateActivityProjection(project, layout, uml);
  const doc = model.prepare(input).doc;
  const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), projection)));
  const restored = restoreActivity(file, uml);
  const rebuilt = model.prepare(freshActivity(restored, layout, uml)).doc;
  expect(rebuilt.meta.activity).toEqual(data.activity);
  expect(rebuilt.edges.find(e => e.id === 'enter')).toMatchObject(entry);
  expect(restored.graph.structured.find(g => g.id === 'outer').external).toContain('enter');
  expect(editData(restored, rebuilt).graph).toEqual(projection.graph);
  rebuilt.meta.activity.parameters[0].direction = 'out';
  expect(() => editData(restored, rebuilt)).toThrow();
});

it.each(['smart','structured'])('preserves nested ownership and boundary links without geometry %s',layout=>{
  const {doc,projection}=start();
  doc.regions[1].label='Checked';
  const changed=editData(projection,doc);
  const file=JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),changed)));
  const restored=restoreActivity(file,uml);
  expect(restored.graph).toEqual(changed.graph);
  const [outer,inner]=restored.graph.structured;
  expect(inner.parent).toBe('outer');
  expect(inner.internal).toEqual(expect.arrayContaining(['read','write',doc.edges.find(e=>e.from==='n2'&&e.to==='n3').id]));
  expect(outer.external).toEqual(expect.arrayContaining(['enter','leave']));
  expect(outer.internal).toEqual(expect.arrayContaining(['passIn','passOut']));
  const input=freshActivity(restored,layout,uml);
  expect(input.nodes.every(n=>n.x===undefined)).toBe(true);
  expect(input.edges.every(e=>e.waypoints===undefined)).toBe(true);
  const rebuilt=model.prepare(input).doc;
  verifyActivityPreview(rebuilt,restored);
  const box=uml.regionBox(rebuilt,rebuilt.regions.find(r=>r.id==='outer'));
  const supply=rebuilt.nodes.find(n=>n.interaction==='i1');
  expect(supply.y+supply.height).toBeLessThan(box.y);
  expect(rebuilt.nodes.find(n=>n.interaction==='i4').y).toBeGreaterThan(box.y+box.height);
  const svg=uml.exportSVG(model.toDrawing(rebuilt));
  for(const id of ['outer-in','inner-in','inner-out','outer-out','enter','passIn','passOut','leave','Checked'])expect(svg).toContain(id);
  file.activityData.graph.structured[1].parent=null;
  expect(()=>restoreActivity(file,uml)).toThrow();
});
it.each([
 ['cycle',d=>d.regions[1].members.push('outer')],
 ['two owners',d=>d.regions[0].members.push('n2')],
 ['missing member',d=>d.regions[1].members.push('missing')],
 ['empty name',d=>d.regions[1].label=' '],
 ['orphan pin',d=>d.regions[0].pins.shift()],
 ['wrong side',d=>d.edges.find(e=>e.id==='read').sourcePin='inner-out'],
 ['skipped boundary',d=>Object.assign(d.edges.find(e=>e.id==='enter'),{to:'inner',targetPin:'inner-in'})]
])('rejects %s transaction',(_,change)=>{
  const {projection,doc}=start(), before=structuredClone(projection);
  change(doc);
  expect(()=>editData(projection,doc)).toThrow();
  expect(projection).toEqual(before);
});
