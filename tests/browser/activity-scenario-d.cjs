const assert = require('node:assert/strict');
const { readFileSync, writeFileSync, readdirSync, statSync } = require('node:fs');
const { join } = require('node:path');

module.exports = async function scenarioD({ command, artifacts, screenshot, tool, evaluate, scope, click, state,
  waitFor, exportData, selectNode, selectEdge, prop, setField, choose, download, svg, undo, redo, newSession, upload }) {
  const saveProject = async name => {
    const files = new Map(readdirSync(artifacts).map(f => [f, statSync(join(artifacts, f)).mtimeMs]));
    await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
    const file = await waitFor('D project', () => readdirSync(artifacts).find(f => f.endsWith('.json') && files.get(f) !== statSync(join(artifacts, f)).mtimeMs));
    const copy = join(artifacts, name + '.json');
    writeFileSync(copy, readFileSync(join(artifacts, file)));
    return copy;
  };
  const loaded = () => waitFor('D loaded', async () => (await state()).projectionPath === 'data');
  const session = await newSession();
  await tool('process-algebra');
  await evaluate(() => {
    const select = document.querySelector('#pa-example');
    select.value = 'data';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#pa-load').click();
  });
  assert.equal(await evaluate(() => document.querySelector('#pa-error').textContent), '');
  await loaded();
  const initial = await exportData('d-before');
  const incoming = initial.edges.filter(e => e.to === 'queue');
  assert.equal(incoming.length, 2);
  assert.equal(new Set(incoming.map(e => e.sourcePin)).size, 2);
  const desk = incoming.find(e => e.id === 'deskFlow');
  await selectNode(desk.from);
  await setField(prop('pin-name'), 'renamed');
  await setField(prop('pin-type'), 'SpecialOrder');
  assert.equal((await exportData('d-pin-type')).nodes.find(n => n.id === desk.from).pins[0].type, 'SpecialOrder');
  await undo();
  await selectEdge(desk.id);
  await setField(prop('constraint'), '{batch}');
  await choose('rateKind','discrete');
  await setField(prop('rate'),'12');
  await setField(prop('units'),'Hz');
  const flow = (await exportData('d-rate')).activityData.graph.edges.find(e=>e.id===desk.id);
  assert.deepEqual(flow,{...initial.activityData.graph.edges.find(e=>e.id===desk.id),
    constraint:'{batch}',rateKind:'discrete',rate:'12',units:'Hz'});
  await choose('to', initial.nodes.find(n => n.interaction === 'iWork').id);
  assert.equal((await exportData('d-invalid')).edges.find(e => e.id === desk.id).to, 'queue');
  await choose('to', 'store');
  assert.equal((await exportData('d-reconnected')).edges.find(e => e.id === desk.id).to, 'store');
  await undo();
  const border = await evaluate(() => {
    const b = document.querySelector('.region-hit[data-id=batch]').getBoundingClientRect();
    return { x: b.x, y: b.y + b.height / 2 };
  });
  const mouse = (type, point) => command('Input.dispatchMouseEvent', { type, button: 'left', clickCount: 1, ...point });
  await mouse('mousePressed', border);
  const moved = { x: border.x + 18, y: border.y + 6 };
  await mouse('mouseMoved', { ...moved, buttons: 1 });
  await mouse('mouseReleased', moved);
  await setField(prop('padding'), '12');
  await choose('mode', 'stream');
  await undo();
  assert.match(await svg('d-undo'), /parallel/);
  await redo();
  const edited = await exportData('d-after');
  assert.equal(edited.regions[0].mode, 'stream');
  assert.equal(edited.regions[0].padding, 12);
  assert.notEqual(edited.nodes.find(n => n.interaction === 'iWork').x, initial.nodes.find(n => n.interaction === 'iWork').x);
  const expected = structuredClone(initial.activityData);
  expected.graph.nodes.find(n => n.id === desk.from).pins[0].name = 'renamed';
  Object.assign(expected.graph.edges.find(e => e.id === desk.id),
    {constraint:'{batch}',rateKind:'discrete',rate:'12',units:'Hz'});
  expected.graph.regions[0].mode = 'stream';
  assert.deepEqual(edited.activityData, expected);
  const same = async name => {
    const data = await exportData(name);
    assert.deepEqual(data.activityData, expected);
    assert.equal(data.nodes.filter(n => n.type === 'centralBuffer').length, 1);
    assert.equal(data.activityData.graph.nodes.filter(n=>n.type==='centralBuffer').length,1);
    assert.deepEqual(data.nodes.filter(n=>n.id===desk.from).flatMap(n=>n.pins.map(p=>p.id)),[desk.sourcePin]);
    assert.deepEqual(data.edges.filter(e=>e.to==='queue').map(e=>[e.id,e.kind,e.from,e.sourcePin]),
      incoming.map(e=>[e.id,e.kind,e.from,e.sourcePin]));
    assert.ok(data.edges.every(e => e.sourcePort && e.targetPort));
    assert.equal(new Set(data.edges.filter(e => e.to === 'queue').map(e => e.targetPort.ratio)).size, 2);
    const attached = await evaluate(() => {
      const r = document.querySelector('.region-hit[data-id=batch]').getBoundingClientRect();
      return ['items', 'results'].every((id, i) => {
        const b = document.querySelector('.node-hit[data-id="' + id + '"]').getBoundingClientRect();
        return Math.abs(b.y + b.height / 2 - (i ? r.bottom : r.top)) < 1;
      });
    });
    assert.ok(attached);
    const markup = await svg(name);
    assert.equal((markup.match(/data-kind="expansionNode"/g) || []).length, 2);
    for (const text of ['renamed','{batch}','«discrete» 12 Hz','«stream»','orders','Receipt','centralBuffer']) assert.ok(markup.includes(text), text);
    assert.doesNotMatch(markup, /NaN|Infinity/);
    await screenshot(name);
  };
  await tool('save');
  await tool('random');
  await tool('open');
  await click(scope + '#saved-list [data-open="d-after"]');
  await loaded();
  await same('d-browser');
  const project = await saveProject('d-project');
  await command('Target.disposeBrowserContext', { browserContextId: session }, null);
  await newSession();
  await upload(project);
  await loaded();
  await same('d-restored');
  for (const layout of ['smart','structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
    await tool('fresh-projection');
    assert.ok((await evaluate(() => document.querySelector('#toast').textContent)).endsWith(' ' + layout));
    await same('d-' + layout);
  }
  await selectNode('items');
  await setField(prop('collection'), 'pendingOrders');
  expected.graph.nodes.find(n => n.id === 'items').boundary.collection = 'pendingOrders';
  const again = await saveProject('d-second');
  await newSession();
  await upload(again);
  await loaded();
  assert.deepEqual((await exportData('d-second-open')).activityData, expected);
  for (const [index, selector] of [scope + '#file-input', 'input[aria-label="Open File (Smart)"]'].entries()) {
    const file = await download('export-json', '.json', 'd-transfer' + index);
    await tool('random');
    await upload(file, selector);
    await loaded();
    assert.deepEqual((await exportData('d-copy' + index)).activityData, expected);
  }
  // Exercise toolbar creation and canvas wiring independently of the example's original edges.
  await tool('mode-add-node');
  const space = await evaluate(() => {
    const canvas = document.querySelector('.activity-workspace #canvas').getBoundingClientRect();
    for (let y = canvas.top + 100; y < canvas.bottom - 60; y += 25) {
      for (let x = canvas.left + 60; x < canvas.right - 60; x += 20) {
        if ([-40, 0, 40].every(dx => document.elementFromPoint(x + dx, y)?.matches('.lane-body'))) return { x, y };
      }
    }
  });
  assert.ok(space);
  await mouse('mousePressed', space);
  await mouse('mouseReleased', space);
  await click(scope + '[data-cmd="new-expansion"]');
  const expanded = await exportData('d-new-region');
  assert.equal(expanded.regions.length, 2);
  assert.equal(expanded.nodes.filter(n => n.boundary).length, 4);
  await setField(prop('label'), 'New region');
  await choose('mode', 'parallel');
  assert.equal((await exportData('d-region-edited')).activityData.graph.regions[1].label, 'New region');
  await tool('delete');
  const reduced = await exportData('d-region-deleted');
  assert.equal(reduced.regions.length, 1);
  assert.equal(reduced.nodes.filter(n => n.boundary).length, 2);
  const added = reduced.nodes.find(n => !initial.nodes.some(old => old.id === n.id));
  await selectNode(added.id);
  await choose('type', 'centralBuffer');
  const extra = (await exportData('d-created')).nodes.find(n => n.type === 'centralBuffer' && n.id !== 'queue');
  assert.ok(extra);
  for (const e of incoming) {
    await tool('object-flow');
    await selectNode(e.from);
    await selectNode(extra.id);
  }
  const wired = await exportData('d-wired');
  assert.deepEqual(wired.edges.filter(e => e.to === extra.id).map(e => e.sourcePin), incoming.map(e => e.sourcePin));
  await tool('delete');
  assert.equal((await exportData('d-disconnect')).edges.filter(e => e.to === extra.id).length, 1);
  await undo();
  await undo();
  await undo();
  await undo();
  // Restore the added action, undo deletion and region edits, then undo both creations.
  for (let i = 0; i < 5; i++) await undo();
  assert.deepEqual((await exportData('d-reverted')).activityData, expected);
  const panel = async () => {
    if (!await evaluate(() => Boolean(document.querySelector('.nv-panel')))) await click('.nv-trigger');
    await waitFor('view panel', () => evaluate(() => Boolean(document.querySelector('.nv-panel'))));
  };
  const submit = async () => {
    await waitFor('view modal', () => evaluate(() => Boolean(document.querySelector('.nv-dialog[open]'))));
    await click('.nv-dialog button[type=submit]');
    await waitFor('view applied', () => evaluate(() => !document.querySelector('.nv-dialog[open]')));
  };
  await panel();
  await click('.nv-create');
  await setField('.nv-dialog input', 'Order view');
  await submit();
  await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());
  await selectNode('items');
  await setField(prop('collection'), 'draftOrders');
  await panel();
  await click('.nv-open[aria-label$="Order view"]');
  await submit();
  assert.deepEqual((await exportData('d-named')).activityData, expected);
  await panel();
  await click('.nv-return');
  await submit();
  assert.equal((await exportData('d-draft')).activityData.graph.nodes.find(n => n.id === 'items').boundary.collection, 'draftOrders');
  await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());
  await require('./activity-expansion-bindings.cjs')({ newSession, tool, evaluate, selectNode, prop,
    setField, exportData, undo, redo, saveProject, upload, loaded, svg, screenshot });
  console.log('PASS D shared buffer, boundary drag, resize, history, isolated projects, JSON, browser, SVG and both fresh layouts', artifacts);
};
