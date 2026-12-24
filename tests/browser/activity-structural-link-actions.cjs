const assert = require('node:assert/strict');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { verifyProject } = require('./activity-action-semantics.cjs');

module.exports = async session => {
  const { command, evaluate, artifacts, generate, selectNode, state, waitFor, exportData,
    setField, click, undo, redo, scope } = session;
  const action = key => `${scope}#props [data-sem="${key}"]`;
  const choose = (selector, value) => evaluate((selector, value) => {
    const field = document.querySelector(selector);
    field.value = value;
    if (field.value !== value) throw Error('Missing option ' + value);
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }, selector, value);
  const apply = () => click(`${scope}[data-cmd="apply-action"]`);
  const props = field => `${scope}#props [data-field="${field}"]`;
  const fixture = join(artifacts, 'local-activity.json');
  writeFileSync(fixture, JSON.stringify({ lanes: [{ id: 'main', name: '', implicit: true }], nodes: [], edges: [] }));
  const { root } = await command('DOM.getDocument');
  const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector: scope + '#file-input' });
  await command('DOM.setFileInputFiles', { nodeId, files: [fixture] });
  await waitFor('empty Activity', async () => (await state()).nodes.length === 0);

  const addNode = async (kind, pins) => {
    const count = (await state()).nodes.length;
    await click(scope + '[data-action="mode-add-node"]');
    const space = await evaluate(() => {
      const canvas = document.querySelector('.activity-workspace #canvas').getBoundingClientRect();
      for (let y = canvas.top + 100; y < canvas.bottom - 45; y += 15) {
        for (let x = canvas.left + 90; x < canvas.right - 90; x += 15) {
          if ([-90, 0, 90].every(dx => [-40, 0, 40].every(dy =>
            document.elementFromPoint(x + dx, y + dy)?.matches('.lane-body')))) return { x, y };
        }
      }
      return null;
    });
    assert.ok(space, 'free space for the action');
    for (const type of ['mousePressed', 'mouseReleased']) {
      await command('Input.dispatchMouseEvent', { type, button: 'left', clickCount: 1, ...space });
    }
    await waitFor('new action', async () => (await state()).nodes.length === count + 1);
    await choose(props('type'), kind);
    await setField(props('pins'), pins);
  };
  await addNode('structuralFeature', 'in object : Order\nin value : Money\nout result : Money');
  const draft = (await exportData('structural-draft')).nodes[0];
  const [object, value, result] = draft.pins;
  const selectBinding = async (operation, pin) => {
    await choose(action('structuralOperation'), operation);
    await setField(action('featureRef'), 'Order::total');
    await choose(action('objectPinId'), object.id);
    if (pin) await choose(action('structuralValuePinId'), pin.id);
  };
  await selectBinding('read', value);
  await apply();
  assert.equal((await state()).projectionPath, 'none');
  assert.match(await evaluate(() => document.querySelector('.activity-workspace #toast').textContent), /output pin/);
  let previous;
  for (const [operation, pin] of [['read', result], ['write', value], ['add', value], ['remove', value], ['clear']]) {
    await selectBinding(operation, pin);
    await apply();
    const current = await exportData('structural-' + operation);
    assert.deepEqual(current.activityData.graph.nodes[0].structuralFeature, {
      operation, featureRef: 'Order::total', objectPinId: object.id, ...(pin ? { valuePinId: pin.id } : {}),
    });
    assert.equal((await state()).sourceStale, 'false');
    await waitFor('rendered ' + operation, async () => (await state()).nodes[0].label === `«${operation}StructuralFeature»`);
    await undo();
    assert.deepEqual((await exportData('undo-' + operation)).activityData, previous?.activityData);
    await redo();
    assert.deepEqual((await exportData('redo-' + operation)).activityData, current.activityData);
    previous = current;
  }
  await addNode('linkAction', 'in order : Order\nin customer : Customer\nout result : Customer');
  previous = await exportData('link-draft');
  const link = doc => doc.nodes.find(n => n.type === 'linkAction');
  const [order, customer, linkedResult] = link(previous).pins;
  for (const operation of ['create', 'destroy', 'clear', 'read']) {
    await choose(action('linkOperation'), operation);
    await setField(action('associationRef'), 'OrderCustomer');
    if (operation === 'clear') {
      await choose(action('linkObjectPinId'), order.id);
    } else {
      await setField(action('firstEndRef'), 'order');
      await choose(action('firstEndPinId'), order.id);
      await setField(action('secondEndRef'), 'customer');
      await choose(action('secondEndPinId'), operation === 'read' ? linkedResult.id : customer.id);
      if (operation === 'read') await choose(action('linkResultEnd'), 'second');
    }
    await apply();
    const current = await exportData('link-' + operation);
    assert.deepEqual(link(current).linkAction, { operation, associationRef: 'OrderCustomer', ...(operation === 'clear'
      ? { objectPinId: order.id } : { ends: [{ endRef: 'order', pinId: order.id },
        { endRef: 'customer', pinId: operation === 'read' ? linkedResult.id : customer.id }] }),
      ...(operation === 'read' ? { resultEndRef: 'customer' } : {}),
    });
    await waitFor('rendered link ' + operation, async () => (await state()).nodes.some(n => n.id === link(current).id &&
      n.label === (operation === 'clear' ? '«clearAssociation»' : `«${operation}Link»`)));
    await undo();
    assert.deepEqual((await exportData('link-undo-' + operation)).activityData, previous.activityData);
    await redo();
    assert.deepEqual((await exportData('link-redo-' + operation)).activityData, current.activityData);
    previous = current;
  }
  await verifyProject(session, previous);

  assert.equal(await generate('iOrder . iFeature . C', 'smart', {
    interactions: {
      iOrder: { outputs: ['order : Order'] },
      iFeature: { kind: 'structuralFeature', inputs: ['object : Order'], outputs: ['result : Money'],
        structuralFeature: { operation: 'read', featureRef: 'Order::total', objectPin: 'object', valuePin: 'result' } },
    },
    objectFlows: [{ from: 'iOrder', fromPin: 'order', to: 'iFeature', toPin: 'object' }],
  }), null);
  const generated = await exportData('structural-from-pa');
  const feature = generated.nodes.find(n => n.type === 'structuralFeature');
  assert.equal(generated.edges.find(e => e.kind === 'object').targetPin, feature.structuralFeature.objectPinId);
  await selectNode(feature.id);
  await setField(props('pin-name'), 'renamed');
  const renamed = await exportData('structural-pin-renamed');
  assert.deepEqual(renamed.nodes.find(n => n.id === feature.id).structuralFeature, feature.structuralFeature);
  assert.deepEqual(renamed.activityData.graph.edges, generated.activityData.graph.edges);
  await verifyProject(session, renamed, 'structural-native');
};
