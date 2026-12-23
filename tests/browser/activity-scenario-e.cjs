const assert = require('node:assert/strict');
const { readFileSync, writeFileSync, readdirSync, statSync } = require('node:fs');
const { join } = require('node:path');

module.exports = async function scenarioE({ command, artifacts, screenshot, tool, evaluate, scope, click, state,
  waitFor, exportData, selectNode, tab, prop, setField, download, svg, undo, redo, newSession, upload }) {
  const saveProject = async name => {
    const files = new Map(readdirSync(artifacts).map(f => [f, statSync(join(artifacts, f)).mtimeMs]));
    await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
    const file = await waitFor('E project', () => readdirSync(artifacts).find(f => f.endsWith('.json') && files.get(f) !== statSync(join(artifacts, f)).mtimeMs));
    const copy = join(artifacts, name + '.json');
    writeFileSync(copy, readFileSync(join(artifacts, file)));
    return copy;
  };
  const loaded = () => waitFor('partition load', async () => (await state()).projectionPath === 'partitions');
  const selectSample = async key => {
    await tool('process-algebra');
    const error = await evaluate(key => {
      const field = document.querySelector('#pa-example');
      field.value = key;
      field.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('#pa-load').click();
      return document.querySelector('#pa-error').textContent;
    },key);
    assert.equal(error,'');
    await loaded();
  };
  const press = async (selector,dx=0,dy=0) => {
    const point = await evaluate(selector => {
      const box = document.querySelector(selector).getBoundingClientRect();
      return {x:box.x+box.width/2,y:box.y+box.height/2};
    },scope+selector);
    const mouse = (type,x,y) => command('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1,buttons:type === 'mouseReleased'?0:1});
    await mouse('mousePressed',point.x,point.y);
    if (dx || dy) await mouse('mouseMoved',point.x+dx,point.y+dy);
    await mouse('mouseReleased',point.x+dx,point.y+dy);
  };
  const lane = id => press('.lane-header[data-id="'+id+'"]');
  const control = (field,id) => scope+'#props [data-partition-action="'+field+'"][data-key="'+id+'"]';
  const choose = (field,id,value) => evaluate((selector,value) => {
    const select = document.querySelector(selector);
    select.value = value;
    if (select.value !== value) throw Error('Missing option '+value);
    select.dispatchEvent(new Event('change',{bubbles:true}));
  },control(field,id),value);
  const session = await newSession();
  await tab('Block Definition Diagram');
  const button = text => evaluate(text => [...document.querySelectorAll('button')].find(b => b.textContent === text).click(),text);
  await button('Open Library BDD');
  await button('Load Station example');
  await tab('Activity Diagram');
  await selectSample('objects');
  await lane('p2');
  await setField(control('renameTarget','R1'),'sensorLeft');
  assert.match(await svg('e-objects'),/sensorLeft/);
  await undo();
  assert.doesNotMatch(await svg('e-object-undo'),/sensorLeft/);
  await redo();
  await tool('fresh-projection');
  assert.match(await svg('e-objects-fresh'),/sensorLeft/);
  await selectSample('partitions');
  const initial = await exportData('e-before');
  const plan = data => data.activityPartitions.graph.plan;
  const part = (data,id) => plan(data).parts.find(p => p.id === id);
  const node = key => initial.nodes.find(n => n.interaction === key).id;
  const member = (data,key) => plan(data).members.find(m => m.nodeId === node(key));
  const finance = 'd1-p2';
  assert.equal(plan(initial).modelId,'project.structure');
  assert.equal(part(initial,finance).allocation,'R1');
  assert.deepEqual(member(initial,'iQuote').lanes,['d1-p1','d2-p1']);
  assert.deepEqual(member(initial,'iCheck').excluded,['d1-p1']);
  assert.deepEqual(member(initial,'iShip').lanes,['d1-p3','d2-p2']);
  await screenshot('e-before');
  await lane(finance);
  await click(scope+'#props [data-cmd=lane-left]');
  await setField(prop('name'),'Billing');
  await setField(control('renameTarget','R1'),'orderSensor');
  await choose('allocation',finance,'R2');
  assert.equal(part(await exportData('e-reassign'),finance).allocation,'R2');
  await undo();
  await redo();
  await undo();
  await selectNode(node('iCheck'));
  await click(control('exclude','d1-p3'));
  await choose('assign','d1','d1-p1');
  const unchanged = await exportData('e-conflict');
  assert.deepEqual(member(unchanged,'iCheck').excluded,['d1-p1','d1-p3']);
  assert.ok(member(unchanged,'iCheck').lanes.includes(finance));
  await selectNode(node('iQuote'));
  await choose('assign','d2','d2-p2');
  await lane(finance);
  await setField(prop('width'),'310');
  await press('.node-hit[data-id="'+node('iCheck')+'"]',12,5);
  const edited = await exportData('e-after');
  assert.equal(edited.lanes[0].id,finance);
  assert.equal(edited.lanes[0].width,310);
  assert.equal(part(edited,finance).name,'Billing');
  assert.equal(part(edited,finance).allocation,'R1');
  assert.equal(plan(edited).targets.find(t => t.id === 'R1').name,'orderSensor');
  assert.deepEqual(member(edited,'iQuote').lanes,['d1-p1','d2-p2']);
  assert.deepEqual(edited.activityPartitions.graph.edges,initial.activityPartitions.graph.edges);
  const same = async name => {
    const copy = await exportData(name);
    assert.deepEqual(copy.activityPartitions,edited.activityPartitions);
    const markup = await svg(name);
    for (const s of ['Company','Department','Location','Billing','«allocate»','orderSensor','Taipei','Kaohsiung'])
      assert.ok(markup.includes(s),s);
    assert.doesNotMatch(markup,/NaN|Infinity/);
    await screenshot(name);
  };
  await tool('save');
  await tool('random');
  await tool('open');
  await click(scope+'#saved-list [data-open="e-after"]');
  await loaded();
  await same('e-browser');
  const project = await saveProject('e-project');
  const library = JSON.parse(readFileSync(project,'utf8')).sharedLibraries.structure;
  assert.equal(library.features.find(f => f.id === 'R1').name,'orderSensor');
  assert.equal(library.features.find(f => f.id === 'R2').name,'right');
  await command('Target.disposeBrowserContext',{browserContextId:session},null);
  await newSession();
  await upload(project);
  await loaded();
  await same('e-restored');
  for (const layout of ['smart','structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; },layout);
    await tool('fresh-projection');
    assert.ok((await evaluate(() => document.querySelector('#toast').textContent)).endsWith(' '+layout));
    await same('e-'+layout);
  }
  await lane(finance);
  await setField(control('dimension','d2'),'Site');
  const second = await saveProject('e-second');
  await newSession();
  await upload(second);
  await loaded();
  const reopened = await exportData('e-continued');
  assert.equal(plan(reopened).dimensions[1].name,'Site');
  for (const [i,selector] of [scope+'#file-input','input[aria-label="Open File (Smart)"]'].entries()) {
    const file = await download('export-json','.json','e-transfer'+i);
    await tool('random');
    await upload(file,selector);
    await loaded();
    assert.deepEqual((await exportData('e-copy'+i)).activityPartitions,reopened.activityPartitions);
  }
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
  await setField('.nv-dialog input', 'Partition view');
  await submit();
  await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());
  await lane(finance);
  await setField(control('dimension','d2'),'DraftSite');
  await panel();
  await click('.nv-open[aria-label$="Partition view"]');
  await submit();
  assert.deepEqual((await exportData('e-named')).activityPartitions, reopened.activityPartitions);
  await panel();
  await click('.nv-return');
  await submit();
  assert.equal(plan(await exportData('e-draft')).dimensions[1].name,'DraftSite');
  await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());
  console.log('PASS E structural identities, dimensions, exclusions, projects and both fresh layouts',artifacts);
};
