const assert = require('node:assert/strict');

// Local PA occurrences, pending the external IUT adapter.
module.exports = async function scenarioA({ generate, state, click, scope, selectNode, exportData, evaluate, valueOf, undo, redo, download, setField, prop, selectEdge, moveEdgeRoute }) {
  assert.equal(await generate('iWork . iWork . iCheck . iRecover . C', 'smart'), null);
  const [first, second, check, recover] = (await state()).nodes.filter(n => n.kind === 'action');
  // Separate the two destinations so both routes have exposed handles.
  await selectNode(recover.id);
  await setField(prop('x'), '300');
  await click(scope + '[data-action=fit]');
  await click(scope + '[data-action=mode-connect]');
  await selectNode(second.id);
  await selectNode(recover.id);
  const base = await exportData('interrupt-base');
  const exits = base.edges.filter(e => e.from === second.id);
  assert.equal(exits.length, 2);
  const cancel = exits.find(e => e.to === recover.id).id;
  const normal = exits.find(e => e.to === check.id).id;
  const usage = base.nodes.find(n => n.id === second.id).usageId;
  const verify = async (exitId, name) => {
    const saved = await exportData(name);
    const doc = saved.activitySemantic.document;
    assert.equal((await state()).semanticStatus, 'synced');
    assert.equal(doc.interruptBindings.length, 1);
    const [binding] = doc.interruptBindings;
    assert.equal(binding.triggerUsageId, usage);
    assert.equal(binding.exitEdgeId, exitId);
    assert.equal(binding.handlerNodeId, exits.find(e => e.id === exitId).to);
    assert.deepEqual(saved.edges.map(e => [e.id, e.from, e.to]), base.edges.map(e => [e.id, e.from, e.to]));
    assert.deepEqual((await state()).edges.filter(e => e[1] === 'interrupt').map(e => e[0]), [exitId]);
    const extraSegments = await evaluate(ids => ids.map(id => {
      const canvas = document.querySelector('.activity-workspace #canvas');
      const segments = selector => canvas.querySelector(selector).getAttribute('d').split('L').length;
      return segments('[data-layer=edges] [data-edge="' + id + '"]') - segments('.edge-hit[data-id="' + id + '"]');
    }), [normal, cancel]);
    assert.deepEqual(extraSegments, exitId === normal ? [4, 0] : [0, 4]);
    return binding;
  };
  await selectNode(first.id);
  await click(scope + '[data-cmd=new-region][data-kind=interruptible]');
  await click(scope + '[data-member][value="' + first.id + '"]');
  assert.equal(await evaluate(() => document.querySelector('#interrupt-apply').disabled), true);
  await click(scope + '[data-member][value="' + first.id + '"]');
  await click(scope + '[data-member][value="' + second.id + '"]');
  await evaluate((usage, exit) => {
    document.querySelector('#interrupt-trigger').value = usage;
    document.querySelector('#interrupt-exit').value = exit;
  }, usage, cancel);
  await click(scope + '#interrupt-apply');
  await setField(prop('padding'),'4');
  assert.equal((await exportData('resized')).regions[0].padding,4);
  const before = await verify(cancel, 'interrupt-bound');
  const moveAndRoute = async (id, name) => {
    for (const node of [first, second]) {
      await selectNode(node.id);
      const x = Number(await valueOf(prop('x')));
      await setField(prop('x'), String(x + 24));
      assert.equal(Number(await valueOf(prop('x'))), x + 24);
    }
    await click(scope + '[data-action=fit]');
    await moveEdgeRoute(cancel);
    await moveEdgeRoute(normal);
    const binding = await verify(id, name);
    await download('export-svg', '.svg', name);
    return binding;
  };
  assert.deepEqual(await moveAndRoute(cancel, 'scenario-a-before'), before);
  await selectNode(second.id);
  await click(scope + '[data-cmd=edit-interrupt]');
  assert.equal(await valueOf(scope + '#interrupt-region'), before.regionId);
  await evaluate(id => { document.querySelector('#interrupt-exit').value = id; }, normal);
  await click(scope + '#interrupt-apply');
  const after = await verify(normal, 'interrupt-switched');
  assert.equal(after.id, before.id);
  await undo();
  assert.deepEqual(await verify(cancel, 'interrupt-undo'), before);
  await redo();
  assert.deepEqual(await verify(normal, 'interrupt-redo'), after);
  await selectNode(second.id);
  await click(scope + '[data-cmd=edit-interrupt]');
  await click(scope + '#interrupt-remove');
  const removed = await exportData('ordinary-exits');
  assert.deepEqual(removed.edges.filter(e=>[cancel,normal].includes(e.id)).map(e=>e.kind),['control','control']);
  await undo();
  assert.deepEqual(await verify(normal,'restored-role'),after);
  for (const id of [cancel, normal]) {
    await selectEdge(id);
    await click(scope + '[data-cmd=reset-edge]');
  }
  assert.deepEqual(await moveAndRoute(normal, 'scenario-a-after'), after);
  const file = await download('export-json', '.json', 'scenario-a-original');
  console.log('PASS Scenario A Inspector, second usage, two exits, Undo/Redo');
  return file;
};
