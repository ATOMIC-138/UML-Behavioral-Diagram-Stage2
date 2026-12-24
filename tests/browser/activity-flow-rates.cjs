// Uses a Chrome CDP pipe against the ordinary Vite app. No browser package required.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync, readdirSync, readFileSync, writeFileSync } = require('node:fs');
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
const timeout = setTimeout(() => { chrome.kill(); console.error('CDP verification timed out'); process.exit(124); }, 300000);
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
  await command('Emulation.setFocusEmulationEnabled', { enabled: true });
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
async function selectEdge(id) {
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
}

async function selectNode(id) {
  const point = await evaluate(id => {
    const box = document.querySelector('.activity-workspace .node-hit[data-id="' + id + '"]').getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, id);
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
}

const undo = () => click(scope + '[data-action=undo]');
const redo = () => click(scope + '[data-action=redo]');
const prop = field => scope + '#props [data-field="' + field + '"]';
const valueOf = selector => evaluate(selector => document.querySelector(selector)?.value, selector);
const canvasLabels = () => evaluate(() => [...document.querySelectorAll('.activity-workspace #canvas [data-layer=labels] text')]
  .map(text => text.textContent));
async function setField(selector, value) {
  // The editor focuses the label after a double-click selection.
  await evaluate(() => new Promise(resolve => setTimeout(resolve, 50)));
  await evaluate(selector => {
    const input = document.querySelector(selector);
    input.focus();
    input.select();
  }, selector);
  if (value) await command('Input.insertText', { text: value });
  else {
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
  }
  assert.equal(await valueOf(selector), value, 'Chrome input ' + selector);
  await evaluate(() => document.activeElement.blur());
}
const exportData = async name => JSON.parse(readFileSync(await download('export-json', '.json', name), 'utf8'));

(async () => {
  const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
  await attach(targetId);
  await command('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: artifacts }, null);
  await command('Page.addScriptToEvaluateOnNewDocument', { source: 'window.confirm = () => true;' });
  await command('Page.navigate', { url: process.env.GHIP_ACTIVITY_URL || 'http://127.0.0.1:5187/' });
  await waitFor('Activity startup', async () => (await state())?.nodes.length > 0);
  await tab('Activity Diagram');

  const upload = async (file, selector = 'input[aria-label="Open File (Smart)"]') => {
    const { root } = await command('DOM.getDocument');
    const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector });
    assert.ok(nodeId, selector);
    await command('DOM.setFileInputFiles', { nodeId, files: [file] });
  };
  const newSession = async () => {
    const { browserContextId } = await command('Target.createBrowserContext', {}, null);
    const target = await command('Target.createTarget', { url: 'about:blank', browserContextId }, null);
    await attach(target.targetId);
    await command('Browser.setDownloadBehavior', { browserContextId, behavior: 'allow', downloadPath: artifacts }, null);
    await command('Page.addScriptToEvaluateOnNewDocument', { source: 'window.confirm = () => true;' });
    await command('Page.navigate', { url: process.env.GHIP_ACTIVITY_URL || 'http://127.0.0.1:5187/' });
    await waitFor('isolated Activity startup', async () => (await state())?.nodes.length);
    await tab('Activity Diagram');
    assert.equal((await state()).semanticStatus, 'none');
    return browserContextId;
  };
  const screenshot = async name => {
    const clip = await evaluate(() => {
      const { x, y, width, height } = document.querySelector('.activity-workspace #canvas').getBoundingClientRect();
      return { x, y, width, height, scale: 0.65 };
    });
    const { data } = await command('Page.captureScreenshot', { format: 'png', clip });
    writeFileSync(join(artifacts, name + '.png'), Buffer.from(data, 'base64'));
  };
  const svg = async name => readFileSync(await download('export-svg', '.svg', name), 'utf8');
  const tool = name => click(scope + '[data-action="' + name + '"]');
  const guardSource = 'iStart . iWork . C';
  const pinContext = {
    interactions: { iStart: { outputs: ['ticket : Ticket'] }, iWork: { inputs: ['ticket : Ticket', 'unused : Spare'] } },
    objectFlows: [{ from: 'iStart', fromPin: 'ticket', to: 'iWork', toPin: 'ticket' }],
  };
  assert.equal(await generate(guardSource, 'smart', pinContext), null);
  const initial = await exportData('initial');
  const flow = initial.edges.find(e => e.kind === 'object');
  await selectNode(flow.to);
  const targetField = f => prop(f) + '[data-pin-id="' + flow.targetPin + '"]';
  const choosePin = (field, value) => evaluate((selector, value) => {
    const el = document.querySelector(selector);
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, targetField(field), value);
  await choosePin('pin-streaming','true');
  await undo();
  await selectNode(flow.to);
  assert.equal(await valueOf(targetField('pin-streaming')), 'false');
  await redo();
  await selectNode(flow.to);
  assert.equal(await valueOf(targetField('pin-streaming')), 'true');
  await setField(targetField('pin-name'), 'item');
  await setField(targetField('pin-type'), 'Box');
  await evaluate(() => { document.querySelector('#props details:has(textarea[data-field=pins])').open = true; });
  await setField(prop('pins'), (await valueOf(prop('pins'))).replace('Box','Crate'));
  await selectNode(flow.to);
  const setRate = (selector, value) => evaluate((selector, value) => {
    const input = document.querySelector(selector);
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles:true }));
    input.dispatchEvent(new Event('change', { bubbles:true }));
  }, selector, value);
  await choosePin('rateKind','continuous');
  await setRate(targetField('rate'), 'n / Δt');
  assert.equal(await valueOf(targetField('rate')), 'n / Δt');
  await setRate(targetField('units'), 'kg/s');
  await choosePin('rateKind','');
  assert.equal(await valueOf(targetField('rate')), undefined);
  await undo();
  await selectNode(flow.to);
  assert.equal(await valueOf(targetField('units')), 'kg/s');
  const mode = process.env.FLOW_MODE || 'discrete';
  for (const kind of ['discrete','continuous','discrete','']) {
    await choosePin('rateKind', kind);
    assert.equal(await valueOf(targetField('pin-streaming')), 'true');
    assert.equal(await valueOf(targetField('rate')), kind ? 'n / Δt' : undefined);
  }
  await undo();
  await selectNode(flow.to);
  await choosePin('rateKind',mode);
  await choosePin('pin-streaming','false');
  assert.equal(await valueOf(targetField('rateKind')),mode);
  await choosePin('pin-streaming','true');
  await selectEdge(flow.id);
  const edgeKind = value => evaluate((selector, value) => {
    const el = document.querySelector(selector);
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, prop('rateKind'), value);
  const transformation = { reference: 'pack', sourceType: 'Ticket', resultType: 'Crate' };
  const field = key => scope + '#props [data-transformation="' + key + '"]';
  for (const [key, value] of Object.entries(transformation)) await setField(field(key), value);
  await click(scope + '[data-cmd=apply-transformation]');
  assert.ok((await svg('transformation-only')).includes('«transformation» pack (Ticket → Crate)'));
  await undo();
  await selectEdge(flow.id);
  assert.equal(await valueOf(field('reference')), '');
  await redo();
  await selectEdge(flow.id);
  assert.equal(await valueOf(field('resultType')), 'Crate');
  await click(scope + '[data-cmd=clear-transformation]');
  assert.ok(!(await svg('transformation-cleared')).includes('«transformation»'));
  await undo();
  await selectEdge(flow.id);
  assert.equal(await valueOf(field('reference')), 'pack');
  await edgeKind('continuous');
  await setRate(prop('rate'), 'f(t)');
  await setRate(prop('units'), 'Hz');
  await edgeKind('discrete');
  await edgeKind('continuous');
  await edgeKind(mode);
  assert.equal(await valueOf(prop('rate')), 'f(t)');
  await selectNode(flow.from);
  const sourceField = key => prop(key) + '[data-pin-id="' + flow.sourcePin + '"]';
  await setRate(sourceField('pin-streaming'), 'true');
  await setRate(sourceField('rateKind'), 'continuous');
  await setRate(sourceField('pin-streaming'), 'false');
  assert.equal(await valueOf(sourceField('rateKind')), 'continuous');
  await setRate(sourceField('pin-streaming'), 'true');
  const check = async name => {
    const doc = await exportData(name);
    const output = doc.activitySemantic.document.nodes.find(n => n.id === flow.from).pins.find(p => p.id === flow.sourcePin);
    assert.deepEqual([output.direction,output.streaming,output.rateKind,output.rate,output.units],
      ['out',true,'continuous',undefined,undefined]);
    const node = doc.activitySemantic.document.nodes.find(n => n.id === flow.to);
    const pin = node.pins.find(p => p.id === flow.targetPin);
    assert.deepEqual([pin.streaming,pin.name,pin.type,pin.direction],[true,'item','Crate','in']);
    assert.equal(node.pins.find(p => p.name === 'unused').streaming, undefined);
    assert.equal(doc.edges.find(e => e.id === flow.id).targetPin, pin.id);
    const xml = await svg(name + '-svg');
    assert.match(xml, /{stream}/);
    assert.deepEqual([pin.rateKind,pin.rate,pin.units],[mode,'n / Δt','kg/s']);
    const edge = doc.activitySemantic.document.edges.find(e => e.id === flow.id);
    assert.deepEqual(edge.transformationBehavior, transformation);
    assert.deepEqual(doc.edges.find(e => e.id === flow.id).transformationBehavior, transformation);
    assert.ok(xml.includes('«transformation» pack (Ticket → Crate)'));
    assert.deepEqual([edge.rateKind,edge.rate,edge.units],[mode,'f(t)','Hz']);
    assert.ok(xml.includes('«' + mode + '» n / Δt kg/s') && xml.includes('«' + mode + '» f(t) Hz'));
    return doc.activitySemantic.document.processId;
  };
  const id = await check('edited');
  const panel = async () => {
    if (!await evaluate(() => Boolean(document.querySelector('.nv-panel')))) await click('.nv-trigger');
    await waitFor('views panel', () => evaluate(() => Boolean(document.querySelector('.nv-panel'))));
  };
  const submitView = async () => {
    await waitFor('view modal', () => evaluate(() => Boolean(document.querySelector('.nv-dialog[open]'))));
    await click('.nv-dialog button[type=submit]');
    await waitFor('view applied', () => evaluate(() => !document.querySelector('.nv-dialog[open]')));
  };
  await panel();
  await click('.nv-create');
  await setField('.nv-dialog input', 'Linked flow');
  await submitView();
  await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());
  await selectNode(flow.to);
  await setField(prop('label'), 'Revised');
  await panel();
  await click('.nv-open[aria-label$="Linked flow"]');
  await submitView();
  await check('archive');
  await selectNode(flow.to);
  await setField(prop('label'), 'Archive copy');
  await panel();
  await click('.nv-return');
  await submitView();
  await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());
  await check('current');
  const file = join(artifacts,'edited.json');
  const loaded = () => waitFor('loaded', async () => (await state()).processId === id);
  await tool('save');
  await tool('random');
  await tool('open');
  await waitFor('saved', () => evaluate(() => !!document.querySelector('#saved-list [data-open]')));
  await click(scope + '#saved-list [data-open="current-svg"]');
  await loaded();
  await check('browser');
  const files = new Set(readdirSync(artifacts));
  await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
  const project = await waitFor('Save Project', () => readdirSync(artifacts).find(f => !files.has(f) && f.endsWith('.json')));
  for (const [name,path,selector] of [['project',join(artifacts,project)],['json',file,scope+'#file-input'],['smart-open',file]]) {
    await newSession();
    await upload(path,selector);
    await loaded();
    await check(name);
  }
  for (const layout of ['smart', 'structured']) {
    await evaluate(layout => { document.querySelector('#fresh-layout').value = layout; }, layout);
    await tool('fresh-projection');
    await waitFor('fresh ' + layout, () => evaluate(layout =>
      document.querySelector('.activity-workspace #toast').textContent.endsWith('· ' + layout), layout));
    await check('fresh-' + layout);
    await screenshot(layout);
  }
  await selectNode(flow.to);
  await choosePin('pin-streaming','false');
  const broken = JSON.parse(readFileSync(file, 'utf8'));
  broken.activitySemantic.document.edges.find(e => e.id === flow.id).rateKind = 'invalid';
  const badFile = join(artifacts,'invalid-rate.json');
  writeFileSync(badFile, JSON.stringify(broken));
  await upload(badFile, scope + '#file-input');
  await waitFor('invalid rate rejection', () => evaluate(() =>
    document.querySelector('.activity-workspace #toast').textContent.includes('Invalid flow rate')));
  assert.equal(await valueOf(targetField('pin-streaming')), 'false');
  await undo();
  await check('rollback');
  assert.deepEqual(runtimeErrors, []);
  console.log('PASS flow properties', artifacts);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  clearTimeout(timeout);
  chrome.kill();
  chrome.stdio[3].end();
});
