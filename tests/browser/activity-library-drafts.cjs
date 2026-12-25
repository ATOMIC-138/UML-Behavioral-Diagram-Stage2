// Adapted from Julie's draft regression, d50d6a9683798825d5b8edd9c957cb007e9ed167.
// Run against a local Vite server with the same environment as activity-phase5.cjs.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5000);
    const click = name => page.getByText(name, { exact: true }).first().click();
    const select = name => page.getByLabel('Library records').getByText(name, { exact: true }).click();
    const editor = page.getByLabel('Record JSON');
    const read = async () => JSON.parse(await editor.inputValue());
    const rename = async name => editor.fill(JSON.stringify({ ...await read(), name }));
    const manager = () => click('Shared Libraries');
    const open = (data, name) => page.locator('input[aria-label="Open File (Smart)"]').setInputFiles({
      name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    });
    const saveProject = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), click('Save Project')]);
      return JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
    };
    await page.goto(process.env.GHIP_ACTIVITY_URL);
    await click('Activity Diagram');
    await manager();
    await click('Preview Station example');
    await click('Commit import');
    await click('New record');
    const ship = { id: 'P3', name: 'Ship', expression: 'iShip . C', references: [] };
    await editor.fill(JSON.stringify(ship));
    await click('Save record');
    await manager();
    const project = await saveProject();
    await manager();
    // Reproduce the silent write, including the actual downloaded project.
    const otherProject = structuredClone(project);
    otherProject.projectId = 'second-project';
    otherProject.sharedLibraries.exchange.libraryId = 'second-library';
    await rename('PreviousProject');
    await manager();
    page.once('dialog', dialog => dialog.accept());
    await open(otherProject, 'second.project.json');
    await page.locator('.app-notice').filter({hasText:'second.project.json'}).waitFor();
    await manager();
    if (!await editor.count()) await select('Ship');
    const shown = await read();
    await click('Save record');
    await manager();
    const saved = await saveProject();
    const record = saved.sharedLibraries.exchange.processes.find(row => row.id==='P3');
    console.log('QA2-43-01', saved.projectId, saved.sharedLibraries.exchange.libraryId, shown.name, JSON.stringify(record));
    assert.equal(saved.projectId, otherProject.projectId);
    assert.equal(saved.sharedLibraries.exchange.libraryId, otherProject.sharedLibraries.exchange.libraryId);
    assert.equal(record.name, 'Ship');
    assert.equal(shown.name,'Ship');
    await manager();
    await rename('LocalShip');
    await select('Main');
    await rename('LocalMain');
    await click('Sequence Diagram');
    await click('Activity Diagram');
    assert.equal((await read()).name, 'LocalMain');
    await select('Ship');
    assert.equal((await read()).name, 'LocalShip');
    await click('Discard draft');
    assert.equal((await read()).name, 'Ship');
    await select('Main');
    assert.equal((await read()).name, 'LocalMain');
    await click('Discard draft');
    console.log('PASS tab and record isolation, discard');

    await select('Ship');
    await rename('OldDraft');
    await manager();
    page.once('dialog', dialog => dialog.dismiss());
    await open(project, 'cancel.project.json');
    await manager();
    assert.equal((await read()).name, 'OldDraft');
    await manager();
    page.once('dialog', dialog => dialog.accept());
    await open(project, 'same.project.json');
    await page.locator('.app-notice').filter({ hasText: 'same.project.json' }).waitFor();
    await manager();
    assert.equal(await editor.count(), 0);
    await select('Ship');
    assert.equal((await read()).name, 'Ship');
    console.log('PASS cancel and confirmed same-ID reload');

    await rename('StaleShip');
    const exchange = structuredClone(project.sharedLibraries.exchange);
    exchange.processes.find(row => row.id === 'P3').name = 'ImportedShip';
    await open(exchange, 'update.json');
    await page.getByLabel('Resolve P3').selectOption('update');
    await click('Commit import');
    await page.getByLabel('Library records').getByText('ImportedShip').waitFor();
    assert.equal((await read()).name, 'StaleShip');
    await click('Save record');
    await page.getByText(/before saving/).waitFor();
    assert.ok(await page.getByText('Delete record', { exact: true }).isDisabled());
    await manager();
    assert.equal((await saveProject()).sharedLibraries.exchange.processes.find(x => x.id === 'P3').name, 'ImportedShip');
    await manager();
    await click('Discard draft');
    assert.equal((await read()).name, 'ImportedShip');
    await rename('RenamedShip');
    await click('Save record');
    await select('RenamedShip');
    assert.equal((await read()).id, 'P3');
    page.once('dialog', dialog => dialog.accept());
    await click('Delete record');
    assert.equal(await editor.count(), 0);
    console.log('PASS stale import, save, rename and delete');

    await select('Main');
    await rename('PreviousProject');
    await manager();
    const other = structuredClone(project);
    other.projectId = 'another-project';
    other.sharedLibraries.exchange.libraryId = 'another-library';
    page.once('dialog', dialog => dialog.accept());
    await open(other, 'other.project.json');
    await page.locator('.app-notice').filter({ hasText: 'other.project.json' }).waitFor();
    await manager();
    assert.equal(await editor.count(), 0);
    await select('Main');
    assert.equal((await read()).name, 'Main');
    assert.deepEqual(errors, []);
    console.log('PASS different project with reused record IDs');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
