import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH }
      : { channel: process.env.BROWSER_CHANNEL || process.env.O3_BROWSER_CHANNEL || 'msedge' }),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);

  const demo = JSON.parse(await readFile(new URL('../../docs/o3/modification-demo.json', import.meta.url)));
  demo.regions.push(
    { id: 'middle', label: 'Middle', parentId: 'linear', x: 310, y: 35, width: 390, height: 80, collapsed: false },
    { id: 'inner', label: 'Inner', parentId: 'middle', x: 460, y: 48, width: 235, height: 60, collapsed: false },
  );
  demo.nodes.find(({ id }) => id === 'S3').regionId = 'middle';
  for (const id of ['S4', 'S5']) demo.nodes.find((node) => node.id === id).regionId = 'inner';
  Object.assign(demo.metadata.task2Hierarchy.entryByRegionId, { middle: 'S3', inner: 'S4' });
  demo.metadata.task2Hierarchy.paStatus = 'synchronized';
  demo.meta = { source: 'Original PA', context: { test: 'F3 view state' }, sourceStale: false };

  const node = (id) => page.locator('[data-node-id="' + id + '"]');
  const region = (id) => page.locator('[data-region-id="' + id + '"]');
  const item = (name) => page.getByRole('menuitem', { name, exact: true });
  const load = (buffer) => page.locator('.workspace-slot:not([hidden]) input[aria-label="Open JSON"]')
    .setInputFiles({ name: 'nested-f3.json', mimeType: 'application/json', buffer });
  const save = async (click) => {
    const [file] = await Promise.all([page.waitForEvent('download'), click()]);
    return readFile(await file.path());
  };
  const boundaryPoint = (id) => region(id).locator('.region-hit').evaluate((shape) => {
    const box = shape.getBBox();
    for (const fraction of [0.5, 0.3, 0.7, 0.2, 0.8]) {
      for (const [x, y] of [[box.x, box.y + box.height * fraction], [box.x + box.width * fraction, box.y]]) {
        const point = new DOMPoint(x, y).matrixTransform(shape.getScreenCTM());
        if (document.elementFromPoint(point.x, point.y) === shape) return { x: point.x, y: point.y };
      }
    }
    throw new Error('No clickable frame boundary: ' + shape.parentElement.dataset.regionId);
  });
  const clickBoundary = async (id, button = 'right') => {
    const { x, y } = await boundaryPoint(id);
    await page.mouse.click(x, y, { button });
  };
  const collapse = async (id) => {
    await clickBoundary(id);
    await item('Collapse Region').click();
    await node(id).waitFor();
  };
  const expand = async (id) => {
    await node(id).locator('.surface').click({ button: 'right' });
    await item('Expand Region').click();
    await region(id).waitFor();
  };
  const box = (id) => region(id).locator('.region-outline, .region-hit')
    .evaluateAll((shapes) => shapes.map((shape) =>
      ['x', 'y', 'width', 'height', 'rx'].map((attribute) => Number(shape.getAttribute(attribute)))));

  await load(Buffer.from(JSON.stringify(demo)));
  await region('inner').waitFor();
  const saveJson = () => save(() => page.getByRole('button', { name: 'Save JSON', exact: true }).click());
  const initialLayout = JSON.parse(await saveJson());
  assert.deepEqual(initialLayout.metadata.task2Hierarchy, demo.metadata.task2Hierarchy);
  const original = await box('linear');
  const leaf = await node('S5').locator('rect.surface').getAttribute('x');
  await collapse('inner');
  await collapse('linear');
  assert.equal(await region('middle').count(), 0);
  assert.equal(await node('inner').count(), 0);
  assert.equal(await node('S5').count(), 0);
  await expand('linear');
  await region('middle').waitFor();
  await node('inner').waitFor();
  assert.equal(await node('S5').count(), 0);

  await node('inner').locator('.surface').click();
  await page.getByRole('heading', { name: '區域屬性' }).waitFor();
  await page.getByRole('button', { name: '展開', exact: true }).click();
  await region('inner').waitFor();
  assert.equal(await node('S5').locator('rect.surface').getAttribute('x'), leaf);
  await page.getByRole('button', { name: '收合', exact: true }).click();
  await node('inner').waitFor();

  const saved = await saveJson();
  const layout = JSON.parse(saved);
  assert.equal(layout.regions.find(({ id }) => id === 'inner').collapsed, true);
  assert.deepEqual(layout.meta.source, demo.meta.source);
  assert.deepEqual(layout.meta.context, demo.meta.context);
  assert.equal(layout.meta.sourceStale, false);
  assert.deepEqual(layout.metadata, initialLayout.metadata);
  assert.deepEqual(layout.nodes, demo.nodes);
  assert.deepEqual(layout.edges, demo.edges);
  await load(saved);
  await page.getByRole('status').filter({ hasText: '載入儲存檔完成。' }).waitFor();
  await node('inner').waitFor();

  await clickBoundary('linear');
  await item('Modify Submachine').click();
  await node('S5').waitFor();
  assert.notEqual(await node('S5').getAttribute('data-eligibility'), null);
  assert.deepEqual(await box('linear'), original);
  await node('S1').locator('rect.surface').click();
  await page.locator('[data-node-id="S1"][data-eligibility="addable"]').waitFor();
  assert.deepEqual(await box('linear'), original);
  await clickBoundary('linear');
  const accepted = JSON.parse(await save(() => item('Accept Update').click()));
  await node('inner').waitFor();
  assert.equal(accepted.metadata.task2Hierarchy.entryByRegionId.linear, 'S2');
  assert.equal(accepted.regions.find(({ id }) => id === 'inner').collapsed, true);
  const fitted = await box('linear');
  assert.notDeepEqual(fitted, original);
  assert.deepEqual(fitted[0], fitted[1]);
  await expand('inner');
  assert.equal(await node('S5').locator('rect.surface').getAttribute('x'), leaf);
  assert.deepEqual(errors, []);
  console.log('PASS F3 SMD nested collapse, Inspector, save/reopen, PA preservation and Modify boundaries.');
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
}
