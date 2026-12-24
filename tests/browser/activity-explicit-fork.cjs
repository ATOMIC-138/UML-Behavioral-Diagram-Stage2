const assert = require('node:assert/strict');
const { readdirSync, statSync } = require('node:fs');
const { dirname, join } = require('node:path');

module.exports = async function explicitFork({ initial, file, tool, evaluate, state, waitFor, exportData,
  selectEdge, prop, setField, choose, svg, undo, redo, newSession, upload }) {
  const fork = initial.activityBranches.graph.branches.find(group => group.kind === 'fork');
  const [a,b] = fork.operands;
  const selected = () => evaluate(selector => document.querySelector(selector)?.value, prop('branchTarget'));
  await selectEdge(a.entryEdgeId);
  assert.deepEqual(await evaluate(selector => Array.from(document.querySelector(selector).options, o => o.value),
    prop('branchTarget')),fork.operands.map(o => o.entry));
  await setField(prop('name'),'dispatch');
  await choose('branchTarget',b.entry);
  assert.equal(await selected(),b.entry);
  await undo();
  assert.equal(await selected(),a.entry);
  await redo();
  assert.equal(await selected(),b.entry);
  const edited = await exportData('fork-edited');
  const expected = structuredClone(fork);
  [expected.operands[0].entryEdgeId,expected.operands[1].entryEdgeId] = [b.entryEdgeId,a.entryEdgeId];
  async function check(doc, name) {
    assert.deepEqual(doc.activityBranches,edited.activityBranches);
    assert.deepEqual(doc.activityBranches.graph.branches.find(g => g.head === fork.head),expected);
    const edge = id => doc.edges.find(e => e.id === id);
    assert.equal(edge(a.entryEdgeId).name,'dispatch');
    assert.equal(edge(a.entryEdgeId).to,b.entry);
    assert.equal(edge(b.entryEdgeId).to,a.entry);
    const markup = await svg(name);
    const endpoints = await evaluate((xml, id) => {
      const path = new DOMParser().parseFromString(xml,'image/svg+xml').querySelector('[data-edge="' + id + '"]');
      return [path.dataset.source,path.dataset.target];
    },markup,a.entryEdgeId);
    assert.deepEqual(endpoints,[fork.head,b.entry]);
    assert.match(markup,/dispatch/);
    assert.match(markup,/joinSpec = allReady/);
    assert.ok(markup.includes('data-kind="fork"'));
  }
  await check(edited,'fork-svg');
  const dir = dirname(file);
  const stamp = f => statSync(join(dir,f)).mtimeMs;
  const files = new Map(readdirSync(dir).map(f => [f,stamp(f)]));
  await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
  const project = await waitFor('fork project', () => readdirSync(dir).find(f =>
    f.endsWith('.json') && stamp(f) !== files.get(f)));
  await newSession();
  await upload(join(dir,project));
  await waitFor('fork reopened', async () => (await state()).projectionPath === 'branches');
  await check(await exportData('fork-restored'),'fork-restored-svg');
  for (const layout of ['smart','structured']) {
    await evaluate(value => { document.querySelector('#fresh-layout').value = value; },layout);
    await tool('fresh-projection');
    await waitFor(layout, () => evaluate(value => document.querySelector('.activity-workspace #toast')
      .textContent.endsWith(' ' + value),layout));
    await check(await exportData('fork-' + layout),'fork-svg-' + layout);
  }

  await newSession();
  await tool('process-algebra');
  await evaluate(() => {
    document.querySelector('#pa-example').value = '';
    document.querySelector('#pa-source').value = '((i1 . C) par (i2 . C)) >> (i3 . ◉)';
    document.querySelector('#pa-context').value = '{}';
    document.querySelector('#pa-load').click();
  });
  await waitFor('par loaded', async () => (await state()).projectionPath === 'branches');
  const par = (await exportData('fork-par')).activityBranches.graph.branches[0];
  assert.equal(par.kind,'par');
  assert.ok(par.tail);
  await selectEdge(par.operands[0].entryEdgeId);
  assert.equal(await selected(),undefined);
  console.log('PASS 5.10 explicit fork targets, Undo/Redo, isolated project, both layouts, SVG and par distinction');
};
