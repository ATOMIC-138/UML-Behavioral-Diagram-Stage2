const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { verifyProject } = require('./activity-action-semantics.cjs');

module.exports = async session => {
  const { evaluate, generate, selectEdge, selectNode, state, waitFor, exportData, download, setField, undo, redo, scope } = session;
  const field = `${scope}#props [data-field="decisionInputBehavior"]`;
  assert.equal(await generate('((iAccept . C) alt (iReject . C)) >> ((iClose . C) alt (iReview . C))', 'smart', {
    interactions: { iAccept: { guard: 'accepted' }, iReject: { guard: 'else' }, iClose: { guard: 'closed' }, iReview: { guard: 'else' } },
  }), null);
  assert.equal((await state()).projectionPath, 'branches');
  const initial = await exportData('decision-input-before');
  const [first, second] = initial.nodes.filter(node => node.type === 'decision');
  const decision = doc => doc.nodes.find(node => node.id === first.id);
  const guard = initial.edges.find(edge => edge.from === first.id && edge.label === '[accepted]');
  await selectNode(first.id);
  await setField(field, 'classify(order)');
  const created = await exportData('decision-input-created');
  assert.equal(decision(created).decisionInputBehavior, 'classify(order)');
  assert.deepEqual(created.activityBranches.graph.edges, initial.activityBranches.graph.edges);
  await setField(field, 'approveOrder(order)');
  const changed = await exportData('decision-input-edited');
  assert.equal(decision(changed).decisionInputBehavior, 'approveOrder(order)');
  assert.equal(changed.nodes.find(node => node.id === second.id).decisionInputBehavior, undefined);
  assert.deepEqual(changed.activityBranches.graph.edges, initial.activityBranches.graph.edges);
  await undo();
  assert.deepEqual((await exportData('decision-input-undo')).activityBranches, created.activityBranches);
  await redo();
  assert.deepEqual((await exportData('decision-input-redo')).activityBranches, changed.activityBranches);
  await setField(field, '');
  assert.deepEqual((await exportData('decision-input-cleared')).activityBranches, initial.activityBranches);
  await undo();
  await selectEdge(guard.id);
  await setField(`${scope}#props [data-field="label"]`, 'confirmed');
  const confirmed = await exportData('decision-input-confirmed-guard');
  assert.equal(decision(confirmed).decisionInputBehavior, 'approveOrder(order)');
  assert.equal(confirmed.edges.find(edge => edge.id === guard.id).label, '[confirmed]');
  const label = '«decisionInput» approveOrder(order)';
  await verifyProject(session, confirmed, 'decision-input', async reopened => {
    assert.equal(decision(reopened).decisionInputBehavior, 'approveOrder(order)');
    assert.deepEqual(reopened.activityBranches.graph.edges, confirmed.activityBranches.graph.edges);
    await waitFor('separate decision input and guard labels', () => evaluate((id, label) => {
      const symbol = [...document.querySelectorAll('.activity-workspace [data-layer="nodes"] > g')]
        .find(node => node.dataset.id === id);
      const annotation = symbol?.querySelector('[data-decision-input]');
      if (!annotation || Array.from(annotation.querySelectorAll('text'), line => line.textContent).join(' ') !== label) return false;
      const input = annotation.getBoundingClientRect();
      const diamond = symbol.querySelector('path').getBoundingClientRect();
      const guard = [...document.querySelectorAll('.activity-workspace [data-layer="labels"] text')]
        .find(node => node.textContent === '[confirmed]')?.getBoundingClientRect();
      return input.right < diamond.left && guard &&
        (input.right <= guard.left || guard.right <= input.left || input.bottom <= guard.top || guard.bottom <= input.top);
    }, first.id, label));
  });
  const svg = readFileSync(await download('export-svg', '.svg', 'decision-input-annotation'), 'utf8');
  assert.ok(svg.includes(`data-decision-input="${first.id}"`) && svg.includes('«decisionInput»') &&
    svg.includes('approveOrder(order)') && svg.includes('[confirmed]'));
};
