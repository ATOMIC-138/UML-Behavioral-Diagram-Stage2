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
  await page.locator('#sample-select option').first().waitFor({ state: 'attached' });
  const save = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save Project', exact: true }).click()]);
    return JSON.parse(readFileSync(await download.path(), 'utf8'));
  };
  async function open(project, name) {
    page.once('dialog', dialog => dialog.accept());
    await page.getByLabel('Open File (Smart)').setInputFiles({
      name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)),
    });
    await page.locator('.global-banner').filter({ hasText: 'Opened project "' + name + '"' }).waitFor();
  }
  const project = await save();
  const lib = project.sharedLibraries.exchange;
  const drawing = (data, kind) => data.version === 1 ? data.diagrams[kind] :
    data.revisions.find(r => r.revisionId === data.diagrams[kind].revisionId).drawing;
  const sd = drawing(project, 'sequence');
  const ad = drawing(project, 'activity');
  const sm = drawing(project, 'state-machine');
  const nodes = project.diagrams['interaction-overview'].nodes.filter(n => n.referenceId);
  assert.equal(nodes.length, 2);
  const sites = sd.messages.slice(0, 2).map((m, i) => {
    m.siteId = 'site' + i;
    m.interaction = sd.messages[0].interaction;
    return { id: m.siteId, diagram: 'SD', diagramId: sd.diagramId, element: m.id };
  });
  const action = ad.nodes.find(n => n.type === 'action');
  action.librarySiteId = 'action-site';
  sites.push({ id: 'action-site', diagram: 'AD', element: action.id });
  const edge = sm.edges[0];
  sites.push({ id: 'edge-site', diagram: 'SMD', diagramId: sm.metadata.modelId, element: edge.id, legacy: true });
  sites.push({ id: 'missing-site', diagram: 'SD', diagramId: sd.diagramId, element: 'absent' });
  lib.interactions.push({ id: 'I', name: 'Shared call' });
  lib.conditions.push({ id: 'C', name: 'Ready', triggers: [], guard: 'ready' });
  lib.usages.push({ id: 'U', conditionId: 'C', interactionId: 'I', wrapper: null, sites });
  await open(project, 'links.json');
  const manager = page.locator('details').filter({ has: page.getByText('Shared Libraries', { exact: true }) }).first();
  const expand = async () => {
    if (!await manager.evaluate(el => el.open)) await manager.locator('summary').first().click();
  };
  await expand();
  const click = name => manager.getByRole('button', { name, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Library occurrence' });
  const back = async () => {
    await dialog.getByText('Return to Library Manager').click();
    await dialog.waitFor({ state: 'hidden' });
  };
  async function verify(location, site, id, attribute) {
    const button = manager.getByRole('button').filter({ hasText: 'Open ' + location }).filter({ hasText: ' · ' + site + ' · ' });
    await button.click();
    const frame = dialog.frameLocator('iframe');
    const selected = frame.locator('[data-selected-occurrence]');
    await selected.waitFor({ state: 'attached' });
    assert.equal(await selected.evaluate(el => document.activeElement === el), true);
    assert.equal(await selected.count(), 1);
    assert.equal(await selected.getAttribute('data-selected-occurrence'), site);
    assert.equal(await selected.getAttribute(attribute), id);
    const centered = await selected.evaluate(el => {
      const box = el.getBoundingClientRect();
      return Math.abs(box.left + box.width / 2 - innerWidth / 2) < 15 &&
        Math.abs(box.top + box.height / 2 - innerHeight / 2) < 15;
    });
    assert.ok(centered, location + ' selection should be centered');
    await back();
    console.log('PASS', location, site, id);
  }
  await click('Verify');
  await click('Find occurrences');
  for (const node of nodes) await verify('IOD', node.referenceId, node.id, 'data-node');
  const second = manager.getByRole('button').filter({ hasText: 'Open PA' }).nth(1);
  await second.click();
  assert.equal(await dialog.locator('mark').textContent(), 'Verify');
  assert.equal(await dialog.locator('mark').evaluate(el => el.previousSibling.textContent), 'ref Verify >> ref ');
  await back();
  await manager.locator('summary').first().click();
  await toggle.click();
  await inspector.locator('textarea').first().fill('ref unfinished >>');
  await toggle.click();
  await expand();
  await manager.locator('select').first().selectOption('interactions');
  await manager.getByLabel('Filter library records').fill('Shared call');
  await click('Shared call');
  const editor = manager.getByLabel('Record JSON');
  await editor.fill('{"unfinished":');
  const before = await save();
  await click('Find occurrences');
  await manager.getByText(/No verified location for site missing-site/).waitFor();
  for (const site of sites.slice(0,2)) await verify('SD',site.id,site.element,'data-id');
  await verify('AD','action-site',action.id,'data-id');
  await verify('SMD','edge-site',edge.id,'data-edge-id');
  assert.equal(await editor.inputValue(), '{"unfinished":');
  assert.equal(await manager.getByLabel('Filter library records').inputValue(), 'Shared call');
  assert.equal(await inspector.locator('textarea').first().inputValue(), 'ref unfinished >>');
  const after = await save();
  assert.equal(after.activeDiagram, before.activeDiagram);
  assert.deepEqual(after.sharedLibraries, before.sharedLibraries);
  delete drawing(after, 'activity').meta.savedAt;
  delete drawing(before, 'activity').meta.savedAt;
  if (after.version === 2) assert.deepEqual(after.revisions, before.revisions);
  assert.deepEqual(after.diagrams, before.diagrams);
  await manager.locator('summary').first().click();
  await page.getByRole('tab', { name: /^Sequence Diagram/ }).click();
  await page.locator('.nv-trigger').click();
  await page.locator('.nv-create').click();
  await page.locator('.nv-dialog input').fill('Archive');
  await page.locator('.nv-dialog button[type=submit]').click();
  await page.locator('.nv-open').first().waitFor();
  await page.locator('.nv-trigger').click();
  const named = await save();
  // Leave the linked message in the named and parked revision only.
  const work = named.diagrams.sequence;
  named.parked.push({ id: 'parked-links', work: structuredClone(work) });
  const replacement = structuredClone(named.revisions.find(r => r.revisionId === work.revisionId));
  replacement.revisionId = 'unlinked-revision';
  delete replacement.drawing.messages[1].siteId;
  named.revisions.push(replacement);
  work.revisionId = replacement.revisionId;
  await open(named, 'named.json');
  await expand();
  await manager.locator('select').first().selectOption('conditions');
  await click('Ready');
  await click('Find occurrences');
  await verify('SD · Archive', 'site1', sites[1].element, 'data-id');
  await verify('SD · parked', 'site1', sites[1].element, 'data-id');
  assert.equal(await manager.getByText(/Open SD · current · site1/).count(), 0);
  const checked = await save();
  assert.deepEqual(checked.views, named.views);
  assert.deepEqual(checked.parked, named.parked);
  assert.equal(drawing(checked, 'sequence').messages[1].siteId, undefined);
  const ambiguous = structuredClone(project);
  drawing(ambiguous, 'sequence').messages[1].siteId = 'site0';
  await open(ambiguous, 'ambiguous.json');
  await expand();
  await manager.locator('select').first().selectOption('interactions');
  await click('Shared call');
  await click('Find occurrences');
  await manager.getByText(/ambiguous or stale site site0/).waitFor();
  assert.equal(await manager.getByText(/Open SD/).count(), 0);
  const other = structuredClone(project);
  other.sharedLibraries.exchange.usages[0].sites = [];
  await open(other, 'other.json');
  await expand();
  await manager.locator('select').first().selectOption('interactions');
  await click('Shared call');
  await click('Find occurrences');
  await manager.getByText('No verified occurrences.').waitFor();
  assert.equal(await manager.getByText(/Open SD/).count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS project isolation, draft, geometry and named view');
} finally { await browser.close(); }
