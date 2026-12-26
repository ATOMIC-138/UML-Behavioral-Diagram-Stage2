// Build the production app first. Run with Node and playwright-core using installed Chrome.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1600, height: 990 } });
  page.setDefaultTimeout(7000);
  page.on('dialog', dialog => dialog.accept());
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await page.waitForFunction(() => document.querySelector('#sample-select')?.options.length > 1);
  await page.getByRole('tab', { name: /^Activity Diagram/ }).click();

  const find = selector => page.locator('.activity-workspace ' + selector);
  const tool = action => find('[data-action="' + action + '"]').click();
  const point = (x, y) => find('#canvas .hits').evaluate((el, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(el.getScreenCTM());
    return [p.x, p.y];
  }, [x, y]);
  const drag = async (from, to) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 3 });
    await page.mouse.up();
  };
  const snapshot = async () => {
    await tool('save');
    return page.evaluate(() => JSON.parse(localStorage.getItem('adle:doc:' + localStorage.getItem('adle:last'))));
  };
  const doc = {
    lanes: [{ id: 'l', name: 'Lane', width: 500, order: 0 }],
    nodes: [{ id: 'a', x: 100, y: 180 }, { id: 'b', x: 180, y: 233 }]
      .map(n => ({ ...n, lane: 'l', type: 'action', width: 72, height: 40, label: n.id })),
    edges: [{
      id: 'e', from: 'a', to: 'b', kind: 'control', manual: true,
      sourcePort: { side: 'bottom', ratio: 0.5 }, targetPort: { side: 'top', ratio: 0.5 },
      waypoints: [{ x: 136, y: 226 }, { x: 216, y: 226 }],
    }],
  };
  await find('#file-input').setInputFiles({
    name: 'short.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)),
  });
  await find('.node-hit[data-id="a"]').waitFor();
  await tool('fit');

  // A completed drag followed by Undo and another drag is not a double click.
  await page.evaluate(() => {
    window.downTimes = [];
    document.addEventListener('pointerdown', e => window.downTimes.push(e.timeStamp));
  });
  const from = await point(136, 200);
  // Undo restores the model synchronously and queues a frame for the SVG hit layer.
  const restored = () => page.waitForFunction(([x, y]) =>
    document.elementFromPoint(x, y)?.closest('.node-hit')?.dataset.id === 'a', from);
  const first = await point(180, 175);
  const second = await point(236, 166);
  await drag(from, first);
  await page.keyboard.press('Control+z');
  await restored();
  await drag(from, second);
  const times = await page.evaluate(() => window.downTimes);
  assert.ok(times[1] - times[0] < 380, 'test must exercise the double-click window');
  const moved = (await snapshot()).nodes.find(n => n.id === 'a');
  assert.ok(Math.abs(moved.x - 200) < 2 && Math.abs(moved.y - 146) < 2);
  await tool('undo');
  await restored();
  await page.mouse.dblclick(...from);
  await page.waitForFunction(() => document.activeElement?.dataset.field === 'label');

  await page.mouse.click(...await point(176, 226));
  for (const [index, x, y] of [[0, 136, 223], [2, 216, 229.5]]) {
    const handle = find('.seg-handle[data-id="e"][data-index="' + index + '"]');
    await handle.waitFor();
    await drag(await point(x, y), await point(x + 24, y));
    const edge = (await snapshot()).edges.find(e => e.id === 'e');
    assert.ok(edge.manual && edge.waypoints.some((p, i, pts) =>
      i && Math.abs(p.x - x - 24) <= 1 && pts[i - 1].x === p.x && pts[i - 1].y !== p.y));
    await tool('undo');
  }
  console.log('PASS rapid drag after Undo, double click, 6 and 7 unit terminal handles');
} finally {
  await browser?.close();
  await server.close();
}
