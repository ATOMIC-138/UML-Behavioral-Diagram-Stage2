const assert = require('node:assert/strict');
const { readFileSync, writeFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { normalized, notation } = require('../activity/semanticSnapshot.cjs');

module.exports = async function persistence({
  command, evaluate, attach, generate, targetId, preview, artifacts, tab, tool, selectNode, selectEdge,
  state, waitFor, exportData, download, prop, setField, click, undo, redo, choose, scope, existing, created, interruptFile,
}) {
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
  const focused = {command,artifacts,screenshot,tool,evaluate,scope,click,state,waitFor,exportData,selectNode,
    selectEdge,prop,setField,choose,download,svg,undo,redo,newSession,upload,tab,generate};
  if (process.argv.includes('--collections')) return require('./activity-collections.cjs')(focused);
  if (process.argv.includes('--data-demo')) return require('./activity-scenario-d.cjs')(focused);
  if (process.argv.includes('--lanes')) return require('./activity-partition-tree.cjs')(focused);
  if (process.argv.includes('--partition-demo')) return require('./activity-scenario-e.cjs')(focused);
  const current = await exportData('before-2c');
  const edge = current.edges.find(e => e.kind === 'control' && e.to === existing.id);
  await selectEdge(edge.id);
  await setField(prop('label'), '[approved]');
  await selectNode(existing.id);
  await setField(prop('label'), 'Issued');
  const pin = current.edges.find(e => e.kind === 'object').sourcePin;
  await setField(prop('pin-name') + '[data-pin-id="' + pin + '"]', 'invoice');
  await setField(prop('pin-type') + '[data-pin-id="' + pin + '"]', 'Receipt');
  await tool('mode-connect');
  await selectNode(existing.id);
  await selectNode(created.id);
  await choose('to', current.nodes.find(n => n.type === 'connector').id);
  await choose('from', created.id);
  await setField(prop('name'), 'accepted');
  await setField(prop('constraint'), '{limit}');
  await tool('fit');
  const original = await exportData('persistent');
  const expected = normalized(original.activitySemantic);
  assert.ok(expected.document.edges.some(e => e.name === 'accepted' && e.source.nodeId === created.id));
  assert.ok(expected.document.conditions.some(c => c.expression === 'approved'));
  assert.ok(expected.document.nodes.some(n => n.pins?.some(p => p.id === pin && p.name === 'invoice' && p.type === 'Receipt')));
  const before = await svg('before-save');
  assert.match(before, /Issued/);
  assert.match(before, /approved/);
  assert.match(before, /invoice.*Receipt/);
  assert.match(before, /data-kind="object"/);
  await screenshot('before-save');
  const id = expected.document.processId;
  const loaded = () => waitFor('semantic restoration', async () => (await state()).processId === id);
  const same = async name => {
    const copy = await exportData(name);
    assert.deepEqual(normalized(copy.activitySemantic), expected);
    return copy;
  };
  await tool('save');
  await tool('random');
  await tool('open');
  await waitFor('browser list', () => evaluate(() => !!document.querySelector('#saved-list [data-open]')));
  await click(scope + '#saved-list [data-open="before-save"]');
  await loaded();
  await same('browser-restored');
  const files = new Set(readdirSync(artifacts));
  await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
  const project = await waitFor('Save Project', () => readdirSync(artifacts).find(f => !files.has(f) && f.endsWith('.json')));
  await command('Target.closeTarget', { targetId: preview.targetId }, null);
  await command('Target.closeTarget', { targetId }, null);
  const isolated = await newSession();
  await upload(join(artifacts, project));
  await loaded();
  await undo();
  const restored = await same('project-restored');
  assert.deepEqual(restored.nodes.map(n => [n.x, n.y]), original.nodes.map(n => [n.x, n.y]));
  // The archived revision predates the label and guard edits. It must get its own projection.
  const switchView = async selector => {
    await evaluate(() => {
      if (!document.querySelector('.nv-panel')) document.querySelector('.nv-trigger').click();
    });
    await waitFor('archived view', () => evaluate(selector => !!document.querySelector(selector), selector));
    await click(selector);
    await waitFor('confirm view', () => evaluate(() => !!document.querySelector('.nv-dialog[open]')));
    await click('.nv-dialog button[type=submit]');
    await waitFor('switched', () => evaluate(() => !document.querySelector('.nv-dialog[open]')));
    await evaluate(() => document.querySelector('.nv-trigger[aria-expanded=true]')?.click());
  };
  await switchView('.nv-open[aria-label$="Linked flow"]');
  await undo();
  const archive = await exportData('archived');
  assert.equal(archive.activitySemantic.document.processId, id);
  assert.notEqual(archive.nodes.find(n => n.id === existing.id).label, 'Issued');
  await switchView('.nv-return');
  await same('after-view-return');
  for (const layout of ['smart', 'structured']) {
    await evaluate(layout => { document.querySelector('#fresh-layout').value = layout; }, layout);
    await tool('fresh-projection');
    await waitFor('fresh ' + layout, () => evaluate(layout =>
      document.querySelector('.activity-workspace #toast').textContent.endsWith('· ' + layout), layout));
    const rebuilt = await same('fresh-' + layout);
    const geometry = await evaluate(flows => {
      const canvas = document.querySelector('.activity-workspace #canvas');
      const boxes = [...canvas.querySelectorAll('.node-hit')].map(node => node.getBBox());
      const edges = [...canvas.querySelectorAll('path[data-edge]')];
      for (const flow of flows) {
        const path = edges.find(edge => edge.dataset.edge === flow.id);
        for (const [pinId, distance] of [[flow.sourcePin, 0], [flow.targetPin, path.getTotalLength()]]) {
          const rect = canvas.querySelector('[data-pin="' + pinId + '"]').getBBox();
          const point = path.getPointAtLength(distance);
          if (Math.abs(point.x - rect.x - rect.width / 2) > rect.width / 2 + 0.1 ||
              Math.abs(point.y - rect.y - rect.height / 2) > rect.height / 2 + 0.1) return false;
        }
      }
      return boxes.every((a, i) => boxes.slice(i + 1).every(b =>
        a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y)) &&
        edges.length > 0 && edges.every(path => {
          if (!path.hasAttribute('marker-end') || !path.getTotalLength()) return false;
          for (let i = 0; i < path.getTotalLength(); i += 2) {
            const p = path.getPointAtLength(i);
            if (boxes.some(b => p.x > b.x + 6 && p.x < b.x + b.width - 6 && p.y > b.y + 6 && p.y < b.y + b.height - 6)) return false;
          }
          return true;
        });
    }, rebuilt.edges.filter(e => e.kind === 'object'));
    assert.ok(geometry, layout + ' routed outside symbols');
    await screenshot('fresh-' + layout);
    assert.deepEqual(notation(await svg('fresh-' + layout)), notation(before));
  }
  const invalid = structuredClone(original);
  invalid.activitySemantic.document.edges[0].target.nodeId = 'missing';
  const broken = join(artifacts, 'invalid.json');
  writeFileSync(broken, JSON.stringify(invalid));
  await upload(broken, scope + '#file-input');
  await waitFor('invalid file rejection', () => evaluate(() => /Unknown target/.test(document.querySelector('.activity-workspace #toast').textContent)));
  await same('after-invalid');
  await selectNode(existing.id);
  await setField(prop('label'), 'Reopened');
  await undo();
  await same('after-undo');
  await redo();
  const again = await download('export-json', '.json', 'edited-again');
  const saved = JSON.parse(readFileSync(again, 'utf8'));
  assert.equal(saved.nodes.find(n => n.id === existing.id).label, 'Reopened');
  await command('Target.disposeBrowserContext', { browserContextId: isolated }, null);
  const scenarioContext = await newSession();
  const scenario = JSON.parse(readFileSync(interruptFile, 'utf8'));
  const semantic = scenario.activitySemantic;
  const [binding] = semantic.document.interruptBindings;
  await upload(interruptFile);
  await waitFor('Scenario A Smart Open', async () => (await state()).processId === semantic.document.processId);
  await undo();
  let reference;
  for (const layout of ['reopen', 'smart', 'structured']) {
    if (layout !== 'reopen') {
      await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
      await tool('fresh-projection');
      await waitFor('Scenario A ' + layout, () => evaluate(mode =>
        document.querySelector('.activity-workspace #toast').textContent.endsWith(' ' + mode), layout));
    }
    const current = await exportData('scenario-a-' + layout);
    assert.deepEqual(normalized(current.activitySemantic), normalized(semantic));
    assert.deepEqual(current.edges.filter(e => e.kind === 'interrupt').map(e => e.id), [binding.exitEdgeId]);
    assert.deepEqual(current.regions, scenario.regions);
    if (layout === 'reopen') {
      assert.deepEqual(current.nodes.map(n => [n.id, n.x, n.y]), scenario.nodes.map(n => [n.id, n.x, n.y]));
      assert.deepEqual(current.edges, scenario.edges);
    }
    const markup = await svg('scenario-a-' + layout);
    reference ??= notation(markup);
    assert.deepEqual(notation(markup), reference);
    const marked = await evaluate((markup, binding) => {
      const root = new DOMParser().parseFromString(markup, 'image/svg+xml');
      const region = [...root.querySelectorAll('[data-region]')].find(r => r.dataset.region === binding.regionId);
      const rect = region.querySelector('rect');
      const [x,y,w,h] = ['x','y','width','height'].map(key => Number(rect.getAttribute(key)));
      const paths = [...root.querySelectorAll('path[data-edge][data-kind="interrupt"]')];
      return paths.filter(path => {
        const pts = path.getAttribute('d').slice(1).split('L').map(p => p.split(' ').map(Number));
        return pts.some(([a,b], i) => {
          if (!i) return false;
          const [c,d] = pts[i-1];
          const cx = (a+c)/2, cy = (b+d)/2;
          return Math.abs(Math.hypot(a-c,b-d) - Math.hypot(16,2)) < 0.1 &&
            cx >= x-0.1 && cx <= x+w+0.1 && cy >= y-0.1 && cy <= y+h+0.1 &&
            Math.min(Math.abs(cx-x), Math.abs(cx-x-w), Math.abs(cy-y), Math.abs(cy-y-h)) < 0.1;
        });
      }).map(p => p.dataset.edge);
    }, markup, binding);
    assert.deepEqual(marked, [binding.exitEdgeId], layout);
  }
  await command('Target.disposeBrowserContext', { browserContextId: scenarioContext }, null);
  console.log('PASS Scenario A isolated Smart Open, both fresh layouts and SVG boundary');
  await newSession();
  // Chrome may remove a private-context download on disposal.
  const secondCopy = join(artifacts, 'second-copy.json');
  writeFileSync(secondCopy, JSON.stringify(saved));
  await upload(secondCopy);
  await loaded();
  await undo();
  assert.deepEqual(normalized((await exportData('second-cycle')).activitySemantic), normalized(saved.activitySemantic));
  await selectNode(existing.id);
  await click(scope + '[data-cmd=hierarchy-root]');
  const grouped = await exportData('grouped');
  assert.ok(grouped.hierarchies?.length);
  assert.equal((await state()).semanticStatus, 'synced');
  const hierarchyFile = join(artifacts, 'membership-copy.json');
  writeFileSync(hierarchyFile, JSON.stringify(grouped));
  await tool('random');
  await upload(hierarchyFile, scope + '#file-input');
  await loaded();
  await tool('fresh-projection');
  assert.match(await evaluate(() => document.querySelector('.activity-workspace #toast').textContent), /已從語意模型/);
  const after = await exportData('grouped-fresh');
  const members = d => d.hierarchies.map(h => [h.id, h.parentId, h.entryNode, h.memberNodes]);
  assert.deepEqual(members(after), members(grouped));
  console.log('PASS isolated project, browser storage, Smart Open, rollback, edits, both projections and SVG', artifacts);
  await require('./activity-scenario-b.cjs')({ tool, evaluate, scope, click, state, waitFor, exportData, selectEdge, setField, prop,
    download, svg, undo, redo, newSession, upload });
  await require('./activity-scenario-c.cjs')({ tool, evaluate, scope, click, state, waitFor, exportData,
    selectNode, selectEdge, prop, setField, choose, download, svg, undo, redo, newSession, upload });
  await require('./activity-scenario-d.cjs')({ command, artifacts, screenshot, tool, evaluate, scope, click, state, waitFor,
    exportData, selectNode, selectEdge, prop, setField, choose, download, svg, undo, redo, newSession, upload });
  await require('./activity-scenario-e.cjs')({command,artifacts,screenshot,tool,evaluate,scope,click,state,waitFor,
    exportData,selectNode,prop,setField,download,svg,undo,redo,newSession,upload,tab});
  return { upload, newSession };
};
