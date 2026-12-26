// Run against a local production preview with Chrome and playwright-core.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.locator('#sample-select option').first().waitFor({ state: 'attached' });
  const pa = page.locator('.process-inspector:has(#process-target-select)');
  const toggle = pa.locator('summary').first();
  const source = pa.locator('textarea').first();
  const picker = pa.getByLabel('Reference target');
  const owner = pa.locator('select').first();
  const saveRecord = () => pa.getByText('Save to Process Library', { exact: true }).click();
  const records = project => project.sharedLibraries.exchange.processes;
  const byName = (project, name) => records(project).find(r => r.name === name);
  async function save() {
    const [file] = await Promise.all([page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save Project', exact: true }).click()]);
    return JSON.parse(readFileSync(await file.path(), 'utf8'));
  }
  async function open(name, data) {
    page.once('dialog', d => d.accept());
    await page.locator('input[aria-label="Open File (Smart)"]').setInputFiles({
      name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    });
    await page.locator('.global-banner').filter({ hasText: 'Opened project "' + name + '"' }).waitFor();
    await toggle.click();
  }
  const legacy = await save();
  delete legacy.sharedLibraries;
  const metadata = legacy.diagrams['state-machine'].metadata;
  metadata.referenceDefinitions = [
    { name: 'Foo', processAlgebra: 'ref Bar' }, { name: 'Bar', processAlgebra: 'i1 . C' },
  ];
  await page.evaluate(id => localStorage.setItem('smd:reference-registry:' + encodeURIComponent(id),
    JSON.stringify({ schemaVersion: '1.0', definitions: [{ name: 'Bar', processAlgebra: 'other . C' }] })), metadata.modelId);
  await open('conflict.json', legacy);
  await owner.selectOption({ label: 'Foo' });
  const initial = await save();
  const ref = byName(initial, 'Foo').references[0];
  assert.equal(ref.targetProcessId, null);
  assert.ok(ref.blocked);
  await saveRecord();
  const pending = await save();
  assert.deepEqual(byName(pending, 'Foo'), byName(initial, 'Foo'));
  await open('pending.json', pending);
  await picker.selectOption({ label: 'Bar' });
  const resolve = pa.getByRole('button', { name: /Resolve ref Bar/ });
  page.once('dialog', d => d.dismiss());
  await resolve.click();
  assert.deepEqual(byName(await save(), 'Foo').references[0], ref);
  page.once('dialog', d => d.accept());
  await resolve.click();
  await resolve.waitFor({ state: 'detached' });
  const resolved = await save();
  const bound = byName(resolved, 'Foo').references[0];
  assert.equal(bound.id, ref.id);
  assert.equal(bound.targetProcessId, byName(resolved, 'Bar').id);
  assert.deepEqual(resolved.sharedLibraries.processWorkspace.issues, initial.sharedLibraries.processWorkspace.issues);
  console.log('PASS blocked save, reopen, cancel and confirmed resolution preserving occurrence ID');

  records(resolved).push(
    { id: 'global', name: 'Pay', expression: 'i1 . C', references: [] },
    { id: 'scoped', name: 'Pay', scope: 'B', expression: 'i2 . C', references: [] },
  );
  resolved.activeDiagram = 'interaction-overview';
  await open('scopes.json', resolved);
  assert.deepEqual(byName(await save(), 'Foo').references[0], bound);
  await owner.selectOption('');
  await pa.getByLabel('Process name').fill('Caller');
  await source.fill('');
  await pa.locator('summary').last().click();
  await pa.locator('textarea').nth(1).fill(JSON.stringify({
    participants: ['A','B'].map(id => ({ id, label: id })),
    interactions: { i1: { from: 'A', to: 'B', type: 'sync', label: 'global()' },
      i2: { from: 'B', to: 'A', type: 'reply', label: 'scoped()' } },
  }));
  await picker.selectOption({ label: 'Pay (B, scoped)' });
  const insert = () => pa.getByText('Insert reference', { exact: true }).click();
  await insert();
  await source.fill('  ref Pay');
  await picker.selectOption('global');
  const draft = await save();
  await open('picked.json', draft);
  await saveRecord();
  const first = byName(await save(), 'Caller').references[0];
  assert.equal(first.targetProcessId, 'scoped');
  await insert();
  await saveRecord();
  const ids = byName(await save(), 'Caller').references.map(r => r.id);
  assert.equal(ids[0], first.id);
  assert.equal(new Set(ids).size, 2);
  await pa.locator('#process-target-select').selectOption('IOD');
  await pa.getByText('Generate preview', { exact: true }).click();
  await page.locator('.iod [data-node="n1"]').waitFor();
  await toggle.click();
  const dialog = page.getByRole('dialog', { name: 'Shared process definition' });
  async function inspect(node, body) {
    await page.locator('.iod [data-node="' + node + '"]').click();
    await page.getByRole('button', { name: 'Open shared process' }).click();
    assert.equal(await dialog.getByLabel('Process expression').inputValue(), body);
  }
  await inspect('n1', 'i2 . C');
  await dialog.getByLabel('Name').fill('PrivatePay');
  await dialog.getByText('Save shared process and return').click();
  await inspect('n2', 'i1 . C');
  await dialog.getByText('Return to overview').click();
  const renamed = await save();
  const caller = byName(renamed, 'Caller');
  assert.equal(caller.expression.trim(), 'ref PrivatePay >> ref Pay');
  assert.deepEqual(caller.references.map(r => r.targetProcessId), ['scoped','global']);
  assert.deepEqual(caller.references.map(r => r.id), ids);
  await page.reload();
  await open('renamed.json', renamed);
  assert.equal(await source.inputValue(), caller.expression);
  await toggle.click();
  await inspect('n1', 'i2 . C');
  assert.equal(await dialog.getByLabel('Name').inputValue(), 'PrivatePay');
  await dialog.getByText('Return to overview').click();
  assert.deepEqual(byName(await save(), 'Caller'), caller);
  assert.deepEqual(errors, []);
  console.log('PASS scoped selection, draft edit/reopen, mixed calls, shared navigation, selective rename and disk reload');
} finally {
  await browser.close();
}
