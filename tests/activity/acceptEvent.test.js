import {expect, it} from 'vitest';
import {actions, validateAction} from '../../src/activity/semanticActions';
import {generateActivityProjection, verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {editData} from '../../src/activity/semanticData';
import {freshActivity, restoreActivity, saveActivity} from '../../src/activity/semanticPersistence';
import {loadActivityLib} from './loadActivityLib';
import sample from './acceptEventSample.cjs';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const update = (node, eventRef, resultPinId) =>
  actions.patch(node, key => ({eventRef, resultPinId})[key], []);

it.each(['smart','structured'])('binds only the edited occurrence through %s', layout => {
  const {input,projection} = generateActivityProjection(sample,layout,uml);
  expect(projection.path).toBe('data');
  const {doc} = model.prepare(input);
  const [first,second] = doc.nodes.filter(n => n.type === 'accept');
  expect(first.acceptEvent).toEqual({eventRef:'iReceive',nodeId:first.id,interactionId:'iReceive'});
  const pin = second.pins[1];
  Object.assign(second,update(second,'OrderReady',pin.id));
  expect(first.acceptEvent.eventRef).toBe('iReceive');
  expect(second.acceptEvent).toEqual({eventRef:'OrderReady',nodeId:second.id,interactionId:'iReceive',resultPinId:pin.id});
  const edited = editData(projection,doc);
  const snapshot = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),edited)));
  const restored = restoreActivity(snapshot,uml);
  const fresh = model.prepare(freshActivity(restored,layout,uml)).doc;
  verifyActivityPreview(fresh,edited);
  expect(fresh.nodes.find(n => n.id === second.id).acceptEvent).toEqual(second.acceptEvent);
  expect(() => update(second,'OrderReady',first.pins[0].id)).toThrow(/output pin/);
  expect(() => validateAction({...second,pins:[]})).toThrow(/output pin/);
  expect(() => validateAction({...second,id:first.id})).toThrow(/occurrence/);
});
it('supports old unbound nodes and refuses empty events or input pins', () => {
  const n = {type:'accept',id:'a',pins:[{id:'p',dir:'in'}]};
  expect(() => validateAction(n)).not.toThrow();
  expect(update(n,'Ready','').acceptEvent).toEqual({nodeId:'a',eventRef:'Ready'});
  expect(() => update(n,' ','')).toThrow();
  expect(() => update(n,'Ready','p')).toThrow();
});
it.each(['accept','interrupt'])('keeps a %s handler separate from a standalone action', kind => {
  const doc = uml.fromProcessAlgebra('(['+kind+'[iEvent: iHandle . C]]: iWork . C)',{},'smart');
  const trigger = doc.nodes.find(n => n.interaction === 'iEvent');
  expect(trigger.handlerTrigger).toBe(true);
  expect(trigger.acceptEvent).toBeUndefined();
  expect(() => update(trigger,'New','')).toThrow(/Handler/);
  expect(doc.edges.find(e => e.from === trigger.id).kind).toBe(kind === 'interrupt' ? 'interrupt' : 'control');
});
