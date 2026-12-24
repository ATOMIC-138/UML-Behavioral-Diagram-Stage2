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
    const file = await waitFor('D project', () => readdirSync(artifacts).find(f => f.endsWith('.json') && files.get(f) !== statSync(join(artifacts, f)).mtimeMs));
    const copy = join(artifacts, name + '.json');
    writeFileSync(copy, readFileSync(join(artifacts, file)));
    return copy;
  };
  const samples = require('../activity/parallelSamples.cjs');
  const loaded = () => waitFor('branches',async () => (await state()).projectionPath === 'branches');
  const swap = value => evaluate(value => {
    const select = document.querySelector('#props [data-par-swap]');
    if (![...select.options].some(o => o.value === value)) throw Error('Missing member ' + value);
    select.value = value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  },value);
  for (const {name,source,context} of samples) {
    await newSession();
    assert.equal(await generate(source,'structured',context),null);
    await loaded();
    const start = await exportData(name+'-before');
    const par = start.activityBranches.graph.branches.find(g => g.kind === 'par');
    const [left,right] = par.operands;
    const first = name === 'three' ? left.members[1] : left.entry;
    const second = right.entry;
    await selectNode(par.head);
    assert.equal(await evaluate(() => document.querySelectorAll('#props [data-par-entry]').length),par.operands.length);
    await click('#props [data-par-entry="' + left.entry + '"]');
    if (first !== left.entry) await selectNode(first);
    await swap(second);
    const edited = await exportData(name+'-edited');
    const expected = edited.activityBranches;
    const changed = expected.graph.branches.find(g => g.head === par.head);
    const replace = id => id === first ? second : id === second ? first : id;
    assert.deepEqual(changed.operands,par.operands.map(o => ({
      ...o,entry:replace(o.entry),members:o.members.map(replace),exits:o.exits.map(replace),
    })));
    assert.deepEqual(expected.graph.nodes,start.activityBranches.graph.nodes);
    assert.deepEqual(expected.graph.edges,start.activityBranches.graph.edges.map(e =>
      ({...e,from:replace(e.from),to:replace(e.to)})));
    const same = async suffix => {
      const doc = await exportData(name+'-'+suffix);
      assert.deepEqual(doc.activityBranches,expected);
      for (const e of expected.graph.edges) {
        const edge = doc.edges.find(item => item.id === e.id);
        assert.deepEqual([edge.from,edge.to],[e.from,e.to]);
      }
    };
    if (name === 'invalid') {
      // Simulate a stale Inspector with a foreign action target.
      await evaluate(() => {
        const select = document.querySelector('#props [data-par-swap]');
        select.add(new Option('Invalid','missing'));
      });
      await swap('missing');
      assert.match(await evaluate(() => document.querySelector('#toast').textContent),/different operands/);
      await same('rejected');
    }
    await undo();
    assert.deepEqual((await exportData(name+'-undo')).activityBranches,start.activityBranches);
    await redo();
    await same('redo');
    const json = await download('export-json','.json',name+'-transfer');
    const project = await saveProject(name+'-project');
    await newSession();
    await upload(project);
    await loaded();
    await same('project-open');
    for (const layout of ['smart','structured']) {
      await evaluate(value => { document.querySelector('#fresh-layout').value = value; },layout);
      await tool('fresh-projection');
      await waitFor(layout, () => evaluate(value => document.querySelector('#toast').textContent.endsWith(' '+value),layout));
      await same(layout);
      const markup = await svg(name+'-'+layout+'-svg');
      const actual = await evaluate(xml => {
        const root = new DOMParser().parseFromString(xml,'image/svg+xml');
        return [...root.querySelectorAll('path[data-edge]')].map(path =>
          [path.dataset.edge,path.dataset.source,path.dataset.target]).sort();
      },markup);
      assert.deepEqual(actual,expected.graph.edges.map(e => [e.id,e.from,e.to]).sort());
      assert.ok(markup.includes('data-kind="fork"') && markup.includes('data-kind="join"'));
      if (name === 'guards') assert.ok(markup.includes('[ready]') && markup.includes('[else]'));
      if (name === 'invalid') assert.ok(markup.includes('joinSpec = ready'));
      if (name === 'local' || name === 'guards') await screenshot(name+'-'+layout);
    }
    if (name === 'two') {
      for (const [suffix,selector] of [['json',scope+'#file-input'],['smart-open',undefined]]) {
        await newSession();
        await upload(json,selector);
        await loaded();
        await same(suffix);
      }
      await tool('save');
      await tool('random');
      await tool('open');
      await waitFor('saved model', () => evaluate(() => !!document.querySelector('#saved-list [data-open]')));
      await click(scope+'#saved-list [data-open="two-smart-open"]');
      await loaded();
      await same('browser');
      await panel();
      await click('.nv-create');
      await setField('.nv-dialog input','Parallel snapshot');
      await submitView();
      await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());
      await selectNode(first);
      await swap(second);
      await panel();
      await click('.nv-open[aria-label$="Parallel snapshot"]');
      await submitView();
      await same('named');
      await panel();
      await click('.nv-return');
      await submitView();
      assert.deepEqual((await exportData('two-return')).activityBranches,start.activityBranches);
    }
    console.log('PASS 5.9',name);
  }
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
