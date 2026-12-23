// Uses a Chrome CDP pipe against the ordinary Vite app. No browser package required.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync, readdirSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const artifacts = mkdtempSync(join(tmpdir(), 'ghip-activity-browser-'));
const binary = process.env.CHROME_PATH || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const chrome = spawn(binary, [
  '--headless=new', '--no-first-run', '--disable-background-networking', '--disable-sync',
  '--remote-debugging-pipe', '--user-data-dir=' + join(artifacts, 'profile'), 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const pending = new Map(), runtimeErrors = [];
let buffer = '', nextId = 0, session;
chrome.stdio[4].on('data', chunk => {
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf('\0')) >= 0) {
    const packet = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
    if (packet.method === 'Runtime.exceptionThrown') {
      runtimeErrors.push(packet.params.exceptionDetails.exception?.description ?? packet.params.exceptionDetails.text);
    }
    const handler = pending.get(packet.id);
    if (!handler) continue;
    pending.delete(packet.id);
    if (packet.error) handler.reject(Error(packet.error.message)); else handler.resolve(packet.result);
  }
});
chrome.on('error', error => { console.error(error); process.exit(1); });
const timeout = setTimeout(() => { chrome.kill(); console.error('CDP verification timed out'); process.exit(124); }, 35000);
const command = (method, params = {}, sessionId = session) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }) + '\0');
});
async function evaluate(fn, ...args) {
  const result = await command('Runtime.evaluate', {
    expression: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')',
    returnByValue: true, awaitPromise: true, userGesture: true,
  });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}
async function waitFor(description, probe) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const value = await probe();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('Timed out waiting for ' + description);
}
async function attach(targetId) {
  session = (await command('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
  await command('Runtime.enable');
  await command('Page.enable');
  await command('Emulation.setDeviceMetricsOverride', { width: 1640, height: 1040, deviceScaleFactor: 1, mobile: false });
}
const scope = '.activity-workspace ';
const click = selector => evaluate(selector => document.querySelector(selector).click(), selector);
const tab = text => evaluate(text => [...document.querySelectorAll('[role=tab]')]
  .find(button => button.textContent.includes(text)).click(), text);
const state = () => evaluate(() => {
  const root = document.querySelector('.activity-workspace');
  const status = root?.querySelector('#doc-status');
  if (!status) return null;
  const nodes = [...root.querySelectorAll('#canvas [data-layer=nodes] > g[data-id]')]
    .map(node => ({ id: node.dataset.id, kind: node.dataset.kind, label: node.querySelector('text')?.textContent ?? '' }));
  const edges = [...root.querySelectorAll('#canvas [data-layer=edges] [data-edge]')]
    .map(edge => [edge.dataset.edge, edge.dataset.kind, edge.dataset.source, edge.dataset.target]);
  return { ...status.dataset, nodes, edges };
});
async function generate(source, layout = 'structured', context = {}) {
  await evaluate((source, layout, context) => {
    const root = document.querySelector('.activity-workspace');
    root.querySelector('[data-action=process-algebra]').click();
    root.querySelector('#pa-example').value = '';
    root.querySelector('#pa-source').value = source;
    root.querySelector('#pa-context').value = JSON.stringify(context);
    root.querySelector('#pa-error').textContent = '';
    root.querySelector('input[name=pa-layout][value="' + layout + '"]').checked = true;
    root.querySelector('#pa-load').click();
  }, source, layout, context);
  const message = await evaluate(() => {
    const root = document.querySelector('.activity-workspace');
    return root.querySelector('#pa-dialog').open ? root.querySelector('#pa-error').textContent : null;
  });
  return message;
}
async function download(action, suffix, name) {
  await evaluate(name => {
    const field = document.querySelector('.activity-workspace #doc-name');
    field.value = name;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }, name);
  const previous = new Set(readdirSync(artifacts));
  await click(scope + '[data-action=' + action + ']');
  return join(artifacts, await waitFor(suffix + ' download', () => readdirSync(artifacts)
    .find(file => !previous.has(file) && file.endsWith(suffix))));
}
async function dragNode(id) {
  const center = () => evaluate(id => {
    const rect = document.querySelector('.activity-workspace .node-hit[data-id="' + id + '"]').getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, id);
  const before = await center();
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...before });
  const after = { x: before.x + 64, y: before.y + 30 };
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', buttons: 1, ...after });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...after });
  await waitFor('actual node movement', async () => Math.abs((await center()).x - before.x) > 10);
}

async function moveEdgeRoute(id) {
  const path = () => evaluate(id => document.querySelector('.activity-workspace .edge-hit[data-id="' + id + '"]').getAttribute('d'), id);
  const point = await evaluate(id => {
    const edge = document.querySelector('.activity-workspace .edge-hit[data-id="' + id + '"]');
    for (const fraction of [0.5, 0.3, 0.7]) {
      const p = edge.getPointAtLength(edge.getTotalLength() * fraction).matrixTransform(edge.getScreenCTM());
      if (document.elementFromPoint(p.x, p.y)?.closest('.edge-hit') === edge) return { x: p.x, y: p.y };
    }
    return null;
  }, id);
  assert.ok(point, 'an exposed route segment is selectable');
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
  const handle = await waitFor('route segment handle', () => evaluate(id => {
    const target = document.querySelector('.activity-workspace .seg-handle[data-id="' + id + '"]');
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, horizontal: target.classList.contains('h') };
  }, id));
  const { x, y, horizontal } = handle;
  const before = await path();
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x, y });
  const next = { x: x + (horizontal ? 0 : 30), y: y + (horizontal ? 30 : 0) };
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', buttons: 1, ...next });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...next });
  await waitFor('actual route movement', async () => (await path()) !== before);
}

(async () => {
  const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
  await attach(targetId);
  await command('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: artifacts }, null);
  await command('Page.addScriptToEvaluateOnNewDocument', { source: 'window.confirm = () => true;' });
  await command('Page.navigate', { url: process.env.GHIP_ACTIVITY_URL || 'http://127.0.0.1:5187/' });
  await waitFor('Activity startup', async () => (await state())?.nodes.length > 0);
  await tab('Activity Diagram');

  assert.equal(await generate('iStart . iWork . iFinish . C'), null);
  const basic = await state();
  assert.deepEqual([basic.projectionPath, basic.semanticStatus, basic.nodes.length, basic.edges.length], ['semantic', 'synced', 5, 4]);
  assert.deepEqual(basic.nodes.filter(node => node.kind === 'action').map(node => node.label), ['iStart', 'iWork', 'iFinish']);
  const basicFile = await download('export-json', '.json', 'basic-semantic');
  const json = JSON.parse(readFileSync(basicFile, 'utf8'));
  assert.equal(json.format, 'activity-diagram-layout');
  assert.equal(json.meta.semanticDocument, undefined);
  assert.equal(json.meta.paBaseline, undefined);
  console.log('PASS native basic semantic generation and layout-only save');

  assert.equal(await generate('iCancel . iCancel . iCheck . C', 'smart'), null);
  const duplicate = await state();
  assert.deepEqual([duplicate.projectionPath, duplicate.nodes.length, duplicate.edges.length], ['semantic', 5, 4]);
  assert.notEqual(duplicate.processId, basic.processId);
  const repeatFile = await download('export-json', '.json', 'repeated-semantic');
  const uses = JSON.parse(readFileSync(repeatFile, 'utf8')).nodes.filter(node => node.interaction === 'iCancel');
  assert.equal(uses.length, 2);
  assert.ok(uses.every(node => node.usageId));
  assert.notEqual(uses[0].usageId, uses[1].usageId);
  assert.notEqual(uses[0].id, uses[1].id);
  await dragNode(uses[0].id);
  assert.deepEqual(await state(), duplicate);
  await moveEdgeRoute(duplicate.edges.find(edge => edge[2] === uses[1].id)[0]);
  assert.deepEqual(await state(), duplicate);
  await tab('Sequence Diagram');
  await tab('Activity Diagram');
  assert.deepEqual(await state(), duplicate);
  console.log('PASS distinct repeated usage identities, node drag, route edit and tab isolation');

  assert.match(await generate('([expansion[parallel,"orders"]]: iWork . C)'), /expansion/);
  assert.deepEqual(await state(), duplicate);
  await click(scope + '#pa-dialog button[value=cancel]');
  await click(scope + '[data-action=add-note]');
  assert.equal((await state()).semanticStatus, 'stale');
  assert.equal((await state()).processId, duplicate.processId);
  await click(scope + '[data-action=structured-layout]');
  assert.equal((await state()).semanticStatus, 'stale');
  console.log('PASS failed generation retains current graph; behavior editing marks semantics stale');

  const guardSource = 'iStart . iWork . C';
  const interactions = { iStart: 'iStart', iWork: { guard: 'pending', label: 'iWork' } };
  assert.equal(await generate(guardSource, 'smart', { interactions }), null);
  const syncedGuard = await state();
  assert.equal(syncedGuard.semanticStatus, 'synced');
  const reordered = { interactions: { iWork: { label: 'iWork', guard: 'pending' }, iStart: 'iStart' } };
  assert.equal(await generate(guardSource, 'smart', reordered), null);
  assert.deepEqual(await state(), syncedGuard);
  await click(scope + '[data-action=add-note]');
  const staleGuard = await state();
  assert.equal(staleGuard.semanticStatus, 'stale');
  assert.match(await generate(guardSource, 'smart', { interactions }), /unsynchronized edits/);
  assert.deepEqual(await state(), staleGuard);
  await click(scope + '#pa-dialog button[value=cancel]');
  console.log('PASS reordered PA context preserves identity and cannot bypass stale protection');

  assert.equal(await generate(guardSource, 'structured', {
    interactions: { iWork: { guard: 'pending' } },
    notes: [{ text: 'Check status', attachTo: 'iWork' }],
  }), null);
  const guarded = await state();
  assert.equal(guarded.projectionPath, 'legacy');
  const start = guarded.nodes.find(node => node.label === 'iStart');
  const work = guarded.nodes.find(node => node.label === 'iWork');
  assert.ok(guarded.edges.some(([, kind, from, to]) => kind === 'control' && from === start.id && to === work.id));
  const canvasLabels = await evaluate(() => [...document.querySelectorAll('.activity-workspace #canvas [data-layer=labels] text')]
    .map(text => text.textContent));
  assert.equal(canvasLabels.filter(label => label === '[pending]').length, 1);
  const guardFile = await download('export-json', '.json', 'linear-guard-note');
  const guardData = JSON.parse(readFileSync(guardFile, 'utf8'));
  assert.deepEqual(guardData.edges.filter(edge => edge.label).map(({ kind, from, to, label }) => [kind, from, to, label]),
    [['control', start.id, work.id, '[pending]']]);
  assert.deepEqual(guardData.notes.map(({ text, attachTo }) => [text, attachTo]), [['Check status', work.id]]);
  const guardSvgFile = await download('export-svg', '.svg', 'linear-guard-note');
  const guardSvg = readFileSync(guardSvgFile, 'utf8');
  assert.equal([...guardSvg.matchAll(/>\[pending\]<\/text>/g)].length, 1);
  assert.match(guardSvg, /Check status/);
  console.log('PASS compatibility guard and note are preserved in the canvas, editor JSON and SVG');

  assert.match(await generate('iCancel . iCancel . iCheck . C', 'smart', {
    notes: [{ text: 'Ambiguous', attachTo: 'iCancel' }],
  }), /interaction iCancel occurs 2 times/);
  assert.deepEqual(await state(), guarded);
  await click(scope + '#pa-dialog button[value=cancel]');
  console.log('PASS ambiguous repeated attachment leaves the current graph intact');

  await evaluate(() => {
    const select = document.querySelector('.activity-workspace #sample-select');
    select.value = [...select.options].find(option => option.label === 'T8 Interruptible region').value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await waitFor('legacy interrupt example', async () => (await state()).edges.some(edge => edge[1] === 'interrupt'));
  assert.equal((await state()).projectionPath, 'legacy');
  const svgFile = await download('export-svg', '.svg', 'interrupt-example');
  const svg = readFileSync(svgFile, 'utf8');
  assert.match(svg, /data-region-kind="interruptible"/);
  assert.match(svg, /data-kind="interrupt"/);
  console.log('PASS compatibility example with interrupt notation and SVG export');

  assert.equal(await generate('iBeforeOpen . C'), null);
  const { root } = await command('DOM.getDocument');
  const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector: scope + '#file-input' });
  await command('DOM.setFileInputFiles', { nodeId, files: [basicFile] });
  await waitFor('existing JSON import', async () => (await state()).nodes.some(node => node.label === 'iFinish'));
  assert.equal((await state()).projectionPath, 'none');
  assert.equal(await generate('iBeforeNew . C'), null);
  await click(scope + '[data-action=random]');
  await waitFor('new diagram', async () => (await state()).nodes.length === 30);
  assert.equal((await state()).semanticStatus, 'none');
  console.log('PASS existing JSON import and new diagram clear previous semantic ownership');

  const opener = session;
  await evaluate(() => {
    const inspector = document.querySelector('.process-inspector');
    inspector.open = true;
    const source = inspector.querySelector('textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(source, 'iSharedStart . iSharedEnd . C');
    source.dispatchEvent(new Event('input', { bubbles: true }));
    [...inspector.querySelectorAll('button')].find(button => button.textContent === 'Generate preview').click();
  });
  const preview = await waitFor('Shared AD preview tab', async () =>
    (await command('Target.getTargets', {}, null)).targetInfos.find(target => target.url.includes('converted=')));
  await attach(preview.targetId);
  await waitFor('Shared AD preview graph', async () => (await state())?.nodes.some(node => node.label === 'iSharedEnd'));
  const shared = await state();
  assert.deepEqual([shared.projectionPath, shared.semanticStatus, shared.edges.length], ['semantic', 'synced', 3]);
  session = opener;
  assert.equal((await state()).nodes.length, 30);
  assert.deepEqual(runtimeErrors, []);
  console.log('PASS Shared Inspector semantic preview, opener unchanged, zero runtime exceptions');
  console.log('Downloaded evidence:', basicFile, repeatFile, guardFile, guardSvgFile, svgFile);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  clearTimeout(timeout);
  chrome.kill();
  chrome.stdio[3].end();
});
