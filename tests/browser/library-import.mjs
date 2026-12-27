// node tests/browser/library-import.mjs <production preview URL> (Chrome + playwright-core)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:4173');
  await page.locator('#sample-select option').first().waitFor({ state: 'attached' });
  const manager = page.locator('details').filter({ has: page.getByText('Shared Libraries', { exact: true }) }).first();
  const preview = manager.getByRole('region', { name: 'Library import preview' });
  const click = name => manager.getByRole('button', { name, exact: true }).click();
  const upload = (data, name) => page.getByLabel('Open File (Smart)').setInputFiles({
    name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  async function review(data) {
    if (!await manager.evaluate(e => e.open)) await manager.locator('summary').first().click();
    await upload(data, 'import.json');
    await preview.waitFor();
  }
  async function commit() {
    await click('Commit import');
    await preview.waitFor({ state: 'hidden' });
  }
  async function save() {
    const [file] = await Promise.all([page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save Project', exact: true }).click()]);
    return JSON.parse(readFileSync(await file.path(), 'utf8'));
  }
  async function reopen(project) {
    await page.reload();
    await page.locator('#sample-select option').first().waitFor({ state: 'attached' });
    page.once('dialog', dialog => dialog.accept());
    await upload(project, 'import.project.json');
    await page.locator('.global-banner').filter({ hasText: 'Opened project' }).waitFor();
    assert.deepEqual((await save()).sharedLibraries, project.sharedLibraries);
  }

  const station = JSON.parse(readFileSync(new URL('../../examples/group-c-libraries/LibraryExample.json', import.meta.url)));
  await review(station);
  await commit();
  const initial = (await save()).sharedLibraries;
  const wrong = structuredClone(station);
  wrong.conditions[0].propertyId = 'I1';
  await review(wrong);
  await preview.getByLabel('Resolve C1').selectOption('update');
  await click('Commit import');
  await manager.getByText(/C1.propertyId: expected a structural property/).waitFor();
  await click('Cancel import');
  assert.deepEqual((await save()).sharedLibraries, initial);
  console.log('PASS invalid property update is atomic');

  const second = { ...station, libraryId: 'second' };
  await review(second);
  await preview.getByText(/new source, reuse C1$/).waitFor();
  await click('Cancel import');
  assert.deepEqual((await save()).sharedLibraries, initial);
  await review(second);
  await commit();
  const both = await save();
  const exchange = both.sharedLibraries.exchange;
  assert.deepEqual(exchange.conditions, station.conditions);
  assert.deepEqual(exchange.importSources.filter(s => s.recordId === 'C1').map(s => s.libraryId),
    ['StationLab', 'second']);
  await reopen(both);
  await review(second);
  await preview.getByText(/linked to C1$/).waitFor();
  await commit();
  await manager.locator('select').first().selectOption('conditions');
  await manager.getByRole('button', { name: 'Enabled', exact: true }).click();
  await manager.getByText('Imported from StationLab · C1', { exact: true }).waitFor();
  await manager.getByText('Imported from second · C1', { exact: true }).waitFor();
  assert.deepEqual((await save()).sharedLibraries, both.sharedLibraries);
  console.log('PASS identical origins, cancellation, project persistence and repeat import');

  const incoming = { ...station, libraryId: 'scope', structure: [], interactions: [], conditions: [], usages: [],
    processes: [
      { id: 'X', name: 'Main', expression: 'i1 . C', references: [] },
      { id: 'Y', name: 'Main', scope: 'sales', expression: 'i2 . C', references: [] },
      { id: 'Z', name: 'Caller', expression: 'ref Main', references: [
        { id: 'call', targetProcessId: 'X', token: 'Main', start: 4, end: 8 },
      ] },
    ] };
  await review(incoming);
  await preview.getByText(/Process name already used by P1/).waitFor();
  assert.match(await preview.innerText(), /Main \(X\): conflict/);
  assert.match(await preview.innerText(), /Main \(Y\): new/);
  await preview.getByLabel('Resolve X').selectOption('copy');
  await click('Cancel import');
  assert.deepEqual((await save()).sharedLibraries, both.sharedLibraries);
  await review(incoming);
  await preview.getByLabel('Resolve X').selectOption('copy');
  await commit();
  const resolved = await save();
  const rows = resolved.sharedLibraries.exchange.processes;
  assert.equal(rows.find(p => p.id === 'P1').name, 'Main');
  assert.equal(rows.find(p => p.id === 'X').name, 'Main_copy');
  assert.equal(rows.find(p => p.id === 'Y').name, 'Main');
  const caller = rows.find(p => p.id === 'Z');
  assert.equal(caller.expression, 'ref Main_copy');
  assert.deepEqual(caller.references, [{ id: 'call', targetProcessId: 'X', token: 'Main_copy', start: 4, end: 13 }]);
  await reopen(resolved);
  await review(incoming);
  assert.equal(await preview.locator('select').count(), 0);
  await commit();
  assert.deepEqual((await save()).sharedLibraries, resolved.sharedLibraries);
  assert.deepEqual(errors, []);
  console.log('PASS scoped conflict preview, cancellation, unique import and stable references after reopening');
} finally { await browser.close(); }
