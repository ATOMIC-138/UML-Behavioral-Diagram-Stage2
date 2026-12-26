import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const fixture = JSON.parse(await readFile(new URL('../activity/fixtures/pqt-route-obstacle.json', import.meta.url), 'utf8'));
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const url = 'http://127.0.0.1:' + server.httpServer.address().port;
const evidence = process.env.ACTIVITY_ROUTE_EVIDENCE;
const scope = '.activity-workspace ';
let browser;
const runtimeErrors = [];

async function start() {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1060 }, acceptDownloads: true });
  page.setDefaultTimeout(7_000);
  page.on('pageerror', error => runtimeErrors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#sample-select')?.options.length > 1);
  await page.getByRole('tab', { name: /^Activity Diagram/ }).click();
  await page.evaluate(() => {
    const original = window.ActivityLayout.layout;
    window.layoutsDuringTest = 0;
    window.ActivityLayout.layout = (...args) => {
      window.layoutsDuringTest++;
      return original(...args);
    };
  });
  return page;
}

function upload(value, name) {
  return { name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) };
}

function tool(page, name) {
  return page.locator(scope + '[data-action="' + name + '"]');
}

async function openLayout(page, value, name) {
  await page.locator(scope + '#file-input').setInputFiles(upload(value, name + '.json'));
  await page.waitForFunction(name => document.querySelector('.activity-workspace #doc-name')?.value === name, name);
  await tool(page, 'fit').click();
}

async function save(page, name, asProject = false) {
  const button = asProject ? page.getByRole('button', { name: 'Save Project', exact: true }) : tool(page, 'export-json');
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  if (evidence && name) await file.saveAs(join(evidence, name + '.json'));
  return JSON.parse(await readFile(await file.path(), 'utf8'));
}

async function screenshot(page, name) {
  if (evidence) await page.screenshot({ path: join(evidence, name + '.png') });
}

const edge = (page, id) => page.locator(scope + 'path[data-edge="' + id + '"]');
const shape = (page, id) => page.locator(scope + '.node-hit[data-id="' + id + '"]');
const data = (snapshot, id) => snapshot.edges.find(route => route.id === id);
const geometry = ({ nodes, edges, lanes }) => ({ nodes, edges, lanes });
const painted = (page) => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function passThrough(page, id, obstacle) {
  const box = await shape(page, obstacle).evaluate(node => ({
    x: Number(node.getAttribute('x')) + 3,
    y: Number(node.getAttribute('y')) + 3,
    width: Number(node.getAttribute('width')) - 6,
    height: Number(node.getAttribute('height')) - 6,
  }));
  return edge(page, id).evaluate((path, n) => {
    const length = path.getTotalLength();
    for (let at = 0; at < length; at += 0.5) {
      const { x, y } = path.getPointAtLength(at);
      if (n.x + 1 < x && x < n.x + n.width - 1 && n.y + 1 < y && y < n.y + n.height - 1) return true;
    }
    return false;
  }, box);
}

async function dragIntoRoute(page) {
  const target = shape(page, 'C');
  await target.waitFor();
  const box = await target.boundingBox();
  const [x, y] = await page.locator(scope + '#canvas .hits').evaluate(layer => {
    const p = new DOMPoint(265, 212).matrixTransform(layer.getScreenCTM());
    return [p.x, p.y];
  });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 14 });
  await painted(page);
}

try {
  if (evidence) await mkdir(evidence, { recursive: true });
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  console.log('Chrome ' + browser.version());

  const page = await start();
  await openLayout(page, fixture, 'original-T13');
  const before = await save(page, 'D2-01-before');
  const beforePath = await edge(page, 'ab').getAttribute('d');
  await dragIntoRoute(page);
  assert.equal(await edge(page, 'ab').getAttribute('d'), beforePath);
  assert.equal(await passThrough(page, 'ab', 'C'), true);
  await screenshot(page, 'D2-01-before-pointer-up');

  await page.mouse.up();
  await painted(page);
  const after = await save(page, 'D2-01-after');
  const afterPath = await edge(page, 'ab').getAttribute('d');
  assert.notEqual(afterPath, beforePath);
  assert.equal(await passThrough(page, 'ab', 'C'), false);
  assert.equal(data(after, 'ab').manual, false);
  assert.deepEqual(data(after, 'ef'), data(before, 'ef'));
  assert.deepEqual(after.nodes.filter(node => node.id !== 'C'), before.nodes.filter(node => node.id !== 'C'));
  await screenshot(page, 'D2-01-after-pointer-up');
  console.log('PASS D2-01 original obstruction clears on pointer-up');

  await tool(page, 'undo').click();
  assert.deepEqual(geometry(await save(page, 'D2-02-undone')), geometry(before));
  assert.equal(await tool(page, 'undo').isDisabled(), true);
  await tool(page, 'redo').click();
  assert.deepEqual(geometry(await save(page, 'D2-02-redone')), geometry(after));
  assert.equal(await tool(page, 'redo').isDisabled(), true);
  assert.equal(await page.evaluate(() => window.layoutsDuringTest), 0);
  console.log('PASS D2-02 one undo and redo restore both coordinates and route');

  const project = await save(page, 'D2-03-project', true);
  await page.context().close();
  const reopened = await start();
  await reopened.getByLabel('Open File (Smart)', { exact: true }).setInputFiles(upload(project, 'rerouted.project.json'));
  await reopened.locator('.app-notice').filter({ hasText: 'Opened project "rerouted.project.json".' }).waitFor();
  assert.deepEqual(geometry(await save(reopened, 'D2-03-reopened')), geometry(after));
  assert.equal(await edge(reopened, 'ab').getAttribute('d'), afterPath);
  assert.equal(await reopened.evaluate(() => window.layoutsDuringTest), 0);
  await screenshot(reopened, 'D2-03-reopened');
  await reopened.context().close();

  const standalone = await start();
  await openLayout(standalone, after, 'rerouted-standalone');
  assert.deepEqual(geometry(await save(standalone)), geometry(after));
  assert.equal(await edge(standalone, 'ab').getAttribute('d'), afterPath);
  assert.equal(await standalone.evaluate(() => window.layoutsDuringTest), 0);
  console.log('PASS D2-03 new sessions reopen both project and standalone JSON with zero layout calls');

  const multiple = structuredClone(fixture);
  const original = multiple.edges[0];
  multiple.edges.push({
    ...original, id: 'another-automatic', sourcePort: { side: 'right', ratio: 0.25 }, targetPort: { side: 'left', ratio: 0.25 },
  }, {
    ...original, id: 'manual', manual: true, waypoints: [{ x: 230, y: 212 }, { x: 325, y: 212 }],
  });
  await openLayout(standalone, multiple, 'multiple-routes');
  const multipleBefore = await save(standalone);
  await dragIntoRoute(standalone);
  await standalone.mouse.up();
  await painted(standalone);
  assert.equal(await passThrough(standalone, 'ab', 'C'), false);
  assert.equal(await passThrough(standalone, 'another-automatic', 'C'), false);
  assert.equal(await passThrough(standalone, 'manual', 'C'), true);
  const multipleAfter = await save(standalone, 'D2-04-multiple-routes');
  for (const id of ['ef', 'manual']) assert.deepEqual(data(multipleAfter, id), data(multipleBefore, id));
  await screenshot(standalone, 'D2-04-multiple-routes');
  console.log('PASS D2-04 two automatic routes clear; crossing manual and unaffected routes remain identical');

  const near = structuredClone(fixture);
  near.nodes.find(node => node.id === 'C').y = 219;
  await openLayout(standalone, near, 'keyboard-move');
  await shape(standalone, 'C').click();
  const pathBeforeKeyboard = await edge(standalone, 'ab').getAttribute('d');
  await standalone.keyboard.press('Shift+ArrowUp');
  await painted(standalone);
  const keyboardResult = await save(standalone);
  assert.equal(keyboardResult.nodes.find(node => node.id === 'C').y, 209);
  assert.equal(await passThrough(standalone, 'ab', 'C'), false);
  assert.notEqual(await edge(standalone, 'ab').getAttribute('d'), pathBeforeKeyboard);
  console.log('PASS D2-05 keyboard position edit reroutes the obstruction');

  await openLayout(standalone, fixture, 'inspector-move');
  await shape(standalone, 'C').click();
  const inspectorY = standalone.locator(scope + '#props [data-field="y"]');
  const pathBeforeInspector = await edge(standalone, 'ab').getAttribute('d');
  await inspectorY.fill('190');
  await inspectorY.press('Tab');
  await painted(standalone);
  const inspectorResult = await save(standalone);
  assert.equal(inspectorResult.nodes.find(node => node.id === 'C').y, 190);
  assert.equal(await passThrough(standalone, 'ab', 'C'), false);
  assert.notEqual(await edge(standalone, 'ab').getAttribute('d'), pathBeforeInspector);
  console.log('PASS D2-06 inspector coordinate edit reroutes the obstruction');

  await standalone.context().close();
  assert.deepEqual(runtimeErrors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
