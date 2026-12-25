// npm run build && node tests/browser/pqt-editor.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const url = 'http://127.0.0.1:' + server.httpServer.address().port;
let browser;

async function exercise(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, acceptDownloads: true });
  page.setDefaultTimeout(8000);
  const errors = [], files = [];
  page.on('dialog', d => d.accept());
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  page.on('download', d => files.push(d));
  const loc = s => page.locator('.activity-workspace ' + s);
  const tool = k => loc('[data-action="' + k + '"]').click();
  const field = k => loc('#props [data-field="' + k + '"]').first();
  const tab = name => page.getByRole('tab', { name }).click();
  const select = () => loc('.node-hit[data-id="login"]').click();
  const login = d => d.nodes.find(n => n.id === 'login');
  const dirty = () => loc('#doc-status').getAttribute('data-dirty');
  async function download(trigger = () => page.keyboard.press('Control+s')) {
    const [d] = await Promise.all([page.waitForEvent('download'), trigger()]);
    return JSON.parse(await readFile(await d.path(), 'utf8'));
  }
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#sample-select')?.options.length > 1);
  await tab(/^Activity Diagram/);
  await loc('#sample-select').selectOption('small');
  await tool('fit');
  await select();
  await field('width').fill('114');
  await field('width').press('Tab');
  await field('width').fill('140');
  assert.equal(login(await download()).width, 140);
  assert.equal(await field('width').evaluate(e => e === document.activeElement), true);
  assert.equal(login(await download()).width, 140);
  await tool('undo');
  assert.equal(login(await download()).width, 114);
  await tool('redo');
  assert.equal(login(await download()).width, 140);
  console.log(width, 'PQT-02 focused save, repeat, one undo, redo');
  await select();
  const count = files.length;
  await field('width').fill('');
  await page.keyboard.press('Control+s');
  assert.match(await loc('#toast').textContent(), /有效數值/);
  await field('width').fill('135');
  await field('width').press('Tab');
  const label = field('label');
  await label.focus();
  await label.dispatchEvent('compositionstart');
  await label.fill('活動測試');
  await page.keyboard.press('Control+s');
  assert.match(await loc('#toast').textContent(), /完成文字/);
  await label.dispatchEvent('compositionend');
  assert.equal(login(await download()).label, '活動測試');
  assert.equal(files.length, count + 1);
  await field('height').fill('57');
  const project = await download(() => page.getByRole('button', { name: 'Save Project', exact: true }).click());
  assert.equal(login(project.diagrams.activity).height, 57);
  await field('x').fill('45');
  await tab(/^Sequence Diagram/);
  await tab(/^Activity Diagram/);
  assert.equal(login(await download()).x, 45);
  // Separate the node and lane/edge download bursts. In Chrome a burst of
  // 15 anchor clicks can deliver only ten files. Keep the repeated Ctrl+S
  // assertions above back-to-back and require every download in both groups.
  await page.waitForTimeout(1100);
  await loc('.lane-header[data-id="a"]').click();
  await field('name').fill('新泳道');
  assert.equal((await download()).lanes[0].name, '新泳道');
  await field('width').fill('255');
  assert.equal((await download()).lanes[0].width, 255);
  await tool('fit');
  const mid = await loc('.edge-hit[data-id="E2"]').evaluate(path => {
    const p = path.getPointAtLength(path.getTotalLength()/2).matrixTransform(path.getScreenCTM());
    return [p.x,p.y];
  });
  await page.mouse.click(...mid);
  for (const [k,v] of [['label','[確認]'],['constraint','{ok}'],['name','例外']]) {
    await field(k).fill(v);
    assert.equal((await download()).edges.find(e => e.id === 'E2')[k], v);
  }
  console.log(width, 'node, lane, edge, project, workspace, invalid number and composition events');
  await select();
  await field('type').selectOption('decision');
  assert.equal(login(await download()).type,'decision');
  await field('type').selectOption('action');
  await field('width').fill('300');
  const large = await download();
  assert.equal(login(large).width,300);
  assert.ok(login(large).x + 300 <= large.lanes[0].width);
  await loc('[data-cmd="autosize"]').click();
  assert.ok(login(await download()).width < 300);
  console.log(width, 'PQT-05 type, expansion and autosize');

  // Hold actual save completions independently of the serialized storage writes.
  await page.evaluate(() => {
    const save = window.ActivityStorage.save;
    window.releases = [];
    window.ActivityStorage.save = async (...args) => {
      const result = await save(...args);
      await new Promise(resolve => window.releases.push(resolve));
      return result;
    };
  });
  for (const y of [152,153]) {
    await select();
    await field('y').fill(String(y));
    await tool('save');
    await page.waitForFunction(n => window.releases.length === n, y - 151);
  }
  await page.evaluate(() => window.releases[1]());
  await page.waitForFunction(() => document.querySelector('#doc-status').dataset.dirty === 'false');
  await tab(/^Sequence Diagram/);
  await page.evaluate(() => window.releases[0]());
  await tab(/^Activity Diagram/);
  assert.equal(await dirty(),'false');
  assert.equal(login(await download()).y,153);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#sample-select')?.options.length > 1);
  await tab(/^Activity Diagram/);
  await tool('open');
  await loc('[data-open="small"]').click();
  assert.equal(login(await download()).y,153);
  assert.equal(await dirty(),'false');
  // A newer project download must also supersede an older browser save.
  await page.evaluate(() => {
    const save = window.ActivityStorage.save;
    window.ActivityStorage.save = async (...args) => {
      const result = await save(...args);
      await new Promise(resolve => { window.finishBrowserSave = resolve; });
      return result;
    };
  });
  await select();
  await field('y').fill('142');
  await tool('save');
  await page.waitForFunction(() => !!window.finishBrowserSave);
  await field('y').fill('148');
  const newer = await download(() => page.getByRole('button', { name: 'Save Project', exact: true }).click());
  assert.equal(login(newer.diagrams.activity).y,148);
  assert.equal(await dirty(),'false');
  await page.evaluate(() => window.finishBrowserSave());
  assert.equal(await dirty(),'false');
  await tool('undo');
  assert.equal(await dirty(),'true');
  await tool('redo');
  assert.equal(await dirty(),'false');
  console.log(width,'PQT-07 project supersedes browser save, undo and redo');
  assert.deepEqual(errors,[]);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log(width,'PQT-07 B before A, switched, reload + open latest. PQT-12 clean startup');
  await page.close();
}

try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  console.log('Chrome',browser.version());
  await exercise(1366,768);
  await exercise(1920,1080);
} finally {
  await browser?.close();
  await server.close();
}
