const assert = require('node:assert/strict');
const { join } = require('node:path');
const { readdirSync, readFileSync } = require('node:fs');

module.exports = async ({ command, evaluate, generate, selectNode, setField, scope, prop, click,
  undo, redo, exportData, download, waitFor, attach, tab, state, artifacts }) => {
  assert.equal(await generate('iWork . iWork . C', 'smart', { interactions: {
    iWork: { label: 'Work', arguments: ['a'], returnValue: 'b', guard: 'ready', behavior: 'original' },
  } }), null);
  const initial = await exportData('initial');
  const [one, two] = initial.nodes.filter(n => n.interaction === 'iWork');
  const open = async id => {
    await selectNode(id);
    await click(scope + '[data-cmd=edit-interaction]');
    await waitFor('dialog', () => evaluate(() => !!document.querySelector('.ie-card')));
  };
  const field = async (name, value) => {
    const selector = await evaluate(name => {
      const label = [...document.querySelectorAll('.ie-card label')].find(el => el.textContent.trim().startsWith(name));
      const input = label.querySelector('input,textarea');
      input.dataset.testAction = name.replaceAll(' ', '-');
      return '[data-test-action="' + input.dataset.testAction + '"]';
    }, name);
    if (value !== undefined) await setField(selector, value);
    return evaluate(sel => document.querySelector(sel).value, selector);
  };
  await selectNode(two.id);
  await setField(prop('label'), 'Retry');
  await open(two.id);
  assert.equal(await field('Arguments'), 'a');
  await field('Name / Action label', 'Shared');
  await field('Arguments', 'x, y');
  await field('Return value', 'result');
  await field('Guard', 'again');
  await field('Behavior Specification', 'pack');
  await field('Behavior Expression', 'i1 . C');
  await field('Behavior Reference', 'Pack');
  await click('.ie-card button[type=submit]');
  await waitFor('saved', () => evaluate(() => !document.querySelector('.ie-card')));
  assert.ok(await evaluate(() => document.querySelector('[data-action-values]').textContent.includes('x, y')));
  await undo();
  const previous = await exportData('undo');
  assert.equal(previous.nodes.find(n => n.id === one.id).label, 'Work');
  assert.deepEqual(previous.activitySemantic.document.nodes.find(n => n.id === two.id).occurrence.local.arguments, ['a']);
  await redo();
  const check = async name => {
    const file = await exportData(name);
    const doc = file.activitySemantic.document;
    assert.equal((await state()).semanticStatus, 'synced');
    assert.deepEqual(doc.interactions.find(i => i.id === 'iWork').behavior, { specification: 'pack', reference: 'Pack', expression: 'i1 . C' });
    for (const [n, label, args, result, guard] of [
      [one, 'Shared', ['a'], 'b', '[ready]'], [two, 'Retry', ['x', 'y'], 'result', '[again]'],
    ]) {
      const usage = doc.nodes.find(item => item.id === n.id).occurrence;
      assert.equal(usage.usageId, n.usageId);
      assert.deepEqual(usage.local.arguments, args);
      assert.equal(usage.local.returnValue, result);
      assert.equal(file.nodes.find(item => item.id === n.id).label, label);
      assert.equal(file.edges.find(e => e.to === n.id).label, guard);
    }
    const svg = readFileSync(await download('export-svg', '.svg', name), 'utf8');
    for (const text of ['Shared', 'Retry', '[ready]', '[again]']) assert.ok(svg.includes(text), text);
  };
  await check('edited');
  const path = await download('export-json', '.json', 'saved');
  const existing = new Set(readdirSync(artifacts));
  await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
  const project = await waitFor('project download', () => readdirSync(artifacts)
    .find(name => !existing.has(name) && name.endsWith('.json')));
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
    await waitFor('reopened', () => evaluate(() => document.querySelector('#canvas').textContent.includes('Shared')));
    await check(name);
  }
  for (const layout of ['smart', 'structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
    await click(scope + '[data-action=fresh-projection]');
    assert.ok(await evaluate(mode => document.querySelector('.activity-workspace #toast').textContent.endsWith(mode), layout));
    await check(layout);
  }
  await open(one.id);
  assert.equal(await field('Arguments'), 'a');
  assert.equal(await field('Guard'), 'ready');
  assert.equal(await field('Behavior Specification'), 'pack');
};
