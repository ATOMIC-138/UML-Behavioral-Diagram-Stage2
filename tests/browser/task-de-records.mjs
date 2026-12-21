// Real UI acceptance smoke test. Requires playwright-core and installed Chromium.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: process.env.O3_BROWSER_CHANNEL || 'chrome' }),
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await page.getByRole('tab', { name: /^State Machine Diagram/ }).click();
  const example = JSON.parse(await readFile(new URL('../../fixtures/task-de/shared-destination.pa.json', import.meta.url)));
  const openInspector = async (p) => {
    const inspector = p.locator('.process-inspector');
    if (!(await inspector.getAttribute('open') !== null)) await inspector.locator('summary').first().click();
    return inspector;
  };
  const inspector = await openInspector(page);
  await inspector.getByLabel('Process expression').fill(example.source);
  await inspector.getByText('Model records, definitions and IOD boundaries').click();
  await inspector.getByLabel('Optional model/check context (JSON)').fill(JSON.stringify(example.context));
  const [generated] = await Promise.all([page.context().waitForEvent('page'), inspector.getByRole('button', { name: 'Generate preview' }).click()]);
  generated.on('pageerror', (error) => errors.push(error.message));
  const review = generated.locator('[data-node-id="state:review"]');
  await review.waitFor();
  await review.click();
  const name = generated.getByRole('complementary', { name: '屬性' }).getByLabel('名稱', { exact: true });
  await name.fill('Approved');
  await generated.locator('[data-node-label-id="state:review"]').getByText('Approved', { exact: true }).waitFor();
  const save = async () => {
    const [download] = await Promise.all([generated.waitForEvent('download'), generated.locator('.workspace-slot:not([hidden]) [data-save-json]').click()]);
    return readFile(await download.path());
  };
  const bytes = await save();
  const saved = JSON.parse(bytes);
  assert.equal(saved.meta.sourceStale, false);
  assert.equal(saved.meta.context.smdRecords.states.review.label, 'Approved');
  assert.equal(saved.edges.filter(({ target }) => target === 'state:review').length, 2);
  await generated.getByLabel('Open File (Smart)').setInputFiles({ name: 'review.smd.json', mimeType: 'application/json', buffer: bytes });
  await generated.locator('[data-node-label-id="state:review"]').getByText('Approved', { exact: true }).waitFor();
  const freshInspector = await openInspector(generated);
  await freshInspector.getByRole('button', { name: 'Load current diagram' }).click();
  const [fresh] = await Promise.all([generated.context().waitForEvent('page'), freshInspector.getByRole('button', { name: 'Generate preview' }).click()]);
  await fresh.locator('[data-node-label-id="state:review"]').getByText('Approved', { exact: true }).waitFor();
  assert.equal(await fresh.locator('[data-node-id="state:review"]').count(), 1);
  assert.deepEqual(errors, []);
  console.log('PASS record-backed UI: PA + records, edit state, save, Smart Open, source reload, fresh projection');
} finally {
  try { await browser?.close(); }
  finally { await new Promise((resolve) => server.httpServer.close(resolve)); }
}
