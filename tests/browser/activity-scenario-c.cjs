const assert = require('node:assert/strict');

module.exports = async function scenarioC({ tool, evaluate, scope, click, state, waitFor, exportData,
  selectNode, selectEdge, prop, setField, choose, download, svg, undo, redo, newSession, upload }) {
  await tool('process-algebra');
  await evaluate(() => {
    const select = document.querySelector('#pa-example');
    select.value = 'branches';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('input[name=pa-layout][value=structured]').checked = true;
    document.querySelector('#pa-load').click();
  });
  assert.equal(await evaluate(() => document.querySelector('#pa-error').textContent), '');
  await waitFor('branch projection', async () => (await state()).projectionPath === 'branches');
  const initial = await exportData('branch-before');
  await svg('branch-before');
  const first = initial.edges.find(e => e.label === '[yes]');
  const other = initial.edges.find(e => e.label === '[else]');
  const join = initial.nodes.find(n => n.type === 'join');
  const incoming = initial.edges.filter(e => e.to === join.id);
  assert.equal(incoming.length, 2);
  await selectEdge(first.id);
  await setField(prop('label'), 'else');
  assert.deepEqual((await exportData('branch-invalid')).activityBranches, initial.activityBranches);
  await setField(prop('label'), 'amended');
  await setField(prop('weight'), '3');
  await setField(prop('probability'), '0');
  const current = async name => (await exportData(name)).edges.find(e => e.id === first.id).probability;
  assert.equal(await current('probability-zero'), 0);
  await setField(prop('probability'), '1.5');
  assert.equal(await current('probability-invalid'), 0);
  await setField(prop('probability'), '0.75');
  await setField(prop('probability'), '');
  assert.equal(await current('probability-cleared'), undefined);
  await undo();
  assert.equal(await current('probability-undo'), 0.75);
  await redo();
  assert.equal(await current('probability-redo'), undefined);
  await undo();
  await choose('branchTarget', other.to);
  const target = () => evaluate(() => document.querySelector('#props [data-field=branchTarget]').value);
  assert.equal(await target(), other.to);
  await undo();
  assert.equal(await target(), first.to);
  await redo();
  assert.equal(await target(), other.to);
  for (const [i, edge] of incoming.entries()) {
    await selectEdge(edge.id);
    await setField(prop('name'), 'input' + i);
  }
  await selectNode(join.id);
  await setField(prop('joinSpec'), 'allReady');
  await undo();
  assert.match(await svg('branch-undo'), /joinSpec = ready/);
  await redo();
  const edited = await exportData('branch-edited');
  const file = await download('export-json', '.json', 'branch-transfer');
  const verify = async (name, doc) => {
    assert.deepEqual(doc.activityBranches, edited.activityBranches);
    assert.equal(doc.edges.length, initial.edges.length);
    assert.equal(doc.edges.find(e => e.id === first.id).label, '[amended]');
    const selected = doc.edges.find(e => e.id === first.id);
    assert.equal(selected.probability, 0.75);
    assert.equal(selected.weight, '3');
    assert.equal(doc.activityBranches.graph.edges.find(e => e.id === first.id).probability, 0.75);
    assert.equal(doc.edges.filter(e => e.probability !== undefined).length, 1);
    assert.equal(doc.edges.find(e => e.id === first.id).to, other.to);
    assert.equal(doc.edges.find(e => e.id === other.id).label, '[else]');
    for (const [i, edge] of incoming.entries()) {
      const copy = doc.edges.find(e => e.id === edge.id);
      assert.equal(copy.to, join.id);
      assert.equal(copy.name, 'input' + i);
    }
    const finals = doc.nodes.filter(n => n.type.endsWith('Final'));
    assert.deepEqual(finals.map(n => n.type).sort(), ['activityFinal','flowFinal','flowFinal']);
    assert.ok(!doc.edges.some(e => finals.some(n => n.id === e.from)));
    const markup = await svg(name);
    assert.ok(markup.includes('{probability = 0.75}'));
    assert.ok(markup.includes('{weight = 3}'));
    for (const text of ['amended','[else]','input0','input1','joinSpec = allReady']) assert.ok(markup.includes(text), text);
    const separated = await evaluate(() => {
      const labels = [...document.querySelectorAll('.activity-workspace #canvas [data-layer=labels] text')]
        .filter(t => ['[amended]', '[no]', '[else]'].includes(t.textContent)).map(t => t.getBoundingClientRect());
      return labels.length === 3 && labels.every((a, i) => labels.slice(i+1).every(b =>
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top));
    });
    assert.ok(separated, 'distinct decision guard positions in ' + name);
  };
  await verify('branch-edited', edited);
  await newSession();
  await upload(file);
  await waitFor('branch reopen', async () => (await state()).projectionPath === 'branches');
  await undo();
  const reopened = await exportData('branch-reopened');
  assert.deepEqual(reopened.edges, edited.edges);
  await verify('branch-reopened', reopened);
  for (const mode of ['smart','structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, mode);
    await tool('fresh-projection');
    await waitFor(mode, () => evaluate(mode => document.querySelector('.activity-workspace #toast').textContent.endsWith(' ' + mode), mode));
    await verify('branch-' + mode, await exportData('branch-' + mode));
  }
  await require('./activity-explicit-fork.cjs')({ initial: edited, file, tool, evaluate, state, waitFor, exportData,
    selectEdge, prop, setField, choose, svg, undo, redo, newSession, upload });
  console.log('PASS Scenario C guards, decision targets, joinSpec, finals, history, Smart Open and both fresh layouts');
};
