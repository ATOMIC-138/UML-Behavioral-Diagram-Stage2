// Run with Chrome and playwright-core against a Vite URL.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.locator('#sample-select option').first().waitFor({ state: 'attached' });
  const tab = name => page.getByRole('tab', { name }).click();
  const pa = page.locator('.process-inspector:has(#process-target-select)');
  const source = pa.locator('textarea').first();
  const context = pa.locator('textarea').nth(1);
  const notice = text => page.locator('.global-banner').filter({ hasText: text }).waitFor();
  const upload = (name, data) => page.locator('input[aria-label="Open File (Smart)"]').setInputFiles({
    name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  async function open(name, data, accept = true) {
    const prompt = page.waitForEvent('dialog');
    await upload(name, data);
    const dialog = await prompt;
    if (accept) {
      await dialog.accept();
      await notice('Opened project "' + name + '"');
    } else await dialog.dismiss();
  }
  async function save() {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save Project', exact: true }).click();
    return JSON.parse(readFileSync(await (await download).path(), 'utf8'));
  }
  const legacy = await save();
  assert.equal(legacy.version, 1);
  const sm = legacy.diagrams['state-machine'];
  assert.ok(sm.metadata?.modelId);
  const key = 'smd:reference-registry:' + encodeURIComponent(sm.metadata.modelId);
  const entry = (name, processAlgebra) => ({ name, processAlgebra });
  const registry = JSON.stringify({ schemaVersion: '1.0', definitions: [
    entry('Child', 'ref Main'), entry('Conflict', 'browserBody . C'),
  ] });
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [key, registry]);
  delete legacy.sharedLibraries;
  sm.metadata.referenceDefinitions = [entry('Main', '  ref Child >> ref Child  '),
    entry('Conflict', 'savedBody . C'), entry('Pending', 'ref Missing')];
  await open('legacy.json', legacy);
  await page.getByText(/Process migration report/).click();
  await page.getByText(/Conflict for Conflict/).waitFor();
  await page.getByText(/Unresolved ref Missing/).waitFor();
  await page.getByText(/Process migration report/).click();
  const migrated = (await save()).sharedLibraries.exchange.processes;
  assert.equal(migrated.length, 4);
  const main = migrated.find(p => p.name === 'Main');
  const child = migrated.find(p => p.name === 'Child');
  assert.equal(main.expression, '  ref Child >> ref Child  ');
  assert.deepEqual(main.references.map(r => r.targetProcessId), [child.id, child.id]);
  assert.equal(child.references[0].targetProcessId, main.id);
  assert.equal(child.legacyOrigins[0].from, 'browser');
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), registry);
  await open('repeat.json', legacy);
  assert.deepEqual((await save()).sharedLibraries.exchange.processes, migrated);
  console.log('PASS browser registry, saved definitions, conflicts, cycles and stable repeated migration');

  await pa.locator('summary').first().click();
  await pa.locator('select').first().selectOption(main.id);
  await pa.getByText('Copy independent process graph').click();
  assert.equal(await source.inputValue(), '  ref Child_copy >> ref Child_copy  ');
  await pa.locator('summary').last().click();
  await source.fill('ref Child_copy >> (');
  await context.fill('{"unfinished":');
  await pa.getByLabel('Process name').fill('Unfinished');
  await tab(/Internal Block Diagram/);
  const a = await save();
  const state = a.sharedLibraries.processWorkspace;
  assert.equal(state.draft.contextText, '{"unfinished":');
  assert.equal(a.sharedLibraries.exchange.processes.length, 6);
  await tab(/State Machine/);
  assert.equal(await source.inputValue(), 'ref Child_copy >> (');
  await page.reload();
  await page.locator('#sample-select option').first().waitFor({ state: 'attached' });
  await open('draft.json', a);
  await tab(/State Machine/);
  const verify = async () => {
    assert.equal(await source.inputValue(), 'ref Child_copy >> (');
    assert.equal(await context.inputValue(), '{"unfinished":');
    assert.equal(await pa.getByLabel('Process name').inputValue(), 'Unfinished');
    const current = await save();
    assert.deepEqual(current.sharedLibraries.processWorkspace, state);
    assert.deepEqual(current.sharedLibraries.exchange.processes, a.sharedLibraries.exchange.processes);
  };
  await verify();
  console.log('PASS independent copy, tab changes, raw draft and disk reopen');
  const b = structuredClone(legacy);
  b.sharedLibraries = structuredClone(a.sharedLibraries);
  b.activeDiagram = 'state-machine';
  b.sharedLibraries.processWorkspace = { version: 1, issues: [] };
  b.sharedLibraries.exchange.processes = [];
  b.diagrams['state-machine'].metadata.referenceDefinitions = [];
  const broken = structuredClone(b);
  broken.diagrams.activity = {};
  await upload('broken.json', broken);
  await notice('Invalid Activity layout snapshot');
  await verify();
  const badDraft = structuredClone(b);
  badDraft.sharedLibraries.processWorkspace.draft = { source: 1 };
  await upload('bad-draft.json', badDraft);
  await notice('Invalid PA draft');
  await verify();
  badDraft.sharedLibraries.processWorkspace.draft = state.draft;
  await upload('foreign-id.json', badDraft);
  await notice('unknown process ID');
  await verify();
  await open('cancel.json', b, false);
  await verify();
  await open('other.json', b);
  const other = await save();
  assert.deepEqual(other.sharedLibraries.exchange.processes, []);
  assert.equal(other.sharedLibraries.processWorkspace.draft.processName, '');
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), registry);
  await open('return.json', a);
  await tab(/State Machine/);
  await verify();
  console.log('PASS invalid project, cancellation, same-model isolation and return');
  await page.reload();
  await page.locator('#sample-select option').first().waitFor({ state: 'attached' });
  await upload('legacy-standalone.smd.json', sm);
  await notice('legacy-standalone.smd.json');
  const standalone = await save();
  assert.deepEqual(standalone.sharedLibraries.exchange.processes, migrated);
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), registry);
  assert.deepEqual(errors, []);
  console.log('PASS standalone SMD registry migration preserves conflicting browser data');
} finally {
  await browser.close();
}
