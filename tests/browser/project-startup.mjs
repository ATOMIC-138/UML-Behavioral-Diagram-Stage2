import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const fixture = JSON.parse(await readFile(new URL('../fixtures/named-views/AD/project.json', import.meta.url), 'utf8'));
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const url = 'http://127.0.0.1:' + server.httpServer.address().port;
const evidence = process.env.PROJECT_STARTUP_EVIDENCE;
let browser;

function project(name = 'Saved arrangement') {
  const snapshot = structuredClone(fixture);
  snapshot.diagrams.activity.meta.name = name;
  return snapshot;
}

function drawing(snapshot) {
  const { nodes, lanes, edges, hierarchies } = snapshot.diagrams.activity;
  return {
    nodes: nodes.map(({ id, x, y, width, height, lane }) => ({ id, x, y, width, height, lane })),
    lanes: lanes.map(({ id, order, width }) => ({ id, order, width })),
    edges: edges.map(({ id, from, to, sourcePort, targetPort, waypoints, manual }) =>
      ({ id, from, to, sourcePort, targetPort, waypoints, manual })),
    hierarchies: hierarchies.map(({ id, entry, members, parent }) => ({ id, entry, members, parent })),
  };
}

async function scenario(name, run) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 960 }, acceptDownloads: true });
  page.setDefaultTimeout(7_000);
  const confirmations = [];
  const errors = [];
  let accept = true;
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', async dialog => {
    assert.equal(dialog.type(), 'confirm');
    confirmations.push(dialog.message());
    if (accept) await dialog.accept();
    else await dialog.dismiss();
  });
  await page.addInitScript(() => {
    window.layoutsAfterActivityMount = 0;
    let layout;
    let mount;
    Object.defineProperty(window, 'ActivityLayout', {
      get: () => layout,
      set(engine) {
        const original = engine.layout;
        engine.layout = (...args) => {
          window.layoutsAfterActivityMount++;
          return original(...args);
        };
        layout = engine;
      },
    });
    Object.defineProperty(window, 'mountActivityEditor', {
      get: () => mount,
      set(start) {
        mount = (...args) => {
          const instance = start(...args);
          window.layoutsAfterActivityMount = 0;
          return instance;
        };
      },
    });
  });

  const banner = page.locator('.app-notice');
  const waitForNotice = pattern => banner.filter({ hasText: pattern }).waitFor();
  const pick = (name, value) => page.getByLabel('Open File (Smart)', { exact: true }).setInputFiles({
    name,
    buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)),
    mimeType: 'application/json',
  });
  const ready = () => page.waitForFunction(() => document.querySelector('#sample-select')?.options.length > 1);
  const save = async (label) => {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save Project', exact: true }).click(),
    ]);
    if (evidence && label) await file.saveAs(join(evidence, label + '.json'));
    return JSON.parse(await readFile(await file.path(), 'utf8'));
  };
  const screenshot = async (label) => {
    if (evidence) await page.screenshot({ path: join(evidence, label + '.png') });
  };
  const delayEditor = async () => {
    let resolveRequest;
    const pendingRoute = new Promise(resolve => { resolveRequest = resolve; });
    await page.route('**/activity-lib/editor.js', route => { resolveRequest(route); });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('#sample-select option').count(), 0);
    return pendingRoute;
  };
  try {
    await run({
      page, banner, pick, ready, save, screenshot, delayEditor, waitForNotice, confirmations,
      refuse: () => { accept = false; },
    });
    assert.deepEqual(errors, []);
    console.log('PASS ' + name);
  } finally {
    await page.context().close();
  }
}

try {
  if (evidence) await mkdir(evidence, { recursive: true });
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  console.log('Chrome ' + browser.version());

  await scenario('D1-01 one open action resumes after delayed Activity initialization', async ({
    page, pick, delayEditor, waitForNotice, confirmations, save, screenshot,
  }) => {
    const route = await delayEditor();
    const value = project();
    await pick('before-ready.project.json', value);
    await waitForNotice(/等待活動圖工作區/);
    assert.equal(confirmations.length, 0);
    await screenshot('D1-01-waiting');
    await route.continue();
    await waitForNotice('Opened project "before-ready.project.json".');
    assert.equal(confirmations.length, 1);
    assert.match(await page.getByRole('tab', { selected: true }).textContent(), /^Activity Diagram/);
    assert.deepEqual(drawing(await save('D1-01-restored')), drawing(value));
    assert.equal(await page.evaluate(() => window.layoutsAfterActivityMount), 0);
    await screenshot('D1-01-restored');
  });

  await scenario('D1-02 ready project opens with saved geometry', async ({ page, pick, ready, waitForNotice, save }) => {
    await page.goto(url);
    await ready();
    const value = project();
    await pick('ready.project.json', value);
    await waitForNotice('Opened project "ready.project.json".');
    assert.deepEqual(drawing(await save()), drawing(value));
    assert.equal(await page.evaluate(() => window.layoutsAfterActivityMount), 0);
  });

  await scenario('D1-03 initialization failure reaches the queued open request', async ({
    banner, delayEditor, pick, confirmations, waitForNotice, screenshot,
  }) => {
    const route = await delayEditor();
    await pick('failed-startup.project.json', project());
    await waitForNotice(/等待活動圖工作區/);
    await route.abort('failed');
    await waitForNotice(/Failed to load Activity script: .*activity-lib\/editor\.js/);
    assert.match(await banner.getAttribute('class'), /is-error/);
    assert.equal(confirmations.length, 0);
    await screenshot('D1-03-init-error');
  });

  await scenario('D1-04 latest of several rapid opens is the only project applied', async ({
    delayEditor, pick, waitForNotice, confirmations, save,
  }) => {
    const route = await delayEditor();
    await pick('first.project.json', project('First'));
    await waitForNotice('first.project.json');
    await pick('second.project.json', project('Second'));
    await pick('last.project.json', project('Last'));
    await waitForNotice('last.project.json');
    await route.continue();
    await waitForNotice('Opened project "last.project.json".');
    assert.equal(confirmations.length, 1);
    assert.equal((await save()).diagrams.activity.meta.name, 'Last');
  });

  await scenario('D1-05 malformed input supersedes an older pending project', async ({
    page, delayEditor, ready, pick, waitForNotice, confirmations, save,
  }) => {
    const route = await delayEditor();
    await pick('superseded.project.json', project('Superseded'));
    await waitForNotice('superseded.project.json');
    await pick('broken.json', '{');
    await waitForNotice(/不是合法的 JSON/);
    await pick('wrong-version.json', { ...project(), version: 99 });
    await waitForNotice(/Unsupported project format or version/);
    await route.continue();
    await ready();
    assert.equal(confirmations.length, 0);
    assert.match(await page.getByRole('tab', { selected: true }).textContent(), /^State Machine Diagram/);
    assert.notEqual((await save()).diagrams.activity.meta.name, 'Superseded');
  });

  await scenario('D1-06 cancelling deferred confirmation preserves the current project', async ({
    page, delayEditor, pick, waitForNotice, confirmations, refuse, save,
  }) => {
    const route = await delayEditor();
    refuse();
    await pick('cancelled.project.json', project('Cancelled'));
    await waitForNotice('cancelled.project.json');
    await route.continue();
    await page.waitForFunction(() => document.querySelector('#sample-select')?.options.length > 1);
    await page.waitForFunction(() => !document.querySelector('.app-notice'));
    assert.equal(confirmations.length, 1);
    assert.match(await page.getByRole('tab', { selected: true }).textContent(), /^State Machine Diagram/);
    assert.notEqual((await save()).diagrams.activity.meta.name, 'Cancelled');
  });

  await scenario('D1-07 invalid workspace snapshot leaves all live diagrams intact', async ({
    page, ready, pick, waitForNotice, confirmations, save,
  }) => {
    await page.goto(url);
    await ready();
    await pick('good.project.json', project('Keep this drawing'));
    await waitForNotice('Opened project "good.project.json".');
    const before = await save();
    const invalid = project('Never applied');
    invalid.diagrams['state-machine'].nodes[0].x += 300;
    invalid.diagrams.activity.nodes[0].x += 90;
    invalid.diagrams['internal-block'] = { version: -1 };
    await pick('invalid-workspace.project.json', invalid);
    await waitForNotice(/internal-block:/);
    const after = await save();
    delete before.diagrams.activity.meta.savedAt;
    delete after.diagrams.activity.meta.savedAt;
    assert.deepEqual(after, before);
    assert.equal(confirmations.length, 1);
  });

  await scenario('D1-08 bounded wait expires and never applies after late initialization', async ({
    page, delayEditor, ready, pick, waitForNotice, confirmations, save, screenshot,
  }) => {
    await page.clock.install();
    const route = await delayEditor();
    await pick('timed-out.project.json', project('Expired request'));
    await waitForNotice(/等待活動圖工作區/);
    await page.clock.fastForward(15_100);
    await waitForNotice(/逾時/);
    await screenshot('D1-08-timeout');
    await route.continue();
    await ready();
    assert.equal(confirmations.length, 0);
    assert.notEqual((await save()).diagrams.activity.meta.name, 'Expired request');
  });
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
