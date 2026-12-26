// Run after npm run build with the same Playwright installation as task5-keyboard.mjs.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = process.env.GHIP_ACTIVITY_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 0 } });
const url = process.env.GHIP_ACTIVITY_URL || server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH } : { channel: process.env.O3_BROWSER_CHANNEL || 'msedge' });
let passed = 0;
let failed = 0;

// Exercise the classic-script fallback in its own window, without the shell keyboard service.
async function standaloneFrame(page) {
  await page.evaluate(async () => {
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:100';
    document.body.append(iframe);
    const w = iframe.contentWindow;
    const doc = w.document;
    for (const sheet of document.querySelectorAll('link[rel=stylesheet],style')) {
      doc.head.append(sheet.cloneNode(true));
    }
    Object.assign(w, { UMLLayoutCore, AFIActivityHierarchy, UMLInteraction,
      PrettyAD: { processAlgebraSyntax: PrettyAD.processAlgebraSyntax, importPartitions: PrettyAD.importPartitions } });
    for (const source of document.querySelectorAll('script[data-activity-src]')) {
      await new Promise((resolve, reject) => {
        const script = doc.createElement('script');
        Object.assign(script, { src: source.src, onload: resolve, onerror: reject });
        doc.head.append(script);
      });
    }
    const listeners = new Set();
    const add = w.addEventListener.bind(w);
    const remove = w.removeEventListener.bind(w);
    w.addEventListener = (type, fn, ...args) => {
      if (type === 'keydown') listeners.add(fn);
      add(type, fn, ...args);
    };
    w.removeEventListener = (type, fn, ...args) => {
      if (type === 'keydown') listeners.delete(fn);
      remove(type, fn, ...args);
    };
    w.listenerCounts = [];
    for (let i = 0; i < 3; i++) {
      const root = doc.importNode(document.querySelector('.activity-workspace'), true);
      doc.body.replaceChildren(root);
      const editor = w.mountActivityEditor(root);
      w.listenerCounts.push(listeners.size);
      if (i < 2) {
        editor.destroy();
        w.listenerCounts.push(listeners.size);
      }
    }
  });
  return (await page.locator('iframe').elementHandle()).contentFrame();
}

async function run(name, check, standalone = false) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  try {
    await page.clock.install();
    await page.goto(url);
    await page.getByRole('tab', { name: /^Activity Diagram/ }).click();
    await page.locator('.activity-workspace .node-hit[data-id="browse"]').waitFor();
    const frame = standalone ? await standaloneFrame(page) : page.mainFrame();
    const root = frame.locator('.activity-workspace');
    const node = id => root.locator('.node-hit[data-id="' + id + '"]');
    const field = root.locator('#props textarea[data-field="label"]');
    const active = () => frame.evaluate(() => document.activeElement.dataset.field ||
      (document.activeElement.matches('input,textarea,select,[contenteditable]') ? 'editable' : 'diagram'));
    const press = key => page.keyboard.press(key);
    // Real pointer/key events, virtual timers. Advance frames explicitly so machine
    // load cannot move a rapid click outside the 380 ms window or skip deferred focus.
    await node('browse').waitFor();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const tick = (ms = 48) => page.clock.runFor(ms);
    const click = async (id = 'browse') => {
      const box = await node(id).boundingBox();
      assert.ok(box, 'Missing node ' + id);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    await check({ click, press, tick, field, node, active, frame, root });
    assert.deepEqual(errors, []);
    console.log('PASS', name);
    passed++;
  } catch (error) {
    console.error('FAIL', name, error, errors);
    failed++;
  } finally {
    await page.context().close();
  }
}

function deletion(key, gap) {
  return async ({ click, press, tick, node, active, field }) => {
    await click();
    assert.equal(await field.inputValue(), 'Browse catalogue');
    await press('Delete');
    await tick();
    assert.equal(await node('browse').count(), 0);
    await press('Control+z');
    await tick(gap);
    await click();
    await tick();
    assert.equal(await field.inputValue(), 'Browse catalogue');
    const focus = await active();
    await press(key);
    await tick();
    const remaining = await node('browse').count();
    const label = remaining ? await field.inputValue() : null;
    assert.deepEqual({ focus, remaining, label }, { focus: 'diagram', remaining: 0, label: null });
  };
}

try {
  await run('Delete, undo, rapid reselection and Backspace', deletion('Backspace', 48));
  await run('Delete, undo, rapid reselection and Delete', deletion('Delete', 48));
  await run('Normal reselection after the double-click interval', deletion('Backspace', 500));
  await run('Undo and redo invalidate rapid clicks', async ({ click, press, tick, active, node }) => {
    const position = async () => (await node('browse').boundingBox()).x;
    const initial = await position();
    await click();
    await press('ArrowRight');
    await tick(420);
    const moved = await position();
    assert.ok(moved > initial);
    await click();
    for (const [key, x] of [['Control+z', initial], ['Control+y', moved]]) {
      await press(key);
      await tick();
      assert.equal(await position(), x);
      await click();
      await tick();
      assert.equal(await active(), 'diagram', key);
    }
  });
  await run('Undo cancels queued focus even with the same selected id', async ({ click, tick, press, active }) => {
    await click();
    await press('ArrowRight');
    await tick(420);
    await click();
    await click();
    await press('Control+z');
    await tick();
    assert.equal(await active(), 'diagram');
  });
  await run('Intentional double-click edits text without deleting the node', async ({ click, tick, press, field, node, active }) => {
    await click();
    await tick();
    await click();
    await tick();
    assert.equal(await active(), 'label');
    await press('End');
    await press('Backspace');
    assert.equal(await field.inputValue(), 'Browse catalogu');
    assert.equal(await node('browse').count(), 1);
  });
  await run('Changing nodes cancels the pending label focus', async ({ click, tick, active, field }) => {
    await click();
    await click();
    await click('place');
    await tick();
    assert.equal(await field.inputValue(), 'Place order');
    assert.equal(await active(), 'diagram');
    await click();
    await tick();
    assert.equal(await active(), 'diagram');
  });
  await run('A pending double-click cannot focus another diagram', async ({ click, tick, active, root, field }) => {
    await click();
    await click();
    await root.locator('#sample-select').evaluate(select => {
      select.value = 'loan-application';
      select.dispatchEvent(new Event('change'));
    });
    await tick(16);
    await click('fill');
    await tick();
    assert.equal(await field.inputValue(), '填寫申請表');
    assert.equal(await active(), 'diagram');
  });
  await run('Standalone keyboard deletion and listener lifetime across remounts', async tools => {
    assert.equal(await tools.frame.evaluate(() => typeof window.umlGraphicalEditing), 'undefined');
    assert.deepEqual(await tools.frame.evaluate(() => window.listenerCounts), [1, 0, 1, 0, 1]);
    await deletion('Backspace', 48)(tools);
  }, true);
  console.log({ passed, failed });
  if (failed) process.exitCode = 1;
} finally {
  await browser.close();
  if (server) await new Promise(resolve => server.httpServer.close(resolve));
}
