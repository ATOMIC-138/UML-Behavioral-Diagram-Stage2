const assert = require('node:assert/strict');

module.exports = async function scenarioB({ tool, evaluate, scope, click, state, waitFor, exportData, selectEdge, setField, prop,
  download, svg, undo, redo, newSession, upload }) {
  await tool('process-algebra');
  await evaluate(() => {
    const select = document.querySelector('#pa-example');
    select.value = 'nested';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('input[name=pa-layout][value=structured]').checked = true;
    document.querySelector('#pa-load').click();
  });
  assert.equal(await evaluate(() => document.querySelector('#pa-error').textContent), '');
  await waitFor('nested handlers', async () => (await state()).projectionPath === 'handlers');
  const start = await exportData('nested-initial');
  const inner = start.regions.find(r => r.kind === 'structured');
  const wide = start.edges.find(e => e.handler?.kind === 'region');
  const caught = start.edges.find(e => e.kind === 'exception');
  const ordinary = start.edges.find(e => e.handler?.kind === 'accept');
  assert.equal(ordinary.kind, 'control');
  assert.equal(caught.from, inner.id);
  assert.equal(wide.from, wide.interruptRegionId);
  assert.match(await svg('nested-initial'), /PaymentError/);
  await selectEdge(ordinary.id);
  await setField(prop('weight'), '2');
  await evaluate((wide, caught) => {
    document.querySelector('[data-event-edge]').value='UpdatedEvent';
    document.querySelector('[data-handler-id="' + wide + '"]').value = 'paymentTimeout';
    document.querySelector('[data-handler-id="' + caught + '"]').value = 'CardError';
  }, wide.id, caught.id);
  await click(scope + '[data-cmd=apply-handlers]');
  const edited = await exportData('nested-edited');
  assert.equal(edited.edges.find(e=>e.id===ordinary.id).handler.event,'UpdatedEvent');
  assert.equal(edited.edges.find(e => e.id === ordinary.id).weight, '2');
  assert.equal(edited.edges.find(e => e.id === wide.id).handler.conditionId, 'paymentTimeout');
  assert.equal(edited.nodes.find(n => n.id === caught.to).pins.find(p => p.id === caught.targetPin).type, 'CardError');
  await undo();
  assert.match(await svg('nested-undo'), /PaymentError/);
  await redo();
  const toggle = () => click(scope + '[data-cmd=toggle-scope][data-region-id="' + inner.id + '"]');
  await toggle();
  const file = await download('export-json', '.json', 'nested-folded');
  const verify = async (name, folded) => {
    const saved = await exportData(name);
    assert.deepEqual(saved.activityHandlers.graph, edited.activityHandlers.graph);
    assert.deepEqual(saved.activityHandlers.collapsed, folded ? [inner.id] : []);
    const markup = await svg(name);
    assert.equal(markup.includes('iCheck'), !folded);
    assert.match(markup, /CardError/);
    assert.ok(markup.includes('{weight = 2}'));
    for (const edge of [ordinary, caught, wide]) {
      const tag = markup.match(new RegExp('<path [^>]*data-edge="' + edge.id + '"[^>]*>'))[0];
      assert.ok(tag.includes('data-kind="' + edge.kind + '"'));
    }
  };
  await verify('nested-collapsed', true);
  await newSession();
  await upload(file);
  await waitFor('nested reopen', async () => (await state()).projectionPath === 'handlers');
  await verify('nested-reopened', true);
  await toggle();
  await verify('nested-expanded', false);
  for (const mode of ['smart', 'structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, mode);
    await tool('fresh-projection');
    await waitFor(mode, () => evaluate(mode => document.querySelector('.activity-workspace #toast').textContent.endsWith(' ' + mode), mode));
    await verify('nested-' + mode, false);
  }
  console.log('PASS Scenario B handler types, scope, folding, Smart Open and both projections');
};
