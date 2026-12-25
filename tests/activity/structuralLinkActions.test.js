import { expect, it } from 'vitest';
import { actions } from '../../src/activity/semanticActions';
import { editData } from '../../src/activity/semanticData';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const source = 'iOrder . iFeature . C';
const context = {
  interactions: {
    iOrder: { outputs: ['order : Order'] },
    iFeature: {
      kind: 'structuralFeature', inputs: ['object : Order', 'value : Money'], outputs: ['result : Money'],
      structuralFeature: { operation: 'read', featureRef: 'Order::total', objectPin: 'object', valuePin: 'result' },
    },
  },
  objectFlows: [{ from: 'iOrder', fromPin: 'order', to: 'iFeature', toPin: 'object' }],
};

const apply = (node, fields) => Object.assign(node, actions.patch(node, key => fields[key], []));

it.each(['read', 'write', 'add', 'remove', 'clear'])('binds pins for structural feature %s', operation => {
  const { input } = generateActivityProjection({ source, context }, 'smart', uml);
  const node = input.nodes.find(n => n.type === 'structuralFeature');
  const [object, value, result] = node.pins;
  const fields = { structuralOperation: operation, featureRef: ' Order::total ', objectPinId: object.id };
  const pin = operation === 'read' ? result.id : value.id;
  apply(node, { ...fields, structuralValuePinId: pin });
  expect(node.structuralFeature).toEqual({ operation, featureRef: 'Order::total', objectPinId: object.id,
    ...(operation === 'clear' ? {} : { valuePinId: pin }) });
  const before = structuredClone(node);
  expect(() => apply(node, { ...fields, featureRef: '', structuralValuePinId: pin })).toThrow(/feature reference/);
  expect(() => apply(node, { ...fields, objectPinId: result.id, structuralValuePinId: pin })).toThrow(/input pin/);
  if (operation !== 'clear') {
    expect(() => apply(node, { ...fields, structuralValuePinId: operation === 'read' ? value.id : result.id })).toThrow(/pin for the value/);
  }
  expect(node).toEqual(before);
});

it('round trips the original flow and edited structural feature through save, reopen and both layouts', () => {
  const { input, projection } = generateActivityProjection({ source, context }, 'structured', uml);
  expect(projection.path).toBe('data');
  const { doc } = model.prepare(input);
  const node = doc.nodes.find(n => n.type === 'structuralFeature');
  const [object, value] = node.pins;
  expect(node.structuralFeature.valuePinId).toBe(node.pins[2].id);
  apply(node, { structuralOperation: 'write', featureRef: 'Order::balance', objectPinId: object.id, structuralValuePinId: value.id });
  expect(() => actions.validateAction({ ...node, pins: [object] })).toThrow(/input pin for the value/);
  expect(() => actions.validateAction({ ...node, structuralFeature: { ...node.structuralFeature, valuePinId: object.id } })).toThrow(/different/);
  const edited = editData(projection, doc);
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited)));
  const restored = restoreActivity(saved, uml);
  expect(restored).toEqual(edited);
  for (const mode of ['smart', 'structured']) {
    const { doc: fresh } = model.prepare(freshActivity(restored, mode, uml));
    verifyActivityPreview(fresh, edited);
    expect(fresh.edges.find(e => e.kind === 'object').targetPin).toBe(object.id);
    expect(fresh.nodes.find(n => n.id === node.id).structuralFeature).toEqual(node.structuralFeature);
  }
});

const linkContext = {
  interactions: {
    iOrder: { outputs: ['order : Order'] },
    iLink: {
      kind: 'linkAction', inputs: ['order : Order', 'customer : Customer'], outputs: ['result : Customer'],
      linkAction: { operation: 'read', associationRef: 'OrderCustomer', resultEndRef: 'customer',
        ends: [{ endRef: 'order', pin: 'order' }, { endRef: 'customer', pin: 'result' }] },
    },
  },
  objectFlows: [{ from: 'iOrder', fromPin: 'order', to: 'iLink', toPin: 'order' }],
};

it.each(['create', 'destroy', 'read', 'clear'])('retains association and pin identities for %s link', operation => {
  const { input, projection } = generateActivityProjection({ source: 'iOrder . iLink . C', context: linkContext }, 'smart', uml);
  expect(projection.path).toBe('data');
  const { doc } = model.prepare(input);
  const node = doc.nodes.find(n => n.type === 'linkAction');
  const [order, customer, result] = node.pins;
  expect(node.linkAction.ends[1].pinId).toBe(result.id);
  const fields = { linkOperation: operation, associationRef: ' OrderCustomer ', firstEndRef: 'order',
    firstEndPinId: order.id, secondEndRef: 'customer', secondEndPinId: operation === 'read' ? result.id : customer.id,
    linkResultEnd: 'second', linkObjectPinId: order.id };
  apply(node, fields);
  expect(node.linkAction).toEqual({ operation, associationRef: 'OrderCustomer', ...(operation === 'clear'
    ? { objectPinId: order.id } : { ends: [{ endRef: 'order', pinId: order.id }, { endRef: 'customer', pinId: fields.secondEndPinId }] }),
    ...(operation === 'read' ? { resultEndRef: 'customer' } : {}),
  });
  const edited = editData(projection, doc);
  const restored = restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited))), uml);
  for (const mode of ['smart', 'structured']) {
    const { doc: fresh } = model.prepare(freshActivity(restored, mode, uml));
    verifyActivityPreview(fresh, edited);
    expect(fresh.edges.find(e => e.kind === 'object').targetPin).toBe(order.id);
  }
});

it('rejects duplicate ends, reused pins, a missing read end and exception pins atomically', () => {
  const { input } = generateActivityProjection({ source: 'iOrder . iLink . C', context: linkContext }, 'smart', uml);
  const node = input.nodes.find(n => n.type === 'linkAction');
  const [order, customer, result] = node.pins;
  node.pins.push({ id: 'handler', dir: 'in', role: 'exception' });
  const before = structuredClone(node);
  const fields = { linkOperation: 'create', associationRef: 'OrderCustomer', firstEndRef: 'order',
    firstEndPinId: order.id, secondEndRef: 'customer', secondEndPinId: customer.id };
  for (const [changes, message] of [
    [{ secondEndRef: 'order' }, /distinct association end/],
    [{ secondEndPinId: order.id }, /different pin/],
    [{ secondEndPinId: 'handler' }, /input pin for customer/],
    [{ linkOperation: 'read', linkResultEnd: '' }, /one result end/],
    [{ linkOperation: 'read', linkResultEnd: 'first', secondEndPinId: result.id }, /output pin for order/],
  ]) expect(() => apply(node, { ...fields, ...changes })).toThrow(message);
  expect(node).toEqual(before);
  apply(node, { ...fields, linkOperation: 'read', linkResultEnd: 'first', firstEndPinId: result.id });
  expect(node.linkAction.resultEndRef).toBe('order');
});
