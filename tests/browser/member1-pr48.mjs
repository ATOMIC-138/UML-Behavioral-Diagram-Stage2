// Run against a Vite preview with Chrome and playwright-core.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 960 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5193/');
  await page.getByRole('tab', { name: /^Activity Diagram/ }).click();
  await page.locator('.activity-workspace #doc-status[data-projection-path]').waitFor({ state: 'attached' });
  const pa = page.locator('.process-inspector:has(#process-target-select)');
  const manager = page.locator('details').filter({ has: page.getByText('Shared Libraries', { exact: true }) }).first();
  const editor = manager.getByLabel('Record JSON');
  const source = pa.locator('textarea').first();
  const expand = async panel => {
    if (!await panel.evaluate(el => el.open)) await panel.locator('summary').first().click();
  };
  const save = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save Project', exact: true }).click()]);
    return JSON.parse(readFileSync(await file.path(), 'utf8'));
  };
  async function open(data, name, accept) {
    const prompt = accept === undefined ? null : page.waitForEvent('dialog');
    await page.getByLabel('Open File (Smart)').setInputFiles({
      name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    });
    if (!prompt) return;
    const d = await prompt;
    if (!accept) return d.dismiss();
    await d.accept();
    await page.locator('.global-banner').filter({ hasText: 'Opened project "' + name + '"' }).waitFor();
  }
  const project = await save();
  project.sharedLibraries.exchange = {
    format: 'uml-sysml-libraries', version: 1, libraryId: 'same', processes: [
      { id: 'global', name: 'Pay', expression: 'i1 . C', references: [] },
      { id: 'B', name: 'Pay', scope: 'sales', expression: 'i2 . C', references: [] },
      { id: 'ship', name: 'Ship', expression: 'i3 . C', references: [] },
    ], interactions: [], conditions: [], usages: [], structure: [],
  };
  await open(project, 'base.json', true);
  await expand(manager);
  await manager.getByLabel('Library records').getByText('Ship', { exact: true }).click();
  await editor.fill('{"unsaved":');
  await expand(pa);
  await source.fill('');
  await pa.getByLabel('Process name').fill('Order');
  await pa.getByLabel('Reference target').selectOption('B');
  await pa.getByText('Insert reference', { exact: true }).click();
  await pa.locator('#process-target-select').selectOption('AD');
  const before = await save();
  const workspace = before.sharedLibraries.processWorkspace;
  assert.equal(workspace.draft.picks[0].targetProcessId, 'B');
  assert.deepEqual(before.sharedLibraries.exchange.processes, project.sharedLibraries.exchange.processes);
  await pa.getByText('Generate preview', { exact: true }).click();
  await pa.getByText(/Activity cannot preserve the selected scope/).waitFor();
  assert.equal(page.context().pages().length, 1);
  const after = await save();
  assert.deepEqual(after.sharedLibraries, before.sharedLibraries);
  const expectedActivity = structuredClone(before.diagrams.activity);
  const savedAt = after.diagrams.activity.meta.savedAt;
  assert.ok(Date.parse(savedAt) >= Date.parse(expectedActivity.meta.savedAt));
  expectedActivity.meta.savedAt = savedAt;
  assert.deepEqual(after.diagrams.activity, expectedActivity);
  const replacement = structuredClone(before);
  replacement.sharedLibraries.processWorkspace.draft = {
    ...workspace.draft, source: 'i3 . C', processName: 'Replacement', referenceId: '',
  };
  delete replacement.sharedLibraries.processWorkspace.draft.picks;
  replacement.sharedLibraries.exchange.processes[2].expression = 'i4 . C';
  const malformed = structuredClone(replacement);
  malformed.sharedLibraries.exchange.processes.push(malformed.sharedLibraries.exchange.processes[2]);
  await open(malformed, 'invalid.json');
  await page.locator('.global-banner').filter({ hasText: /Duplicate library ID/ }).waitFor();
  for (const cancel of [false, true]) {
    if (cancel) await open(replacement, 'cancelled.json', false);
    assert.equal(await editor.inputValue(), '{"unsaved":');
    assert.equal(await source.inputValue(), 'ref Pay');
    assert.deepEqual((await save()).sharedLibraries, before.sharedLibraries);
  }
  await open(replacement, 'replacement.json', true);
  await expand(pa);
  assert.equal(await source.inputValue(), 'i3 . C');
  await expand(manager);
  assert.equal(await editor.count(), 0);
  await manager.getByLabel('Library records').getByText('Ship', { exact: true }).click();
  assert.equal(JSON.parse(await editor.inputValue()).expression, 'i4 . C');
  assert.deepEqual((await save()).sharedLibraries, replacement.sharedLibraries);
  await open(before, 'return.json', true);
  assert.deepEqual((await save()).sharedLibraries, before.sharedLibraries);
  assert.deepEqual(errors, []);
  console.log('PASS simultaneous manager/PA drafts, rejected scoped generation, invalid/cancelled/same-ID replacement');
} finally { await browser.close(); }
