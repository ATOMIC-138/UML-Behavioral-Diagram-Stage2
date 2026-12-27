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
    const file = await waitFor('Structured project', () => readdirSync(artifacts).find(f => f.endsWith('.json') && files.get(f) !== statSync(join(artifacts, f)).mtimeMs));
    const copy = join(artifacts, name + '.json');
    writeFileSync(copy, readFileSync(join(artifacts, file)));
    return copy;
  };
  const loaded = () => waitFor('data',async () => (await state()).projectionPath === 'data');
  const prop = field => scope + '#props [data-field="' + field + '"]';

  const loopMode = process.argv.includes('--loop');
  const conditionalMode = process.argv.includes('--conditional');
  const sample = require(conditionalMode ? '../activity/conditionalSample.cjs' : loopMode ? '../activity/structuredLoopSample.cjs' : '../activity/structuredSample.cjs');
  const supplied = conditionalMode && structuredClone(sample);
  if (conditionalMode) delete sample.context.options.dataBindings.structured[0].conditional;
  if (loopMode) delete sample.context.options.dataBindings.structured[0].loop;
  await newSession();
  const region = async id => {
    // The previous frame may still be present immediately after history changes.
    const point = await waitFor('hittable region '+id,()=>evaluate(id=>{
      const selector='.region-hit[data-id="'+id+'"]';
      const el=document.querySelector(selector);
      if (!el) return null;
      const b=el.getBoundingClientRect();
      return [{x:b.x+23,y:b.y},{x:b.x,y:b.y+b.height/2},{x:b.x+b.width/2,y:b.y},
        {x:b.right,y:b.y+b.height/2}].find(({x,y})=>document.elementFromPoint(x,y)===el);
    },id));
    for(const type of ['mousePressed','mouseReleased']) await command('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});
    await waitFor('region '+id,()=>evaluate(selector=>!!document.querySelector(selector),prop('structuredPins')));
  };
  const graph = async name=>(await exportData(name)).activityData.graph;
  if (conditionalMode) {
    assert.equal(await generate(supplied.source,'smart',supplied.context),null);
    await loaded();
    const generated = await graph('generated');
    assert.deepEqual(generated.regions[0].conditional,supplied.context.options.dataBindings.structured[0].conditional);
    assert.equal(generated.edges.find(e=>e.id==='before').from,'n2');
  }
  assert.equal(await generate(sample.source,'smart',sample.context),null);
  await loaded();
  const original=await graph('original');
  let expected;
  if (conditionalMode) {
    await region('quote');
    const button=cmd=>click(scope+'[data-cmd="'+cmd+'"]');
    const apply=()=>button('apply-conditional');
    await click(scope+'[data-conditional-editor] summary');
    for(const key of ['low','high']) {
      await button('clause-add');
      await evaluate(key=>{
        const row=document.querySelector('#props [data-clause]:last-child');
        const set=(selector,value)=>{
          const field=row.querySelector(selector);
          field.value=value;
          if(field.value!==value) throw Error('Missing '+value);
          field.dispatchEvent(new Event('change',{bubbles:true}));
        };
        set('[data-role-id="test-'+key+'"]','test');
        set('[data-role-id="body-'+key+'"]','body');
        set('[data-condition]',key+' rate');
        set('[data-decider]',key+'OK');
        set('[data-result-id=price]',key+'Price');
        set('[data-result-id=fee]',key+'Fee');
      },key);
    }
    await apply();
    const first=await graph('first');
    const clauses=first.regions[0].conditional.clauses;
    assert.equal(clauses.length,2);
    assert.notEqual(clauses[0].id,clauses[1].id);
    assert.deepEqual(clauses.map(c=>c.decider),['lowOK','highOK']);
    const row=scope+'#props [data-clause]:first-child ';
    const choose=(selector,value)=>evaluate((s,v)=>{document.querySelector(s).value=v;},row+selector,value);
    await choose('[data-decider]','highOK');
    await apply();
    assert.deepEqual(await graph('invalid'),first);
    await undo();
    assert.deepEqual(await graph('undo-create'),original);
    await redo();
    assert.deepEqual(await graph('redo-create'),first);
    await region('quote');
    await setField(scope+'[data-boundary-id=price]','renamed');
    const renamed=await graph('renamed');
    assert.equal(renamed.regions[0].pins.find(p=>p.id==='price').name,'renamed');
    assert.equal(renamed.edges.find(e=>e.id==='after').sourcePin,'price');
    await click(row+'[data-cmd=clause-remove]');
    await apply();
    const reduced=await graph('reduced');
    assert.deepEqual(reduced.regions[0].members,['test-high','body-high']);
    assert.equal(reduced.regions[0].conditional.clauses.length,1);
    await undo();
    await region('quote');
    await click(row+'[data-cmd=clause-down]');
    await setField(row+'[data-condition]','x < 5');
    await choose('[data-result-id=price]','highFee');
    await choose('[data-result-id=fee]','highPrice');
    await apply();
    expected=await graph('edited');
    assert.deepEqual(expected.regions[0].conditional.clauses,[{...clauses[1],condition:'x < 5',
      bindings:[{result:'price',bodyOutput:'highFee'},{result:'fee',bodyOutput:'highPrice'}]},clauses[0]]);
    await undo();
    assert.deepEqual(await graph('undo-edit'),renamed);
    await redo();
  } else if (loopMode) {
    await region('repeat');
    await click(scope+'[data-loop-editor] summary');
    const choose = (key,value)=>evaluate((key,value)=>{
      const select=document.querySelector('#props [data-loop-'+key+']');
      select.value=value;
      if(select.value!==value) throw Error('Missing option '+value);
      select.dispatchEvent(new Event('change',{bubbles:true}));
    },key,value);
    const apply=()=>click(scope+'[data-cmd=apply-loop]');
    await choose('member="check"','test');
    await choose('member="step"','body');
    await choose('decider','ok');
    await setField(scope+'[data-loop-condition]','count < 5');
    await setField(scope+'[data-loop-name]','count');
    await choose('update','next');
    await choose('result','total');
    await apply();
    const first=await graph('first');
    const loop=first.regions[0].loop;
    assert.deepEqual([loop.setup,loop.test,loop.body],[['init'],['check'],['step']]);
    assert.equal(loop.testedFirst,true);
    assert.equal(loop.decider,'ok');
    assert.ok(loop.variables[0].id);
    await choose('decider','next');
    await apply();
    assert.deepEqual(await graph('invalid'),first);
    await undo();
    assert.deepEqual(await graph('undo-create'),original);
    await redo();
    assert.deepEqual(await graph('redo-create'),first);
    await region('repeat');
    await choose('position','last');
    await setField(scope+'[data-loop-condition]','count < 9');
    await apply();
    expected=await graph('edited');
    assert.deepEqual(expected.regions[0].loop,{...loop,testedFirst:false,condition:'count < 9'});
    await undo();
    assert.deepEqual(await graph('undo-edit'),first);
    await redo();
  } else {
  await region('outer');
  await setField(prop('label'),'Named orders');
  expected=await graph('edited');
  assert.equal(expected.regions.find(r=>r.id==='outer').label,'Named orders');
  assert.equal(expected.structured.find(r=>r.id==='inner').parent,'outer');
  await setField(prop('structuredPins'),'in item : Item @left');
  assert.deepEqual(await graph('invalid'),expected);
  await undo();
  assert.deepEqual(await graph('undo'),original);
  await redo();
  }
  const same=async name=>assert.deepEqual(await graph(name),expected);
  await same('redo');
  const file = await download('export-json','.json','transfer');
  const project = await saveProject('structured-project');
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


    for(const id of conditionalMode ? ['«conditional»','highFee → price','x &lt; 5','data-pin="fee"','test-low','body-high'] : loopMode ? ['«loop»','Test Last','count &lt; 9','seed','total','Counter'] : ['outer-in','inner-in','inner-out','outer-out','Named orders','Validate']) assert.ok(xml.includes(id),id);
    for(const edge of expected.edges) assert.ok(xml.includes('data-edge="'+edge.id+'"'));
    await screenshot(mode);
  }
  if (conditionalMode) {
    await region('quote');
    await click(scope+'#props [data-cmd=delete]');
    const removed=await graph('deleted');
    assert.equal(removed.regions.length,0);
    assert.ok(!removed.edges.some(e=>e.from==='quote'||e.to==='quote'));
    await undo();
    await same('undo-delete');
    console.log('PASS 7.3 conditional creation, clauses, bindings, rejection, history, isolated reopen, layouts, SVG and deletion');
  } else if (loopMode) {
    console.log('PASS 7.2 loop creation, edit, invalid decider, history, JSON, isolated project, layouts and SVG');
  } else {
  assert.equal(await generate('i1 . i2 . C','smart',{options:{dataBindings:{nodes:[],edges:[]}}}),null);
  await loaded();
  await selectNode('n1');
  await click(scope+'[data-cmd=new-region][data-kind=structured]');
  await setField(prop('label'),'Child');
  await setField(prop('structuredPins'),'in x : Item @left\nout y : Item @right');
  await click(scope+'[data-cmd=wrap-structured]');
  const wrapped=await graph('wrapped');
  assert.equal(wrapped.regions.length,2);
  assert.equal(wrapped.regions.find(r=>r.label==='Child').pins.length,2);
  assert.ok(wrapped.structured.some(r=>r.parent));
  await undo();
  assert.equal((await graph('undo-wrap')).regions.length,1);
  await redo();
  assert.deepEqual(await graph('redo-wrap'),wrapped);
  console.log('PASS 7.1 creation, nesting, pins, rejection, undo, redo, isolated JSON and project, both layouts and SVG');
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
