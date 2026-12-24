const assert = require('node:assert/strict');
const { join } = require('node:path');
const { readdirSync, readFileSync } = require('node:fs');

module.exports = async ({ command, evaluate, generate, selectEdge, setField, scope, prop, click,
  undo, redo, exportData, download, waitFor, attach, tab, state, artifacts }) => {
  const source = 'i1 . C >> (loop(1,3)[retry]: i2 . i3 . C) >> i4 . C';
  assert.equal(await generate(source), null);
  const edge = (await exportData('initial')).edges.find(e => e.loopBounds);
  assert.deepEqual(edge.loopBounds, { min: 1, max: 3 });
  await selectEdge(edge.id);
  const bound = key => scope + '#props [data-bound=' + key + ']';
  const apply = () => click(scope + '[data-cmd=apply-bounds]');
  const saved = async name => (await exportData(name)).edges.find(e => e.id === edge.id);
  await setField(prop('name'), 'dispatch');
  await setField(prop('label'), '[ready]');
  await setField(prop('constraint'), '{batch}');
  await setField(bound('min'), '5');
  await apply();
  assert.deepEqual((await saved('invalid')).loopBounds, { min: 1, max: 3 });
  await setField(bound('max'), '8');
  await apply();
  await undo();
  assert.deepEqual((await saved('undo')).loopBounds, { min: 1, max: 3 });
  await redo();
  const check = async name => {
    const e = await saved(name);
    assert.deepEqual([e.name, e.label, e.constraint, e.loopBounds],
      ['dispatch', '[ready]', '{batch}', { min: 5, max: 8 }]);
    const svg = readFileSync(await download('export-svg', '.svg', name), 'utf8');
    for (const text of ['dispatch', '[ready]', '{batch}', '{min = 5, max = 8}']) assert.ok(svg.includes(text), text);
    assert.ok(!svg.includes('{min = 1, max = 3}'));
    const separated = await evaluate(() => {
      const labels = [...document.querySelectorAll('.activity-workspace #canvas [data-layer=labels] text')];
      const boxes = ['dispatch', '[ready]', '{batch}'].map(value =>
        labels.find(label => label.textContent.includes(value)).getBoundingClientRect());
      return boxes.every((a, i) => boxes.slice(i + 1).every(b =>
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top));
    });
    assert.ok(separated, name + ' loop labels overlap');
  };
  await check('edited');
  await click(scope + '[data-cmd=clear-bounds]');
  assert.deepEqual((await saved('clear')).loopBounds, {});
  await undo();
  const path = await download('export-json', '.json', 'saved');
  const previous = new Set(readdirSync(artifacts));
  await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
  const project = await waitFor('project download', () => readdirSync(artifacts)
    .find(name => !previous.has(name) && name.endsWith('.json')));
  for (const [name, file, selector] of [
    ['reopened', path, scope + '#file-input'],
    ['project', join(artifacts, project), 'input[aria-label="Open File (Smart)"]'],
  ]) {
    const { browserContextId } = await command('Target.createBrowserContext', {}, null);
    const target = await command('Target.createTarget', { url: 'about:blank', browserContextId }, null);
    await attach(target.targetId);
    await command('Browser.setDownloadBehavior', { browserContextId, behavior: 'allow', downloadPath: artifacts }, null);
    await command('Page.addScriptToEvaluateOnNewDocument', { source: 'window.confirm = () => true;' });
    await command('Page.navigate', { url: process.env.GHIP_ACTIVITY_URL || 'http://127.0.0.1:5187/' });
    await waitFor('startup', async () => (await state())?.nodes.length);
    await tab('Activity Diagram');
    const { root } = await command('DOM.getDocument');
    const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector });
    await command('DOM.setFileInputFiles', { nodeId, files: [file] });
    await waitFor('reopened', () => evaluate(() => document.querySelector('#canvas').textContent.includes('dispatch')));
    await check(name);
  }
  for (const layout of ['smart', 'structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
    await click(scope + '[data-action=fresh-projection]');
    assert.ok(await evaluate(mode => document.querySelector('.activity-workspace #toast').textContent.endsWith(mode), layout));
    await check(layout);
  }
};
