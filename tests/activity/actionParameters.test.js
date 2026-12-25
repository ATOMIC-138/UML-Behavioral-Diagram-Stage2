import { applyActivityTransaction } from '../../src/activity/semanticEditing';
import { it, expect } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { editActivityProperty } from '../../src/activity/semanticGuiEditing';
import { actionInput } from '../../src/activity/semanticActionParameters';
import { restoreActivity, saveActivity, freshActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const prepare = input => model.prepare(input).doc;
const editor = { prepare, updateNodeOnly: model.updateNodeOnly };
const project = { name: 'Usage', source: 'iWork . iWork . C', context: { interactions: {
  iWork: { label: 'Work', guard: 'ready', arguments: ['a'], returnValue: 'b', behavior: 'original' },
} } };
function start() {
  const { input, projection } = generateActivityProjection(project, 'smart', uml);
  const doc = prepare(input);
  const [one, two] = doc.nodes.filter(n => n.interaction === 'iWork');
  return { doc, projection, one, two };
}
const edit = (s, type, value) => editActivityProperty(s.projection, s.doc, { nodeId: s.two.id, type, value }, uml, editor);
const value = { id: 'iWork', name: 'Shared', guard: '[again]', operation: 'send',
  arguments: ['x', 'y'], returnValue: 'result', behavior: { reference: 'Pack', expression: 'i1 . C', specification: 'pack' } };

it('keeps arguments and return value on one usage through label edits, save, reload and fresh generation', () => {
  const s = start();
  const read = n => actionInput(s.projection.document, n.id);
  Object.assign(s, edit(s, 'occurrence-label', 'Retry'));
  Object.assign(s, edit(s, 'action-input', value));
  expect(read(s.one)).toMatchObject({ arguments: ['a'], returnValue: 'b', guard: 'ready' });
  expect(read(s.two).occurrence.local).toEqual({ label: 'Retry', arguments: ['x', 'y'], returnValue: 'result' });
  Object.assign(s, edit(s, 'occurrence-label', undefined));
  expect(read(s.two).occurrence.local).toEqual({ arguments: ['x', 'y'], returnValue: 'result' });
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(s.doc), s.projection)));
  const restored = restoreActivity(saved);
  for (const mode of ['smart', 'structured']) {
    const doc = prepare(freshActivity(restored, mode, uml));
    expect(doc.nodes.filter(n => n.interaction === 'iWork').map(n => n.label)).toEqual(['Shared', 'Shared']);
    expect(doc.edges.find(e => e.to === s.two.id).label).toBe('[again]');
    expect(actionInput(restored.document, s.two.id)).toEqual(read(s.two));
    expect(actionInput(restored.document, s.one.id).definition.behavior).toEqual(value.behavior);
  }
  const rebuilt = generateActivityProjection(project, 'smart', uml, { previous: restored });
  expect(actionInput(rebuilt.projection.document, s.two.id)).toEqual(read(s.two));
});

it('clears usage values without losing the label or touching a sibling', () => {
  const s = start();
  Object.assign(s, edit(s, 'occurrence-label', 'Retry'));
  Object.assign(s, edit(s, 'action-input', { id: 'iWork', name: 'Shared' }));
  const read = n => actionInput(s.projection.document, n.id);
  expect(read(s.two).occurrence.local).toEqual({ label: 'Retry' });
  expect(read(s.two).guard).toBeUndefined();
  expect(read(s.one)).toMatchObject({ arguments: ['a'], guard: 'ready', returnValue: 'b' });
});

it('rejects invalid guards, cross-interaction writes and corrupt stored values', () => {
  const s = start();
  const before = structuredClone(s.projection.document);
  for (const patch of [{ guard: '[]' }, { id: 'iOther' }, { behavior: { reference: 7 } }]) {
    expect(() => edit(s, 'action-input', { ...value, ...patch })).toThrow();
  }
  expect(s.projection.document).toEqual(before);
  const snapshot = saveActivity(model.serialize(s.doc), s.projection);
  snapshot.activitySemantic.document.nodes.find(n => n.id === s.two.id).occurrence.local.arguments = [5];
  expect(() => restoreActivity(snapshot)).toThrow();
});

it('preserves all object annotations when the receiving usage changes its guard and parameters',()=>{
  const flow={selectionBehavior:{id:'s',reference:'first'},transformationBehavior:{reference:'decode',sourceType:'Packet',resultType:'Message'},
    weight:'count',rateKind:'continuous',rate:'3',units:'Hz'};
  const {input,projection}=generateActivityProjection({name:'Mix',source:'iSend . iWork . C',context:{
    interactions:{iSend:{outputs:['data : Packet']},iWork:{inputs:['value : Message'],arguments:['before']}},
    objectFlows:[{from:'iSend',to:'iWork',fromPin:'data',toPin:'value',...flow}]
  }},'smart',uml);
  const doc=prepare(input);
  const two=doc.nodes.find(n=>n.interaction==='iWork');
  doc.edges.find(e=>e.kind==='object').constraint='{batch}';
  const tx=applyActivityTransaction(projection.document,[{type:'edge-text',edgeId:doc.edges.find(e=>e.kind==='object').id,field:'constraint',value:'{batch}'}]);
  expect(tx.ok).toBe(true);
  const next=edit({projection:{...projection,document:tx.document},doc,two},'action-input',value);
  const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(next.doc),next.projection))),uml);
  for(const layout of ['smart','structured']){
    const fresh=prepare(freshActivity(saved,layout,uml));
    expect(fresh.edges.find(e=>e.kind==='object')).toMatchObject({...flow,constraint:'{batch}'});
    expect(actionInput(saved.document,two.id)).toMatchObject({arguments:['x','y'],guard:'again'});
  }
});
