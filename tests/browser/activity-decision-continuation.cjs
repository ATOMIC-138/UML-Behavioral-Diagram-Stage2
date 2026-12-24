// Uses a Chrome CDP pipe against the ordinary Vite app. No browser package required.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { statSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } = require('node:fs');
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
async function setField(selector, value) {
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
  await evaluate(() => document.activeElement.blur());
}
const exportData = async name => JSON.parse(readFileSync(await download('export-json', '.json', name), 'utf8'));

(async () => {
  const tool = name => click(scope + '[data-action="' + name + '"]');
  const panel = async () => {
    if (!await evaluate(() => Boolean(document.querySelector('.nv-panel')))) await click('.nv-trigger');
    await waitFor('views panel', () => evaluate(() => Boolean(document.querySelector('.nv-panel'))));
  };
  const submitView = async () => {
    await waitFor('view modal', () => evaluate(() => Boolean(document.querySelector('.nv-dialog[open]'))));
    await click('.nv-dialog button[type=submit]');
    await waitFor('view applied', () => evaluate(() => !document.querySelector('.nv-dialog[open]')));
  };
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
  const saveProject = async name => {
    const files = new Map(readdirSync(artifacts).map(f => [f, statSync(join(artifacts, f)).mtimeMs]));
    await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
    const file = await waitFor('Decision project', () => readdirSync(artifacts).find(f => f.endsWith('.json') && files.get(f) !== statSync(join(artifacts, f)).mtimeMs));
    const copy = join(artifacts, name + '.json');
    writeFileSync(copy, readFileSync(join(artifacts, file)));
    return copy;
  };
  const loaded = () => waitFor('branches',async () => (await state()).projectionPath === 'branches');
  const prop = field => scope + '#props [data-field="' + field + '"]';
  const choose = (field,value) => evaluate((selector,value) => {
    const select = document.querySelector(selector);
    select.value = value;
    if (select.value !== value) throw Error('Missing option ' + value);
    select.dispatchEvent(new Event('change',{bubbles:true}));
  },prop(field),value);
  await newSession();

  const strict = process.argv.includes('--strict');
  const loop = process.argv.includes('--loop');
  const bare = process.argv.includes('--bare');
  const source = bare ? '((i1 strict i1) alt [yes, else] C) . i2' : loop ? '(loop(1,3)[retry]: i3 . C) >> ((i1 . C) alt [yes, else] C) >> i2 . ©' : strict ? '((i1 strict i1 . C) alt [yes, else] C) >> i2 . ©' :
    '((i1 . C) alt [yes, else] C) >> i2 . ©';
  assert.equal(await generate(source,'structured',{interactions:{i1:'Same',i2:'Same'}}),null);
  await loaded();
  const initial = await exportData('initial');
  const find = kind => initial.nodes.find(n=>n.type===kind).id;
  if (bare) {
    const sequences = initial.activityBranches.strictSequences;
    assert.deepEqual(sequences.map(s=>s.operator),['strict','.']);
    assert.equal(new Set(sequences.flatMap(s=>s.operands.map(o=>o.id))).size,4);
  }
  if (strict) {
    const seq = initial.activityBranches.strictSequences;
    assert.deepEqual([...new Set(seq.map(s=>s.operator))].sort(),['.','>>','strict']);
    assert.deepEqual(seq.find(s=>s.operator==='strict').operands.map(o=>o.entry),
      initial.nodes.filter(n=>n.interaction==='i1').map(n=>n.id));
  }
  const alt = initial.activityBranches.graph.branches.find(g=>g.kind==='alt');
  const head = alt.head, tail = alt.tail, connector = find('connector');
  let testId;
  if (loop) {
    const group = initial.activityBranches.graph.branches.find(g=>g.kind==='loop');
    testId = group.operands[0].entryEdgeId;
    await selectEdge(testId);
    await setField(prop('loopSpec'),'[again] {min = 2, max = 5}');
    const edited = (await exportData('loop-edit')).activityBranches;
    const test = edited.graph.edges.find(e=>e.id===testId);
    assert.equal(test.guard,'[again]');
    assert.equal(test.constraint,'{min = 2, max = 5}');
    await setField(prop('loopSpec'),'[broken] {min = 7, max = 1}');
    assert.deepEqual((await exportData('loop-invalid')).activityBranches,edited);
    await undo();
    assert.deepEqual((await exportData('loop-undo')).activityBranches,initial.activityBranches);
    await redo();
    assert.deepEqual((await exportData('loop-redo')).activityBranches,edited);
  }
  const arms = initial.edges.filter(e=>e.from===head);
  const arm = arms.find(e=>e.to!==tail), bypass = arms.find(e=>e.to===tail);
  const next = initial.edges.find(e=>e.from===tail).to;
  assert.notEqual(next,arm.to);
  assert.ok(initial.edges.some(e=>e.from===next && e.to===connector));
  assert.equal(initial.nodes.filter(n=>n.type==='connector').length,1);
  await selectEdge(arm.id);
  await setField(prop('name'),'dispatch');
  await setField(prop('constraint'),'{batch}');
  const prior = (await exportData('prior')).activityBranches;
  await choose('branchTarget',tail);
  const expected = (await exportData('swapped')).activityBranches;
  const edge = id => expected.graph.edges.find(e=>e.id===id);
  assert.equal(edge(arm.id).to,tail);
  assert.equal(edge(arm.id).guard,'[yes]');
  assert.equal(edge(arm.id).constraint,'{batch}');
  assert.equal(edge(bypass.id).to,arm.to);
  assert.equal(edge(bypass.id).guard,'[else]');
  const same = async name => assert.deepEqual((await exportData(name)).activityBranches,expected);
  await undo();
  assert.deepEqual((await exportData('undone')).activityBranches,prior);
  await redo();
  await same('redone');
  const file = await download('export-json','.json','transfer');
  const project = await saveProject('decision-project');
  for (const [name,path,selector] of [['json',file,scope+'#file-input'],['smart-open',file],['project',project]]) {
    await newSession();
    await upload(path,selector);
    await loaded();
    await same(name);
  }
  for (const mode of ['smart','structured']) {
    await evaluate(layout => {document.querySelector('#fresh-layout').value = layout;},mode);
    await tool('fresh-projection');
    await waitFor(mode,() => evaluate(layout => document.querySelector('#toast').textContent.endsWith(' '+layout),mode));
    await same(mode);
    const xml = await svg(mode+'-svg');

    if (loop) {
      assert.ok(xml.includes('[again]') && xml.includes('min = 2, max = 5'));
      assert.equal(edge(testId).guard,'[again]');
    }
    for (const value of ['[yes]','[else]','dispatch','{batch}','>C<']) assert.ok(xml.includes(value),value);
    for (const flow of expected.graph.edges) assert.ok(xml.includes('data-edge="'+flow.id+'"'));
    await screenshot(mode);
  }
  await tool('save');
  await tool('random');
  await tool('open');
  await waitFor('browser saved',() => evaluate(() => !!document.querySelector('#saved-list [data-open]')));
  await click(scope+'#saved-list [data-open="structured-svg"]');
  await loaded();
  await same('browser');
  await panel();
  await click('.nv-create');
  await setField('.nv-dialog input','Decision snapshot');
  await submitView();
  await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());

  await selectEdge(arm.id);
  await choose('branchTarget',arm.to);
  const split = await exportData('returned-target');
  assert.deepEqual(split.activityBranches,prior);
  await panel();
  await click('.nv-open[aria-label$="Decision snapshot"]');
  await submitView();
  await same('named');
  await undo();
  await same('named-no-main-undo');
  await redo();
  await same('named-no-main-redo');
  await panel();
  await click('.nv-return');
  await submitView();
  assert.deepEqual((await exportData('returned')).activityBranches,split.activityBranches);
  await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());

  await selectEdge(arm.id);
  await choose('branchTarget',tail);
  await selectEdge(arm.id);
  await evaluate(selector => document.querySelector(selector).add(new Option('Invalid','missing')),prop('branchTarget'));
  await choose('branchTarget','missing');
  await same('rejected');
  await undo();
  assert.deepEqual((await exportData('undo-rejected')).activityBranches,split.activityBranches);
  await redo();
  await same('redo-rejected');

  if (loop) console.log('PASS 5.14 loop unit edit, rejected bounds, history, persistence and SVG');
  if (strict) console.log('PASS 5.5 repeated usage and strict operands');
  console.log('PASS 5.7 and 5.4 bypass, continuation, validation, history, storage, named views, JSON, project and both layouts');
  assert.deepEqual(runtimeErrors,[]);
  console.log('Evidence',artifacts);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  clearTimeout(timeout);
  chrome.kill();
  chrome.stdio[3].end();
});
