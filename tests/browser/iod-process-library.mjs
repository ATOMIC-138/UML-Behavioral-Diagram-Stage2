// Run like tests/browser/iod.mjs with a Vite URL, Chrome and playwright-core.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.getByRole('tab', { name: /Interaction Overview/ }).click();
  const inspector = page.locator('.process-inspector:has(#process-target-select)');
  const toggle = inspector.locator('summary').first();
  await toggle.click();
  await inspector.locator('summary').last().click();
  const context = {
    participants: ['A', 'B'].map(id => ({ id, label: id })),
    interactions: { i1: { from: 'A', to: 'B', type: 'sync', label: 'verify()' } },
  };
  for (const [name, source] of [['Verify', 'i1 . C'], ['Main', 'ref Verify >> ref Verify']]) {
    await inspector.locator('select').first().selectOption('');
    await inspector.getByLabel('Process name').fill(name);
    await inspector.locator('textarea').first().fill(source);
    await inspector.locator('textarea').nth(1).fill(JSON.stringify(context));
    await inspector.getByText('Save to Process Library', { exact: true }).click();
    await inspector.getByText('Saved ' + name + ' to the Process Library.').waitFor();
  }
  await inspector.locator('#process-target-select').selectOption('IOD');
  await inspector.getByText('Generate preview', { exact: true }).click();
  const first = page.locator('.iod [data-node="n1"]');
  await first.waitFor();
  await toggle.click();
  const position = await first.getAttribute('transform');
  await first.click();
  const open = page.getByRole('button', { name: 'Open shared process' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Shared process definition' });
  await dialog.getByLabel('Name').fill('Verified');
  await dialog.getByText('Save shared process and return').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await first.getAttribute('transform'), position);
  async function save() {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save Project' }).click();
    const file = await (await download).path();
    const project = JSON.parse(readFileSync(file, 'utf8'));
    const records = project.sharedLibraries.exchange.processes;
    assert.equal(records.length, 2);
    const main = records.find(r => r.name === 'Main');
    assert.equal(main.expression, 'ref Verified >> ref Verified');
    const uses = project.diagrams['interaction-overview'].nodes.filter(n => n.targetProcessId);
    assert.deepEqual(uses.map(n => n.referenceId), main.references.map(r => r.id));
    assert.equal(new Set(uses.map(n => n.referenceId)).size, 2);
    assert.ok(uses.every(n => n.targetProcessId === records.find(r => r.name === 'Verified').id));
    return { file, uses };
  }
  const before = await save();
  await page.reload();
  page.once('dialog', d => d.accept());
  await page.locator('input[aria-label="Open File (Smart)"]').setInputFiles(before.file);
  await page.locator('.iod [data-node="n2"]').click();
  await open.click();
  assert.equal(await dialog.getByLabel('Name').inputValue(), 'Verified');
  await dialog.getByText('Return to overview').click();
  assert.deepEqual((await save()).uses, before.uses);
  assert.deepEqual(errors, []);
  console.log('Shared process navigation, rename and project reopen passed');
} finally {
  await browser.close();
}
