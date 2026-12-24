import { expect, it } from 'vitest';
import { actions, validateAction } from '../../src/activity/semanticActions';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { restoreActivity, saveActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { editData } from '../../src/activity/semanticData';
import { loadActivityLib } from './loadActivityLib';
import sample from './actionSample.cjs';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const apply = (n, fields, ids = []) => Object.assign(n, actions.patch(n, key => fields[key], ids));

it.each(['relative','absolute'])('keeps %s trigger separate from the expression', trigger => {
  const n = {type:'acceptTime'};
  apply(n,{trigger,timeExpression:'12:30'});
  expect(n).toEqual({type:'acceptTime',trigger,timeExpression:'12:30',label:(trigger === 'relative' ? 'after ' : 'at ')+'12:30'});
  expect(() => apply(n,{trigger:'other',timeExpression:'x'})).toThrow();
});
it('rejects removed pins, output pins and handler pins without changing the node', () => {
  for (const type of ['send','raise']) {
    const n = {type,pins:[{id:'out',dir:'out'},{id:'handler',dir:'in',role:'exception'}]};
    const old = structuredClone(n);
    for (const id of ['missing','out','handler'])
      expect(() => apply(n,{signalRef:'S',payload:'x',target:'T',exception:'E',valuePinId:id},[id])).toThrow(/input pin/);
    expect(n).toEqual(old);
  }
});
it('rebinds the value without changing the handler pin', () => {
  const n = {type:'raise',pins:[{id:'a',dir:'in',role:'value'},{id:'b',dir:'in'},{id:'c',dir:'in',role:'exception'}]};
  apply(n,{exception:'Timeout',valuePinId:'b'});
  expect(n.pins.map(p => p.role)).toEqual([undefined,'value','exception']);
  expect(n.pins[1].type).toBe('Timeout');
  expect(() => validateAction({...n,pins:[]})).toThrow();
});
it.each(['smart','structured'])('round trips action fields, pins and object flow through %s', layout => {
  const {input,projection} = generateActivityProjection(sample,layout,uml);
  expect(projection.path).toBe('data');
  const {doc} = model.prepare(input);
  const node = type => doc.nodes.find(n => n.type === type);
  const plain = structuredClone(node('action'));
  const send = node('send'), raise = node('raise');
  expect(raise.valuePinId).toBe(raise.pins[0].id);
  apply(node('acceptTime'),{trigger:'relative',timeExpression:'1 h'});
  apply(send,{signalRef:'Confirm',payload:'order.id',target:'User'},[send.pins[0].id]);
  apply(raise,{exception:'Timeout',valuePinId:raise.valuePinId});
  expect(node('action')).toEqual(plain);
  const edited = editData(projection,doc);
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),edited)));
  const restored = restoreActivity(saved,uml);
  const fresh = model.prepare(freshActivity(restored,layout,uml)).doc;
  verifyActivityPreview(fresh,edited);
  expect(fresh.edges.find(e => e.kind === 'object').targetPin).toBe(send.pins[0].id);
  expect(fresh.nodes.find(n => n.type === 'send').pins).toEqual(send.pins);
});

it('preserves native catch edges and handler pins when editing a legacy raise', () => {
  const input = uml.fromProcessAlgebra('([catch["PaymentError": iRefund . C]]: raise["PaymentError"])', {}, 'structured');
  const {doc} = model.prepare(input);
  const edge = doc.edges.find(e => e.kind === 'exception');
  const handler = doc.nodes.find(n => n.id === edge.to);
  const before = structuredClone({edge,handler});
  const raise = doc.nodes.find(n => n.type === 'raise');
  apply(raise,{exception:'Timeout',valuePinId:raise.valuePinId});
  expect({edge,handler}).toEqual(before);
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),null)));
  const restored = model.prepare(saved).doc;
  expect(restored.nodes.find(n => n.id === raise.id)).toMatchObject({exception:'Timeout',valuePinId:raise.valuePinId});
  expect(restored.edges.find(e => e.id === edge.id).targetPin).toBe(edge.targetPin);
});
