// Uses a Chrome CDP pipe against the ordinary Vite app. No browser package required.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync, readdirSync, readFileSync, writeFileSync, statSync } = require('node:fs');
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
  if (suffix==='.svg' && process.env.GHIP_CAPTURE && /^[a-z0-9-]+$/i.test(name)) {
    const {data}=await command('Page.captureScreenshot',{format:'png'});
    require('node:fs').writeFileSync(join(artifacts,name+'.png'),Buffer.from(data,'base64'));
  }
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

async function selectEdge(id) {
  const point = await evaluate(id => {
    const edge = document.querySelector('.activity-workspace .edge-hit[data-id="' + id + '"]');
    // Multiple pin routes can cover the midpoint. Hit-test the entire real path.
    for (const fraction of [0.5, 0.3, 0.7, ...Array.from({length:39},(_,i)=>(i+1)/40)]) {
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

async function moveEdgeRoute(id) {
  const path = () => evaluate(id => document.querySelector('.activity-workspace .edge-hit[data-id="' + id + '"]').getAttribute('d'), id);
  await selectEdge(id);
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

const undo = () => click(scope + '[data-action=undo]');
const redo = () => click(scope + '[data-action=redo]');
const prop = field => scope + '#props [data-field="' + field + '"]';
const valueOf = selector => evaluate(selector => document.querySelector(selector)?.value, selector);
const canvasLabels = () => evaluate(() => [...document.querySelectorAll('.activity-workspace #canvas [data-layer=labels] text')]
  .map(text => text.textContent));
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
  const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
  await attach(targetId);
  await command('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: artifacts }, null);
  await command('Page.addScriptToEvaluateOnNewDocument', { source: 'window.confirm = () => true;' });
  await command('Page.navigate', { url: process.env.GHIP_ACTIVITY_URL || 'http://127.0.0.1:5187/' });
  await waitFor('Activity startup', async () => (await state())?.nodes.length > 0);
  await tab('Activity Diagram');

  if (process.argv.includes('--phase4') || process.argv.includes('--phase3') || process.argv.includes('--phase3-extra')) {
    await require('./activity-phase3.cjs')({artifacts,waitFor,command,moveEdgeRoute,generate,state,click,scope,selectNode,selectEdge,exportData,evaluate,undo,redo,download,setField,prop});
    assert.deepEqual(runtimeErrors,[]);
    console.log(process.argv.includes('--phase4') ? 'PASS Phase 4' : 'PASS Phase 3',artifacts);
    return;
  }
  if (process.argv.includes('--phase3-a')) {
    await require('./activity-scenario-a.cjs')({ generate, state, click, scope, selectNode, exportData, evaluate, valueOf, undo, redo, download, setField, prop, selectEdge, moveEdgeRoute });
    assert.deepEqual(runtimeErrors, []);
    return;
  }
  if (process.argv.includes('--data-demo') || process.argv.includes('--lanes') || process.argv.includes('--partition-demo') || process.argv.includes('--collections')) {
    const tool = name=>click(scope+'[data-action="'+name+'"]');
    const choose = (field,value)=>evaluate((selector,value)=>{
      const input=document.querySelector(selector);
      input.value=value;
      if (input.value!==value) throw Error('Missing '+value);
      input.dispatchEvent(new Event('change',{bubbles:true}));
    },prop(field),value);
    await require('./activity-semantic-persistence.cjs')({command,evaluate,attach,artifacts,tab,tool,
      selectNode,selectEdge,state,waitFor,exportData,download,prop,setField,click,undo,redo,choose,scope,generate});
    assert.deepEqual(runtimeErrors,[]);
    console.log('PASS focused browser',artifacts);
    return;
  }
  if (process.argv.includes('--decision-input-behavior')) {
    await require('./activity-decision-input-behavior.cjs')({ command, evaluate, attach, artifacts, tab, generate,
      selectEdge, selectNode, state, waitFor, exportData, download, setField, click, undo, redo, scope });
    assert.deepEqual(runtimeErrors, []);
    console.log('PASS decision input behavior acceptance', artifacts);
    return;
  }
  if (process.argv.includes('--transformation')) {
    await require('./activity-transformation.cjs')({ command, evaluate, attach, artifacts, tab, generate,
      selectEdge, state, waitFor, exportData, download, setField, click, undo, redo, scope });
    assert.deepEqual(runtimeErrors, []);
    console.log('PASS transformation behavior acceptance', artifacts);
    return;
  }
  if (process.argv.includes('--structural-link-actions')) {
    await require('./activity-structural-link-actions.cjs')({ command, evaluate, attach, artifacts, tab, generate,
      selectNode, state, waitFor, exportData, setField, click, undo, redo, scope });
    assert.deepEqual(runtimeErrors, []);
    console.log('PASS structural feature and link action acceptance', artifacts);
    return;
  }
  if (process.argv.includes('--selection')) {
    await require('./activity-selection.cjs')({ command, evaluate, attach, artifacts, tab, generate, selectNode, selectEdge,
      state, waitFor, exportData, setField, click, undo, redo, scope });
    assert.deepEqual(runtimeErrors, []);
    console.log('PASS selection behavior', artifacts);
    return;
  }
  if (process.argv.includes('--action-parameters')) {
    await require('./activity-action-parameters.cjs')({ command, evaluate, generate, selectNode, setField,
      scope, prop, click, undo, redo, exportData, download, waitFor, attach, tab, state, artifacts });
    assert.deepEqual(runtimeErrors, []);
    console.log('PASS 4.9 Action parameters', artifacts);
    return;
  }
  if (process.argv.includes('--edge-constraint')) {
    await require('./activity-edge-constraint.cjs')({ command, evaluate, generate, selectEdge, setField,
      scope, prop, click, undo, redo, exportData, download, waitFor, attach, tab, state, artifacts });
    assert.deepEqual(runtimeErrors, []);
    console.log('PASS 6.13 Edge constraint', artifacts);
    return;
  }
  if (process.argv.includes('--actions') || process.argv.includes('--accept-event')) {
    await require('./activity-action-semantics.cjs')({ command, evaluate, attach, artifacts, tab, generate, selectNode,
      state, waitFor, exportData, setField, click, undo, redo, scope });
    assert.deepEqual(runtimeErrors, []);
    console.log('PASS action semantics', artifacts);
    return;
  }
  assert.equal(await generate('iStart . iWork . iFinish . C'), null);
  const basic = await state();
  assert.deepEqual([basic.projectionPath, basic.semanticStatus, basic.nodes.length, basic.edges.length], ['semantic', 'synced', 5, 4]);
  assert.deepEqual(basic.nodes.filter(node => node.kind === 'action').map(node => node.label), ['iStart', 'iWork', 'iFinish']);
  const basicFile = await download('export-json', '.json', 'basic-semantic');
  const json = JSON.parse(readFileSync(basicFile, 'utf8'));
  assert.equal(json.format, 'activity-diagram-layout');
  assert.equal(json.meta.semanticDocument, undefined);
  assert.equal(json.meta.paBaseline, undefined);
  assert.equal(json.activitySemantic.document.processId, basic.processId);
  const legacyFile = join(artifacts, 'layout-only.json');
  const { activitySemantic, ...layoutOnly } = json;
  writeFileSync(legacyFile, JSON.stringify(layoutOnly));
  console.log('PASS native basic semantic generation and versioned save');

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
  await selectNode(uses[1].id);
  await click(scope + '[data-action=add-note]');
  await setField(prop('text'), 'Second occurrence');
  assert.equal((await state()).semanticStatus, 'synced');
  const annotated = await exportData('notes-attached');
  assert.equal(annotated.activitySemantic.notes[0].attachTo, uses[1].id);
  assert.equal(annotated.activitySemantic.notes[0].text, 'Second occurrence');
  await click(scope + '[data-action=add-lane]');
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
  await click(scope + '[data-action=add-lane]');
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
  assert.equal((await canvasLabels()).filter(label => label === '[pending]').length, 1);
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
  await waitFor('record-backed interrupt example', async () => (await state()).edges.some(edge => edge[1] === 'interrupt'));
  assert.equal((await state()).projectionPath, 'handlers');
  assert.equal((await state()).semanticStatus, 'synced');
  const svgFile = await download('export-svg', '.svg', 'interrupt-example');
  const svg = readFileSync(svgFile, 'utf8');
  assert.match(svg, /data-region-kind="interruptible"/);
  assert.match(svg, /data-kind="interrupt"/);
  console.log('PASS compatibility example with interrupt notation and SVG export');

  assert.equal(await generate('iBeforeOpen . C'), null);
  const { root } = await command('DOM.getDocument');
  const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector: scope + '#file-input' });
  await command('DOM.setFileInputFiles', { nodeId, files: [legacyFile] });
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
  await command('Target.activateTarget', { targetId }, null);
  assert.equal((await state()).nodes.length, 30);
  assert.deepEqual(runtimeErrors, []);
  console.log('PASS Shared Inspector semantic preview, opener unchanged, zero runtime exceptions');

  const interruptFile = await require('./activity-scenario-a.cjs')({ generate, state, click, scope, selectNode, exportData, evaluate, valueOf, undo, redo, download, setField, prop, selectEdge, moveEdgeRoute });

  // A. Occurrence and shared labels use the same existing Inspector and shared dialog.
  assert.equal(await generate('iCancel . iCancel . iCheck . C', 'smart'), null);
  const [firstCancel, secondCancel] = (await state()).nodes.filter(node => node.label === 'iCancel');
  const cancelLabels = async () => (await state()).nodes.filter(node => [firstCancel.id, secondCancel.id].includes(node.id)).map(node => node.label);
  const expectCancels = async (first, second) => waitFor(`cancel labels ${first}, ${second}`, async () => {
    const names = await cancelLabels();
    return names[0] === first && names[1] === second;
  });
  await selectNode(secondCancel.id);
  await setField(prop('label'), 'Second cancel');
  assert.equal(await valueOf(prop('label')), 'Second cancel', await evaluate(() => document.querySelector('.activity-workspace #toast').textContent));
  await expectCancels('iCancel', 'Second cancel');
  assert.deepEqual([(await state()).semanticStatus, (await state()).sourceStale], ['synced', 'true']);
  await undo();
  await expectCancels('iCancel', 'iCancel');
  assert.equal((await state()).sourceStale, 'false');
  await redo();
  await expectCancels('iCancel', 'Second cancel');
  await click(scope + '[data-cmd=edit-interaction]');
  const sharedName = '.ie-card label:has(input):not(:has(input[list]))';
  await waitFor('shared interaction dialog name', () => evaluate(selector => {
    const field = [...document.querySelectorAll(selector)].find(label => label.textContent.includes('Name / Action label'));
    if (field) field.querySelector('input').setAttribute('data-test-shared-name', '');
    return Boolean(field);
  }, sharedName));
  assert.equal(await valueOf('[data-test-shared-name]'), 'iCancel');
  await setField('[data-test-shared-name]', 'Cancel order');
  await click('.ie-card button[type=submit]');
  await expectCancels('Cancel order', 'Second cancel');
  await click(scope + '[data-cmd=clear-local-label]');
  await expectCancels('Cancel order', 'Cancel order');
  await undo();
  await expectCancels('Cancel order', 'Second cancel');
  await undo();
  await expectCancels('iCancel', 'Second cancel');
  await redo();
  await expectCancels('Cancel order', 'Second cancel');
  await redo();
  await expectCancels('Cancel order', 'Cancel order');
  await undo();
  await expectCancels('Cancel order', 'Second cancel');
  await setField(prop('label'), 'New second label');
  await expectCancels('Cancel order', 'New second label');
  await redo();
  await expectCancels('Cancel order', 'New second label');
  const cancelData = await exportData('semantic-label-history');
  assert.equal(new Set(cancelData.nodes.filter(node => node.interaction === 'iCancel').map(node => node.usageId)).size, 2);
  assert.equal((await state()).semanticStatus, 'synced');
  console.log('PASS Phase 2B-1 A: occurrence label, shared rename, clear override and multi-step Undo/Redo');

  // B. Change the incoming guard in the existing edge Inspector.
  const edgeContext = { interactions: { iWork: { guard: 'pending' } } };
  assert.equal(await generate(guardSource, 'structured', edgeContext), null);
  const edgeStart = await state();
  const workId = edgeStart.nodes.find(node => node.label === 'iWork').id;
  const control = edgeStart.edges.find(([, kind, , target]) => kind === 'control' && target === workId);
  const oldEdge = (await exportData('semantic-guard-before')).edges.find(edge => edge.id === control[0]);
  await selectEdge(control[0]);
  await setField(prop('label'), '[ready]');
  await waitFor('updated guard on canvas', async () => (await canvasLabels()).includes('[ready]'));
  const newGuardSvg = await download('export-svg', '.svg', 'semantic-guard-edited');
  assert.match(readFileSync(newGuardSvg, 'utf8'), />\[ready\]<\/text>/);
  const newEdge = (await exportData('semantic-guard-edited')).edges.find(edge => edge.id === control[0]);
  assert.deepEqual([newEdge.id, newEdge.from, newEdge.to, newEdge.conditionId, newEdge.label],
    [oldEdge.id, oldEdge.from, oldEdge.to, oldEdge.conditionId, '[ready]']);
  await undo();
  assert.equal(await valueOf(prop('label')), '[pending]');
  await redo();
  assert.equal(await valueOf(prop('label')), '[ready]');
  await setField(prop('label'), '');
  assert.equal(await valueOf(prop('label')), '', await evaluate(() => document.querySelector('.activity-workspace #toast').textContent));
  await waitFor('removed guard', async () => !(await canvasLabels()).some(label => label === '[ready]' || label === '[pending]'));
  const cleared = (await exportData('semantic-guard-cleared')).edges.find(edge => edge.id === control[0]);
  assert.ok(cleared && !cleared.label && !cleared.conditionId);
  await undo();
  assert.equal(await valueOf(prop('label')), '[ready]');
  await redo();
  assert.equal(await valueOf(prop('label')), '');
  assert.equal(await generate(guardSource, 'structured', edgeContext), null);
  assert.deepEqual([(await state()).processId, (await state()).sourceStale, (await state()).semanticStatus], [edgeStart.processId, 'true', 'synced']);
  assert.ok(!(await canvasLabels()).includes('[pending]'));
  console.log('PASS Phase 2B-1 B: guard edit/clear, stable IDs, editor SVG and source-stale protection');

  // C. Edit each end of a direct object flow and check the actual layout document.
  const pinContext = {
    interactions: { iStart: { outputs: ['ticket : Ticket'] }, iWork: { inputs: ['ticket : Ticket', 'unused : Spare'] } },
    objectFlows: [{ from: 'iStart', fromPin: 'ticket', to: 'iWork', toPin: 'ticket' }],
  };
  assert.equal(await generate(guardSource, 'smart', pinContext), null);
  const initial = await exportData('initial');
  const flow = initial.edges.find(e => e.kind === 'object');
  await selectNode(flow.to);
  const targetField = f => prop(f) + '[data-pin-id="' + flow.targetPin + '"]';
  await setField(targetField('pin-type'), 'Receipt');
  await click(scope + '#props details summary');
  const bulk = await valueOf(prop('pins'));
  await setField(prop('pins'), bulk + '\nin spare : Extra');
  const added = await exportData('added');
  assert.match(bulk, /ticket : Receipt/);
  assert.equal(added.nodes.find(n => n.id === flow.to).pins.find(p => p.id === flow.targetPin).type, 'Receipt');
  assert.equal(added.edges.find(e => e.id === flow.id).targetPin, flow.targetPin);
  await undo();
  await redo();
  await undo();
  await setField(targetField('pin-name'), 'connected');
  assert.match(await valueOf(prop('pins')), /connected : Receipt/);
  await undo();
  await undo();
  const unused = initial.nodes.find(n => n.id === flow.to).pins.find(p => p.name === 'unused');
  await setField(prop('pin-name') + '[data-pin-id="' + unused.id + '"]', 'free');
  assert.match(await valueOf(prop('pins')), /free : Spare/);
  const draft = await valueOf(prop('pins')) + '\nin pending';
  await evaluate((selector, text) => { document.querySelector(selector).value = text; }, prop('pins'), draft);
  await setField(targetField('pin-name'), '');
  await setField(targetField('pin-name'), 'valid');
  assert.equal(await valueOf(prop('pins')), draft);
  assert.equal(await valueOf(targetField('pin-name')), 'valid');
  await undo();
  await undo();
  const pinsState = await state();
  assert.equal(pinsState.projectionPath, 'semantic');
  const pinOriginal = await exportData('semantic-pins-before');
  const originalFlow = pinOriginal.edges.find(edge => edge.kind === 'object');
  const output = pinOriginal.nodes.find(node => node.id === originalFlow.from);
  const input = pinOriginal.nodes.find(node => node.id === originalFlow.to);
  const pinProp = (field, id) => prop(field) + '[data-pin-id="' + id + '"]';
  await selectNode(output.id);
  await setField(pinProp('pin-name', originalFlow.sourcePin), 'issued');
  await selectNode(input.id);
  await setField(pinProp('pin-name', originalFlow.targetPin), 'received');
  await setField(pinProp('pin-type', originalFlow.targetPin), 'Receipt');
  const afterThree = await state();
  await setField(pinProp('pin-name', originalFlow.targetPin), '');
  assert.equal(await valueOf(pinProp('pin-name', originalFlow.targetPin)), 'received');
  assert.match(await evaluate(() => document.querySelector('.activity-workspace #toast').textContent), /Pin 名稱不可空白/);
  assert.deepEqual(await state(), afterThree);
  await undo();
  assert.equal(await valueOf(pinProp('pin-type', originalFlow.targetPin)), 'Ticket');
  await undo();
  assert.equal(await valueOf(pinProp('pin-name', originalFlow.targetPin)), 'ticket');
  await undo();
  await selectNode(output.id);
  assert.equal(await valueOf(pinProp('pin-name', originalFlow.sourcePin)), 'ticket');
  await redo();
  assert.equal(await valueOf(pinProp('pin-name', originalFlow.sourcePin)), 'issued');
  await redo();
  await redo();
  await selectNode(input.id);
  assert.equal(await valueOf(pinProp('pin-name', originalFlow.targetPin)), 'received');
  assert.equal(await valueOf(pinProp('pin-type', originalFlow.targetPin)), 'Receipt');
  const pinData = await exportData('semantic-pins-edited');
  const editedFlow = pinData.edges.find(edge => edge.id === originalFlow.id);
  assert.deepEqual([editedFlow.from, editedFlow.to, editedFlow.sourcePin, editedFlow.targetPin],
    [originalFlow.from, originalFlow.to, originalFlow.sourcePin, originalFlow.targetPin]);
  const pinsSvg = await download('export-svg', '.svg', 'semantic-pins-edited');
  assert.match(readFileSync(pinsSvg, 'utf8'), /issued/);
  assert.match(readFileSync(pinsSvg, 'utf8'), /received.*Receipt/);
  console.log('PASS Phase 2B-1 C: direct object flow stays attached through pin edits, rollback and Undo/Redo');

  // D. Geometry-only edits round-trip without losing synchronization, then a structural edit goes stale.
  const clean = await state();
  const nodeX = () => evaluate(id => document.querySelector('.activity-workspace .node-hit[data-id="' + id + '"]').getBoundingClientRect().x, output.id);
  const originalX = await nodeX();
  await dragNode(output.id);
  const movedX = await nodeX();
  assert.equal((await state()).semanticStatus, 'synced');
  const route = clean.edges.find(([, kind, from, to]) => kind === 'control' && from === output.id && to === input.id);
  const pathOf = edgeId => evaluate(id => document.querySelector('.activity-workspace .edge-hit[data-id="' + id + '"]').getAttribute('d'), edgeId);
  const oldPath = await pathOf(route[0]);
  await moveEdgeRoute(route[0]);
  const movedPath = await pathOf(route[0]);
  await undo();
  await waitFor('route undo', async () => await pathOf(route[0]) === oldPath);
  await redo();
  await waitFor('route redo', async () => await pathOf(route[0]) === movedPath);
  await undo();
  await undo();
  await waitFor('node movement undo', async () => Math.abs(await nodeX() - originalX) < 1);
  await redo();
  await waitFor('node movement redo', async () => Math.abs(await nodeX() - movedX) < 1);
  await redo();
  await waitFor('route redo after node movement', async () => await pathOf(route[0]) === movedPath);
  assert.deepEqual([(await state()).semanticStatus, (await state()).processId], ['synced', clean.processId]);
  await click(scope + '[data-action=add-lane]');
  assert.equal((await state()).semanticStatus, 'stale');
  await click(scope + '[data-action=structured-layout]');
  assert.equal((await state()).semanticStatus, 'stale');
  await undo();
  assert.equal((await state()).semanticStatus, 'synced');
  assert.equal(await evaluate(() => document.querySelector('.activity-workspace [data-action=redo]').disabled), false);
  await redo();
  assert.equal((await state()).semanticStatus, 'stale');
  assert.match(await generate(guardSource, 'smart', pinContext), /unsynchronized edits/);
  await click(scope + '#pa-dialog button[value=cancel]');
  assert.equal(await generate('iNextDiagram . C'), null);
  const next = await state();
  await undo();
  assert.deepEqual(await state(), next);
  console.log('PASS Phase 2B-1 D: route history, structural stale protection and document isolation');

  const tool = name => click(scope + '[data-action="' + name + '"]');
  const choose = (field, value) => evaluate((selector, value) => {
    const select = document.querySelector(selector);
    select.value = value;
    if (select.value !== value) throw Error('Missing option ' + value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, prop(field), value);
  const toastText = () => evaluate(() => document.querySelector('.activity-workspace #toast').textContent);
  const existing = next.nodes.find(n => n.kind === 'action');
  await tool('mode-add-node');
  const space = await evaluate(() => {
    const canvas = document.querySelector('.activity-workspace #canvas').getBoundingClientRect();
    for (let y = canvas.bottom - 55; y > canvas.top + 60; y -= 20) {
      for (let x = canvas.left + 90; x < canvas.right - 90; x += 15) {
        if ([-65, 0, 65].every(dx => [-32, 0, 32].every(dy =>
          document.elementFromPoint(x + dx, y + dy)?.matches('.lane-body')))) return { x, y };
      }
    }
  });
  assert.ok(space, 'free lane space');
  for (const kind of ['call', 'initial', 'flowFinal', 'activityFinal', 'connector', 'action']) {
    await evaluate(kind => {
      document.querySelector('.activity-workspace #semantic-kind').value = kind;
      if (kind === 'call') { const saved = window.prompt; window.prompt = () => { window.prompt = saved; return 'ProcessA'; }; }
    }, kind);
    if (kind !== 'call') await tool('mode-add-node');
    if (kind === 'action') break;
    for (const type of ['mousePressed', 'mouseReleased']) {
      await command('Input.dispatchMouseEvent', { type, button: 'left', clickCount: 1, ...space });
    }
    const expanded = await exportData('created-' + kind);
    const extra = expanded.nodes.find(n => !next.nodes.some(old => old.id === n.id));
    assert.equal(extra?.type, kind, await toastText());
    if (kind === 'call') {
      await setField(prop('label'), 'Call alias');
      assert.equal((await exportData('call-alias')).nodes.find(n => n.id === extra.id).ref, 'ProcessA');
    }
    await tool('delete');
    assert.equal((await state()).semanticStatus, 'synced', await toastText());
  }
  for (const type of ['mousePressed', 'mouseReleased']) {
    await command('Input.dispatchMouseEvent', { type, button: 'left', clickCount: 1, ...space });
  }
  const created = await waitFor('new action', async () => (await state()).nodes.find(n => !next.nodes.some(old => old.id === n.id)));
  await setField(prop('pins'), 'in data : Ticket @left\nout result : Ticket @right');
  assert.equal((await state()).semanticStatus, 'synced', await toastText());
  await selectNode(existing.id);
  await setField(prop('pins'), 'in dest : Ticket\nout start : Ticket\nout unused');
  await click(scope + '#props details summary');
  await setField(prop('pins'), 'in dest : Ticket\nout start : Ticket');
  const withPins = await exportData('with-pins');
  assert.equal(withPins.nodes.find(n => n.id === existing.id).pins.length, 2);
  const link = async action => {
    await tool(action);
    await selectNode(existing.id);
    await selectNode(created.id);
  };
  await link('mode-connect');
  await setField(prop('name'), 'handover');
  await setField(prop('constraint'), '{limit}');
  await setField(prop('weight'), '3');
  await setField(prop('label'), '[ready]');
  const newControl = (await exportData('control')).edges.find(e => e.name === 'handover');
  assert.ok(newControl, await toastText());
  assert.equal(newControl.weight, '3');
  await choose('to', next.nodes.find(n => n.kind === 'initial').id);
  assert.equal(await valueOf(prop('to')), created.id);
  await choose('to', next.nodes.find(n => n.kind === 'connector').id);
  await choose('from', created.id);
  const rewired = (await exportData('rewired')).edges.find(e => e.id === newControl.id);
  for (const key of ['name', 'constraint', 'weight', 'label', 'conditionId', 'kind']) assert.equal(rewired[key], newControl[key]);
  assert.deepEqual([rewired.from, rewired.to], [created.id, next.nodes.find(n => n.kind === 'connector').id]);
  await tool('delete');
  await undo();
  await redo();
  await link('object-flow');
  const linked = await exportData('linked');
  const object = linked.edges.find(e => e.kind === 'object');
  assert.ok(object?.sourcePin && object.targetPin, await toastText());
  assert.equal(linked.edges.some(e => e.id === newControl.id), false);
  const visibleGeometry = await evaluate(() => {
    const root = document.querySelector('.activity-workspace #canvas');
    const boxes = [...root.querySelectorAll('.node-hit')].map(n => n.getBoundingClientRect());
    return boxes.every((a, i) => boxes.slice(i + 1).every(b =>
      a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)) &&
      [...root.querySelectorAll('.edge-hit')].every(path => path.getTotalLength() > 0);
  });
  assert.ok(visibleGeometry, await evaluate(() => JSON.stringify([...document.querySelectorAll('.activity-workspace #canvas .node-hit, .activity-workspace #canvas .edge-hit')].map(n => {
    const { x, y, width, height } = n.getBoundingClientRect();
    return [x, y, width, height, n.getTotalLength()];
  }))));
  await choose('sourcePin', '');
  assert.equal(await valueOf(prop('sourcePin')), object.sourcePin);
  await choose('from', created.id);
  await choose('to', existing.id);
  const redirected = (await exportData('redirected')).edges.find(e => e.id === object.id);
  assert.deepEqual([redirected.sourcePin, redirected.targetPin],
    [created, existing].map((n, i) => linked.nodes.find(node => node.id === n.id).pins.find(p => p.dir === (i ? 'in' : 'out')).id));
  await undo();
  await undo();
  await tool('fit');
  await selectNode(created.id);
  await click(scope + '#props details summary');
  await setField(prop('pins'), 'out result : Ticket @right');
  assert.match(await toastText(), /pin/);
  await tool('delete');
  const deleted = await exportData('deleted');
  assert.ok(!deleted.nodes.some(n => n.id === created.id) && !deleted.edges.some(e => e.id === object.id));
  await undo();
  assert.deepEqual((await exportData('restored')).edges, linked.edges);
  await redo();
  assert.equal((await state()).semanticStatus, 'synced');
  await undo();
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
  await selectNode(created.id);
  await tool('delete');
  const parked = await state();
  await panel();
  await click('.nv-open[aria-label$="Linked flow"]');
  await submitView();
  await undo();
  assert.equal((await state()).nodes.length, linked.nodes.length);
  await panel();
  await click('.nv-return');
  await submitView();
  assert.deepEqual(await state(), parked);
  await undo();
  assert.deepEqual((await exportData('resumed')).edges, linked.edges);
  await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());
  assert.equal(await generate('iNextDiagram . C', 'smart'), null);
  assert.deepEqual((await exportData('fresh')).edges.map(e => e.id), linked.edges.map(e => e.id));
  console.log('PASS Phase 2B-2 toolbar, pins, reconnect, cascade, history and fresh generation');

  const { upload, newSession } = await require('./activity-semantic-persistence.cjs')({
    command, evaluate, attach, targetId, preview, artifacts, tab, tool, selectNode, selectEdge,
    state, waitFor, exportData, download, prop, setField, click, undo, redo, choose, scope, existing, created, interruptFile,
  });
  await require('./activity-object-store.cjs')({ generate, state, selectNode, prop, setField, exportData,
    download, undo, redo, tool, upload, waitFor, evaluate, toastText, scope, artifacts });
  await tool('process-algebra');
  await evaluate(() => {
    const root = document.querySelector('.activity-workspace');
    const s = root.querySelector('#pa-example');
    s.value = 'parameters';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    root.querySelector('#pa-load').click();
  });
  await waitFor('parameter nodes', () => evaluate(() => !!document.querySelector('.activity-workspace .node-hit[data-id="source"]')));
  const original = await exportData('parameters-before');
  await selectNode('source');
  await choose('parameterId', 'approved');
  assert.deepEqual((await exportData('parameters-rejected')).activityData, original.activityData);
  await selectNode('source');
  await choose('parameterId', 'revision');
  const streamField = prop('parameterStreaming');
  const streamChecked = () => evaluate(selector => document.querySelector(selector).checked, streamField);
  assert.equal(await streamChecked(), false);
  await click(streamField);
  assert.equal(await streamChecked(), true);
  await choose('parameterId', 'draft');
  assert.equal(await streamChecked(), false);
  await choose('parameterId', 'revision');
  assert.equal(await streamChecked(), true);
  await click(streamField);
  assert.equal(await streamChecked(), false);
  await undo();
  assert.equal(await streamChecked(), true);
  await redo();
  assert.equal(await streamChecked(), false);
  await undo();
  await setField(prop('parameterName'), 'Revised');
  await selectNode('destination');
  assert.equal(await streamChecked(), false);
  await click(streamField);
  await setField(prop('parameterName'), 'Accepted');
  const changed = await exportData('parameters-edited');
  const params = changed.activityData.graph;
  assert.equal(params.nodes.find(n => n.id === 'source').parameterId, 'revision');
  assert.deepEqual(params.meta.activity.parameters.map(p => p.name), ['Draft', 'Revised', 'Accepted']);
  assert.deepEqual(params.meta.activity.parameters.map(p => p.streaming), [undefined, true, true]);
  assert.deepEqual(changed.meta.source, original.meta.source);
  assert.deepEqual(params.nodes.filter(n => n.pins), original.activityData.graph.nodes.filter(n => n.pins));
  assert.deepEqual(params.edges, original.activityData.graph.edges);
  await undo();
  assert.equal((await exportData('parameters-undo')).activityData.graph.meta.activity.parameters[2].name, 'Approved');
  await redo();
  const paramFile = join(artifacts, 'parameters-import.json');
  writeFileSync(paramFile, JSON.stringify(await exportData('parameters-redo')));
  await tool('random');
  await upload(paramFile, scope + '#file-input');
  await waitFor('reopen parameters', async () => (await state()).projectionPath === 'data');
  const reopenProject = async path => {
    const files = new Map(readdirSync(artifacts).map(f => [f, statSync(join(artifacts, f)).mtimeMs]));
    await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
    // A prior single-diagram export may finish updating its mtime after the click.
    // Projects can retain a custom file name, so identify them by their contents.
    const file = await waitFor('project download', () => readdirSync(artifacts).find(f => {
      const path = join(artifacts, f);
      if (!f.endsWith('.json') || files.get(f) === statSync(path).mtimeMs) return false;
      try { return !!JSON.parse(readFileSync(path, 'utf8')).diagrams?.activity; }
      catch { return false; }
    }));
    await newSession();
    await upload(join(artifacts, file));
    await waitFor('project reopen ' + path, async () => (await state()).projectionPath === path);
  };
  await reopenProject('data');
  assert.deepEqual((await exportData('parameters-project')).activityData, changed.activityData);
  for (const layout of ['smart', 'structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
    await tool('fresh-projection');
    assert.ok((await toastText()).endsWith(' ' + layout));
    assert.deepEqual((await exportData('parameters-' + layout)).activityData, changed.activityData);
    const svg = readFileSync(await download('export-svg', '.svg', 'parameters-' + layout), 'utf8');
    for (const label of ['act Review reports', 'Revised : Report', 'Accepted : Report']) assert.ok(svg.includes(label), label);
    assert.equal(svg.split('{stream}').length - 1, 2);
  }
  console.log('PASS 6.8 activity parameters', artifacts);
  // Add a declaration and boundary node atomically, then edit the declaration.
  await selectNode('source');
  await evaluate(() => { document.querySelector('[data-new-param="name"]').closest('details').open = true; });
  await setField(scope+'[data-new-param="name"]','Audit');
  await setField(scope+'[data-new-param="typeId"]','Text');
  await click(scope+'[data-new-param="streaming"]');
  await click(scope+'[data-cmd="add-parameter"]');
  const addedParameter = await exportData('declared-added');
  const audit = addedParameter.nodes.find(n => n.parameterId && n.label === 'Audit');
  assert.ok(audit && audit.parameterId && audit.parameterId !== audit.id);
  assert.equal(addedParameter.meta.activity.version,1);
  await undo();
  assert.deepEqual((await exportData('declared-undo')).activityData,changed.activityData);
  await redo();
  assert.deepEqual((await exportData('declared-redo')).activityData,addedParameter.activityData);
  await selectNode(audit.id);
  await setField(prop('parameterType'),'AuditTrail');
  await choose('parameterDirection','return');
  const finalParams = await exportData('declared-final');
  const param = finalParams.meta.activity.parameters.find(p => p.id === audit.parameterId);
  assert.deepEqual(param,{id:audit.parameterId,name:'Audit',typeId:'AuditTrail',direction:'return',streaming:true});
  await undo();
  assert.equal((await exportData('direction-undo')).meta.activity.parameters.at(-1).direction,'in');
  await redo();
  await reopenProject('data');
  for (const layout of ['smart','structured']) {
    await evaluate(mode => {document.querySelector('#fresh-layout').value = mode;},layout);
    await tool('fresh-projection');
    assert.ok((await toastText()).endsWith(' '+layout));
    const rebuilt = await exportData('declared-'+layout);
    assert.deepEqual(rebuilt.activityData,finalParams.activityData);
    const port = id => rebuilt.nodes.find(n => n.id === id);
    const center = n => n.x+n.width/2;
    assert.ok(Math.abs(center(port(audit.id))-center(port('destination'))) < 0.01);
    assert.equal(port(audit.id).parameterId,audit.parameterId);
    const markup = readFileSync(await download('export-svg','.svg','declared-'+layout),'utf8');
    assert.ok(markup.includes('Audit : AuditTrail'));
    assert.equal(markup.split('{stream}').length - 1, 3);
  }
  console.log('PASS 9.9 parameter Streaming, rebind, history, creation, project and both layouts', artifacts);
  console.log('PASS 6.8 versioned declaration creation, direction, type and isolated reopen');
  await upload(join(artifacts, 'notes-attached.json'), scope + '#file-input');
  await waitFor('note import', async () => {
    const current = await state();
    return current.semanticStatus === 'synced' && current.processId === annotated.activitySemantic.document.processId;
  });
  await tool('add-note');
  await setField(prop('text'), 'Independent note');
  await choose('attachTo', uses[0].id);
  await undo();
  const free = await exportData('notes-free');
  assert.equal(free.activitySemantic.notes[1].attachTo, undefined);
  await redo();
  assert.equal((await exportData('notes-redo')).activitySemantic.notes[1].attachTo, uses[0].id);
  await undo();
  await reopenProject('semantic');
  for (const layout of ['smart', 'structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
    await tool('fresh-projection');
    assert.ok((await toastText()).endsWith(' ' + layout));
    assert.deepEqual((await exportData('notes-' + layout)).activitySemantic.notes, free.activitySemantic.notes);
    const svg = readFileSync(await download('export-svg', '.svg', 'notes-' + layout), 'utf8');
    for (const label of ['Second occurrence', 'Independent note']) assert.ok(svg.includes(label), label);
  }
  console.log('PASS 6.14 attached and independent notes', artifacts);
  const previousTargets = new Set((await command('Target.getTargets', {}, null)).targetInfos.map(t => t.targetId));
  await evaluate(() => {
    const inspector = document.querySelector('.process-inspector');
    inspector.open = true;
    const source = inspector.querySelector('textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(source,
      'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate]) . C');
    source.dispatchEvent(new Event('input', { bubbles: true }));
    [...inspector.querySelectorAll('button')].find(b => b.textContent === 'Generate preview').click();
  });
  const wrapperTab = await waitFor('wrapper preview tab', async () =>
    (await command('Target.getTargets', {}, null)).targetInfos.find(t =>
      !previousTargets.has(t.targetId) && t.url.includes('converted=')));
  await attach(wrapperTab.targetId);
  await waitFor('wrapper preview', async () => (await state())?.projectionPath === 'data');
  const wrapper = await exportData('wrapper-before');
  const owner = wrapper.nodes.find(n => n.label === 'Calculate').id;
  const automatic = wrapper.activityData.graph.notes[0];
  assert.equal(automatic.attachTo, owner);
  assert.equal(automatic.text, 'pre: i = 0\npost: i++');
  await selectNode(owner);
  await tool('add-note');
  await setField(prop('text'), 'Manual');
  await tool('add-note');
  await setField(prop('text'), 'Independent');
  const mixed = await exportData('wrapper-edited');
  assert.deepEqual(mixed.activityData.graph.notes, [automatic,
    { id: mixed.notes[1].id, text: 'Manual', attachTo: owner },
    { id: mixed.notes[2].id, text: 'Independent' }]);
  await reopenProject('data');
  for (const layout of ['smart', 'structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
    await tool('fresh-projection');
    assert.ok((await toastText()).endsWith(' ' + layout));
    const rebuilt = await exportData('wrapper-' + layout);
    assert.deepEqual(rebuilt.activityData, mixed.activityData);
    const [auto, manual] = rebuilt.notes;
    assert.ok(manual.y >= auto.y + auto.height);
    const svg = readFileSync(await download('export-svg', '.svg', 'wrapper-' + layout), 'utf8');
    for (const label of ['pre: i = 0', 'post: i++', 'Manual', 'Independent']) assert.ok(svg.includes(label), label);
  }
  console.log('PASS 6.14 shared wrapper with attached and free user notes', artifacts);
  assert.equal(await generate('iCollect . iDispatch . C', 'smart'), null);
  const initialWeight = await exportData('weight-before');
  const dispatch = initialWeight.nodes.find(n => n.interaction === 'iDispatch');
  const flowId = initialWeight.edges.find(e => e.to === dispatch.id).id;
  const weightedEdge = data => data.edges.find(e => e.id === flowId);
  await selectEdge(flowId);
  await setField(prop('label'), '[ready]');
  await setField(prop('constraint'), '{limit}');
  await setField(prop('weight'), '  batchSize + 1  ');
  const weighted = await exportData('weight-edited');
  assert.equal(weightedEdge(weighted).weight, 'batchSize + 1');
  assert.equal(weightedEdge(weighted.activitySemantic.document).weight, 'batchSize + 1');
  assert.ok(await evaluate(() => document.querySelector('.activity-workspace #canvas').textContent.includes('{weight = batchSize + 1}')));
  await setField(prop('weight'), '');
  assert.equal(weightedEdge(await exportData('weight-cleared')).weight, undefined);
  await undo();
  assert.equal(weightedEdge(await exportData('weight-undo')).weight, 'batchSize + 1');
  await redo();
  assert.equal(weightedEdge(await exportData('weight-redo')).weight, undefined);
  await undo();
  await reopenProject('semantic');
  assert.equal(weightedEdge(await exportData('weight-project')).weight, 'batchSize + 1');
  for (const layout of ['smart', 'structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
    await tool('fresh-projection');
    assert.ok((await toastText()).endsWith(' ' + layout));
    const rebuilt = await exportData('weight-' + layout);
    for (const key of ['from','to','conditionId','label','constraint','weight'])
      assert.equal(weightedEdge(rebuilt)[key], weightedEdge(weighted)[key]);
    const svg = readFileSync(await download('export-svg', '.svg', 'weight-' + layout), 'utf8');
    for (const label of ['[ready]', '{limit}', '{weight = batchSize + 1}']) assert.ok(svg.includes(label), label);
  }
  console.log('PASS 9.4 edge weight', artifacts);
  await selectEdge(flowId);
  await setField(prop('probability'), '0.625');
  const outcome = await exportData('outcome-edited');
  assert.equal(weightedEdge(outcome.activitySemantic.document).probability, 0.625);
  await undo();
  assert.equal(weightedEdge(await exportData('outcome-undo')).probability,undefined);
  await redo();
  assert.deepEqual((await exportData('outcome-redo')).activitySemantic,outcome.activitySemantic);
  await reopenProject('semantic');
  for (const layout of ['smart', 'structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
    await tool('fresh-projection');
    assert.ok((await toastText()).endsWith(' ' + layout));
    const rebuilt = await exportData('outcome-' + layout);
    assert.deepEqual(rebuilt.activitySemantic, outcome.activitySemantic);
    assert.equal(weightedEdge(rebuilt).probability, 0.625);
    const separate = await evaluate(() => {
      const boxes = [...document.querySelectorAll('.activity-workspace #canvas [data-layer=labels] text')]
        .filter(t => ['[ready]', '{limit}', '{weight = batchSize + 1}', '{probability = 0.625}'].includes(t.textContent))
        .map(t => t.getBoundingClientRect());
      return boxes.length === 4 && boxes.every((a, i) => boxes.slice(i + 1).every(b =>
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top));
    });
    assert.ok(separate, 'probability, weight, guard and constraint have distinct positions in ' + layout);
    const svg = readFileSync(await download('export-svg', '.svg', 'outcome-' + layout), 'utf8');
    for (const text of ['[ready]', '{limit}', '{weight = batchSize + 1}', '{probability = 0.625}'])
      assert.ok(svg.includes(text), text);
  }
  console.log('PASS 9.12 probability', artifacts);
  // Plain notes now have a data record. Keep the legacy refusal and history assertions on guarded notes.
  await evaluate(() => {
    const select = document.querySelector('.activity-workspace #sample-select');
    select.value = [...select.options].find(option => option.label === 'Notes attached to actions').value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  assert.equal((await state()).projectionPath, 'data');
  assert.equal(await generate('i1 . i2 . C','structured',{
    interactions:{i1:'Validate Input',i2:{label:'Save Record',guard:'valid'}},
    notes:[{text:'Check status',attachTo:'i2'}],
  }),null);
  await tool('save');
  const legacy = await waitFor('clean legacy diagram', async () => {
    const doc = await state();
    return doc.projectionPath === 'legacy' && doc.dirty === 'false' ? doc : null;
  });
  await tool('fresh-projection');
  assert.match(await toastText(), /同步語意/);
  assert.deepEqual(await state(), legacy);
  const legacyAction = legacy.nodes.find(node => node.label === 'Validate Input');
  await selectNode(legacyAction.id);
  await setField(prop('label'), 'Process amended order');
  await waitFor('legacy label edited', async () => (await state()).nodes.some(node => node.label === 'Process amended order'));
  assert.deepEqual([(await state()).dirty, (await state()).semanticStatus], ['true', 'none']);
  await undo();
  await waitFor('legacy clean revision restored', async () => (await state()).dirty === 'false');
  await redo();
  assert.equal((await state()).dirty, 'true');
  assert.deepEqual(runtimeErrors, []);
  console.log('PASS Phase 2B-1 legacy Inspector, clean/dirty restoration and zero runtime exceptions');
  const examples = await evaluate(() => window.ActivityUML.examples().filter(item => !/^Invalid/.test(item.category)));
  assert.equal(examples.length, 30);
  for (const layout of ['smart', 'structured']) {
    const routes = { semantic: 0, branches: 0, data: 0, partitions: 0, handlers: 0, legacy: 0 };
    for (const [i, sample] of examples.entries()) {
      const key = layout + '-' + (i + 1);
      assert.equal(await generate(sample.pa, layout, sample.context), null, key + ' ' + sample.name);
      const current = await state();
      routes[current.projectionPath]++;
      const data = await exportData(key);
      assert.ok(data.nodes.length && data.nodes.length === current.nodes.length, key);
      assert.equal(data.edges.length, current.edges.length, key);
      const exported = readFileSync(await download('export-svg', '.svg', key), 'utf8');
      const collisions = await evaluate(markup => {
        const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
        svg.style.cssText = 'position:fixed;left:-10000px;visibility:hidden';
        document.body.appendChild(svg);
        try {
          const texts = [...svg.querySelectorAll('text')];
          const issues = [];
          for (const [i,t] of texts.entries()) {
            const a = t.getBBox();
            if (['[','{'].includes(t.textContent[0])) {
              for (const path of svg.querySelectorAll('path[data-edge]')) {
                const length = path.getTotalLength();
                for (let k = 0; k < length; k++) {
                  const point = path.getPointAtLength(k);
                  if (point.x > a.x-2 && point.x < a.x+a.width+2 &&
                      point.y > a.y-2 && point.y < a.y+a.height+2) {
                    issues.push([t.textContent, path.dataset.edge]);
                    break;
                  }
                }
              }
            }
            for (const other of texts.slice(i+1)) {
              const b = other.getBBox();
              if (Math.min(a.x+a.width,b.x+b.width) - Math.max(a.x,b.x) > 1 &&
                  Math.min(a.y+a.height,b.y+b.height) - Math.max(a.y,b.y) > 1)
                issues.push([t.textContent, other.textContent]);
            }
          }
          return issues;
        } finally { svg.remove(); }
      }, exported);
      assert.deepEqual(collisions, [], key + ' label overlap');
      assert.match(exported, /<svg\b/);
      assert.doesNotMatch(exported, /\bNaN\b/);
      if (current.projectionPath === 'semantic') {
        assert.equal(data.activitySemantic.document.processId, current.processId);
        const path = join(artifacts, key + '-restore.json');
        writeFileSync(path, JSON.stringify(data));
        await tool('random');
        await upload(path, scope + '#file-input');
        await waitFor('restored ' + key, async () => (await state()).processId === current.processId);
        await evaluate(layout => { document.querySelector('#fresh-layout').value = layout; }, layout);
        await tool('fresh-projection');
        assert.match(await toastText(), /已從語意模型/);
        assert.deepEqual((await exportData(key + '-rebuilt')).activitySemantic, data.activitySemantic);
      } else if (current.projectionPath === 'branches') {
        assert.ok(data.activityBranches.graph.branches.length);
        await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
        await tool('fresh-projection');
        assert.ok((await toastText()).endsWith(' ' + layout));
        assert.deepEqual((await exportData(key + '-rebuilt')).activityBranches, data.activityBranches);
      } else if (current.projectionPath === 'partitions') {
        assert.ok(data.activityPartitions.graph.plan.parts.length);
        await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
        await tool('fresh-projection');
        assert.ok((await toastText()).endsWith(' ' + layout));
        assert.deepEqual((await exportData(key + '-rebuilt')).activityPartitions, data.activityPartitions);
      } else if (current.projectionPath === 'data') {
        const graph=data.activityData.graph;
        if ([22,23].includes(i+1)) assert.ok(graph.nodes.some(n=>n.type==='call' && n.ref===sample.context.externalProcesses[0]));
        else if (i+1===30) assert.equal(graph.notes.length,2);
        else assert.ok(graph.nodes.some(n => ['object', 'dataStore', 'centralBuffer'].includes(n.type)));
        await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
        await tool('fresh-projection');
        assert.ok((await toastText()).endsWith(' ' + layout));
        assert.deepEqual((await exportData(key + '-rebuilt')).activityData, data.activityData);
      } else if (current.projectionPath === 'handlers') {
        assert.ok(data.activityHandlers.graph.edges.some(e=>e.handler));
        await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
        await tool('fresh-projection');
        assert.ok((await toastText()).endsWith(' ' + layout));
        assert.deepEqual((await exportData(key + '-rebuilt')).activityHandlers, data.activityHandlers);
      } else assert.equal(data.activitySemantic, undefined);
      console.log('LAYOUT', key, current.projectionPath, sample.name);
    }
    assert.deepEqual(routes, { semantic: 3, branches: 9, data: 6, partitions: 7, handlers: 5, legacy: 0 });
  }
  assert.deepEqual(runtimeErrors, []);
  console.log('PASS 60 Chrome layouts with JSON and SVG downloads');
  console.log('Downloaded evidence:', basicFile, repeatFile, guardFile, guardSvgFile, svgFile, newGuardSvg, pinsSvg);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  clearTimeout(timeout);
  chrome.kill();
  chrome.stdio[3].end();
});
