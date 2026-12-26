// Run against the production build with Chrome installed.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1600, height: 990 } });
  page.on('dialog', dialog => dialog.accept());
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await page.waitForFunction(() => document.querySelector('#sample-select')?.options.length > 1);
  await page.getByRole('tab', { name: /^Activity Diagram/ }).click();
  const find = selector => page.locator('.activity-workspace ' + selector);
  const tool = name => find('[data-action="' + name + '"]').click();
  const node = id => find('.node-hit[data-id="' + id + '"]');
  const snapshot = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), tool('export-json')]);
    const data = JSON.parse(await readFile(await file.path(), 'utf8'));
    delete data.meta.savedAt;
    return data;
  };
  const box = (id, x, y, width = 80, height = 40) => ({
    id, x, y, width, height, label: id, lane: 'lane', type: 'action',
  });
  // An imported drawing can contain deliberate overlaps. Neither endpoint
  // has an exposed port, so a new automatic route cannot be committed.
  const input = {
    lanes: [{ id: 'lane', width: 600, name: 'Lane' }], edges: [],
    nodes: [box('cover', 42, 74, 290, 230), box('A', 90, 104), box('B', 202, 218), box('D', 390, 180)],
  };
  await find('#file-input').setInputFiles({
    name: 'blocked.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(input)),
  });
  await node('D').waitFor();
  await tool('fit');
  const start = await snapshot();
  const drag = async cancel => {
    const r = await node('D').boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width / 2 + 25, r.y + r.height / 2 + 40, { steps: 4 });
    if (cancel) await find('#canvas').dispatchEvent('pointercancel', { pointerId: 1 });
    await page.mouse.up();
  };
  await drag(true);
  assert.deepEqual(await snapshot(), start);
  await drag(false);
  const edited = await snapshot();
  assert.notDeepEqual(edited.nodes, start.nodes);
  await tool('mode-connect');
  await node('A').click();
  await node('B').click();
  assert.match(await find('#toast').textContent(), /已還原/);
  assert.deepEqual(await snapshot(), edited);
  await tool('undo');
  assert.deepEqual(await snapshot(), start);
  await tool('redo');
  assert.deepEqual(await snapshot(), edited);
  console.log('PASS pointer cancellation, enclosed endpoints and single-entry undo/redo');
} finally {
  await browser?.close();
  await server.close();
}
