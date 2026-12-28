import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const url = process.argv[2] ?? 'http://127.0.0.1:4173';
const errors = [];
const raw = '{"guard": "unfinished';
const newRaw = '{"name":';
let page;
const start = async () => {
  page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#sample-select')?.options.length > 1);
};
const manager = () => page.locator('details').filter({ has: page.getByText('Shared Libraries', { exact: true }) }).first();
const expand = async () => {
  if (!await manager().evaluate(e=>e.open)) await manager().locator('summary').first().click();
};
const click = name => manager().getByRole('button',{name,exact:true}).click();
const upload = (data, name) => page.getByLabel('Open File (Smart)').setInputFiles({
  name, mimeType:'application/json', buffer:Buffer.from(JSON.stringify(data))
});
const open = async (data,name,confirm=true) => {
  page.once('dialog', dialog => confirm ? dialog.accept() : dialog.dismiss());
  await upload(data,name);
  if(confirm) await page.locator('.app-notice').filter({hasText:'Opened project "'+name+'"'}).waitFor();
};
const save = async () => {
  const [file] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save Project',exact:true}).click()]);
  return JSON.parse(readFileSync(await file.path(),'utf8'));
};
try {
  await start();
  await expand();
  await click('Preview Station example');
  await click('Commit import');
  await manager().locator('select').first().selectOption('conditions');
  await click('Enabled');
  const baseline = await save();
  await manager().getByLabel('Record JSON').fill(raw);
  await click('New record');
  await manager().getByLabel('Record JSON').fill(newRaw);
  const saved = await save();
  assert.deepEqual(saved.sharedLibraries.exchange,baseline.sharedLibraries.exchange);
  const drafts = saved.sharedLibraries.libraryManager.drafts;
  assert.equal(drafts.length,2);
  assert.equal(drafts[0].draft.text,raw);
  assert.equal(drafts[1].draft.text,newRaw);
  // Fresh context: restore from disk data, not localStorage or in-memory state.
  await page.context().close();
  await start();
  await open(saved,'drafts.project.json');
  await expand();
  await click('Condition · C1');
  assert.equal(await manager().getByLabel('Record JSON').inputValue(),raw);
  await click('Condition · New 2');
  assert.equal(await manager().getByLabel('Record JSON').inputValue(),newRaw);
  assert.deepEqual((await save()).sharedLibraries.libraryManager,saved.sharedLibraries.libraryManager);
  const malformed = structuredClone(saved);
  malformed.sharedLibraries.libraryManager.version = 99;
  await upload(malformed, 'malformed.project.json');
  await page.locator('.app-notice').filter({hasText:'Invalid library manager draft workspace'}).waitFor();
  assert.equal(await manager().getByLabel('Record JSON').inputValue(),newRaw);
  const cancelled = page.waitForEvent('dialog');
  await open(baseline,'cancelled.project.json',false);
  await cancelled;
  assert.deepEqual((await save()).sharedLibraries.libraryManager,saved.sharedLibraries.libraryManager);
  const changedSource = structuredClone(saved);
  changedSource.sharedLibraries.exchange.conditions.find(c=>c.id==='C1').name='Changed externally';
  await open(changedSource,'changed-source.project.json');
  await expand();
  await click('Condition · C1 (changed)');
  await manager().getByText(/The source record changed or was deleted/).waitFor();
  assert.equal(await manager().getByLabel('Record JSON').inputValue(),raw);
  await click('Save record');
  await manager().getByText(/Discard the draft and reload before saving/).waitFor();
  await open(saved,'restore-drafts.project.json');
  await expand();
  await click('Condition · New 2');
  // Discard the new record; reopen another project without the draft envelope.
  await click('Discard draft');
  assert.equal((await save()).sharedLibraries.libraryManager.drafts.length,1);
  await open(baseline,'clean.project.json');
  await expand();
  assert.equal(await manager().getByText('Uncommitted drafts (saved with project)',{exact:true}).count(),0);
  console.log('PASS draft recovery in a fresh browser context, isolation from exchange records, discard, stale protection, malformed/cancelled opens and project isolation');
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
