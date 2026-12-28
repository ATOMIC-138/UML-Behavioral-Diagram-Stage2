/**
 * Assignment 3 Task 6 (Groups B/C): legacy project migration regression.
 * Run against the production build: npm run build
 * Install optional browser dependency: npm install --no-save --package-lock=false playwright-core
 * Run: node tests/browser/task6-legacy-migration.mjs
 * Set BROWSER_CHANNEL to override the default Chrome channel.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const fixtures = [
  {
    url: new URL('../../examples/named-views/Presentation.project.json', import.meta.url),
    name: 'Presentation.project.json',
    expectedUsages: 12,
  },
  {
    url: new URL('../../examples/named-views/final/Final.project.json', import.meta.url),
    name: 'Final.project.json',
    expectedUsages: 17,
  },
];

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const url = 'http://127.0.0.1:' + server.httpServer.address().port;
let browser;

async function openAndSave(project, name) {
  // A new context ensures the second save does not depend on localStorage.
  const page = await browser.newPage({
    viewport: { width: 1700, height: 1060 },
    acceptDownloads: true,
  });
  page.setDefaultTimeout(15_000);
  const errors = [];
  const confirmations = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', async dialog => {
    confirmations.push(dialog.type());
    await dialog.accept();
  });
  try {
    await page.goto(url);
    await page.waitForFunction(() =>
      document.querySelector('#sample-select')?.options.length > 1);
    await page.getByLabel('Open File (Smart)', { exact: true }).setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(project)),
    });
    await page.locator('.app-notice').filter({ hasText: 'Opened project' }).waitFor();
    assert.deepEqual(confirmations, ['confirm'], name + ': one overwrite confirmation');

    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save Project', exact: true }).click(),
    ]);
    const saved = JSON.parse(await readFile(await file.path(), 'utf8'));
    assert.deepEqual(errors, [], name + ': no uncaught browser errors');
    return saved;
  } finally {
    await page.context().close();
  }
}

function validateFirstSave(original, saved, fixture) {
  assert.ok(original.sharedLibraries, fixture.name + ': legacy library container');
  assert.equal(Object.hasOwn(original.sharedLibraries, 'exchange'), false);
  assert.equal(Object.hasOwn(original.sharedLibraries, 'processWorkspace'), false);

  const { exchange, processWorkspace, ...originalFields } = saved.sharedLibraries;
  assert.equal(exchange.format, 'uml-sysml-libraries');
  assert.equal(exchange.version, 1);
  assert.equal(processWorkspace.version, 1);
  assert.ok(Array.isArray(processWorkspace.issues));

  // Do not ignore the entire sharedLibraries section. Only these two
  // explicit additions are permitted; catalog and all other fields must match.
  assert.deepEqual(
    { ...saved, sharedLibraries: originalFields },
    original,
    fixture.name + ': no changes outside the two migration additions',
  );

  assert.equal(exchange.usages.length, fixture.expectedUsages);
  const interactions = new Set(exchange.interactions.map(row => row.id));
  const conditions = new Set(exchange.conditions.map(row => row.id));
  const sites = exchange.usages.flatMap(usage => {
    assert.ok(interactions.has(usage.interactionId), 'usage has a valid interaction');
    assert.ok(usage.conditionId === null || conditions.has(usage.conditionId),
      'usage has a valid condition or no condition');
    assert.ok(Array.isArray(usage.sites) && usage.sites.length > 0);
    return usage.sites;
  });
  assert.equal(sites.length, fixture.expectedUsages);
  const siteIds = new Set();
  const addresses = new Set();
  for (const site of sites) {
    assert.ok(typeof site.id === 'string' && site.id.length > 0);
    assert.ok(!siteIds.has(site.id), 'unique occurrence ID: ' + site.id);
    siteIds.add(site.id);
    assert.equal(site.legacy, true, 'migrated occurrence marked as legacy');
    assert.ok(['SMD', 'SD', 'AD'].includes(site.diagram), 'known diagram kind');
    assert.ok(typeof site.element === 'string' && site.element.length > 0);
    const address = JSON.stringify([site.diagram, site.diagramId, site.element]);
    assert.ok(!addresses.has(address), 'unique occurrence address: ' + address);
    addresses.add(address);
  }
  assert.equal(siteIds.size, fixture.expectedUsages);
}

try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  console.log('Chrome/Chromium ' + browser.version());
  for (const fixture of fixtures) {
    const original = JSON.parse(await readFile(fixture.url, 'utf8'));
    const first = await openAndSave(original, fixture.name);
    validateFirstSave(original, first, fixture);
    console.log('PASS ' + fixture.name + ': first save preserves every unrelated field; ' +
      fixture.expectedUsages + ' valid migrated usages and unique occurrences');

    const second = await openAndSave(first, 'second-' + fixture.name);
    assert.deepEqual(second, first, fixture.name + ': full second-save equality');
    console.log('PASS ' + fixture.name + ': second save is structurally identical');
  }
  console.log('PASS legacy project migration regression (2 fixtures, 4 checks)');
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
