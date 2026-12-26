import fs from 'node:fs';
// Run npm run dev, then node tests/browser/iod.mjs [Vite URL] with Chrome and playwright-core installed.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright-core');
import assert from 'node:assert/strict';
const b = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 920 } });
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await p.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await p.getByRole('tab', { name: /Interaction Overview/ }).click();
  const q = (s) => p.locator('.iod ' + s);
  const btn = (name) =>
    p.locator('.iod').getByRole('button', { name, exact: true }).click();
  const inspector = p.locator('.process-inspector:has(#process-target-select)');
  await inspector.locator('summary').first().click();
  await inspector.locator('textarea').first().fill('ref Verify >> ref Pay');
  if (!(await inspector.locator('textarea').nth(1).isVisible()))
    await inspector.locator('summary').last().click();
  await inspector.locator('select#process-target-select').selectOption('IOD');
  const context = {
    participants: ['A', 'B'].map((id) => ({ id, label: id })),
    interactions: {
      i1: { from: 'A', to: 'B', type: 'sync', label: 'verify()' },
      i2: { from: 'B', to: 'A', type: 'reply', label: 'paid' },
    },
  };
  await inspector
    .locator('textarea')
    .nth(1)
    .fill(
      JSON.stringify({
        definitions: {
          Verify: { kind: 'SD', source: 'i1 . C', context },
          Pay: { kind: 'SD', source: 'i2 . C', context },
        },
      }),
    );
  await inspector.getByText('Generate preview', { exact: true }).click();
  await q('[data-node="n3"]').waitFor({ state: 'attached' });
  assert.equal(await q('[data-node]').count(), 4);
  await inspector.locator('summary').first().click();
  await btn('Fit to View');
  const first = q('[data-node="n1"]');
  const position = await first.getAttribute('transform');
  await first.dblclick();
  await q('.dsd-editor-root svg').first().waitFor();
  await btn('Cancel');
  assert.equal(await q('[data-node]').count(), 4);
  assert.equal(await first.getAttribute('transform'), position);
  await btn('Undo');
  assert.equal(await q('[data-node]').count(), 0);
  await btn('Redo');
  assert.equal(await q('[data-node]').count(), 4);
  console.log('SHARED IOD PREVIEW AND RETURN PASS');
  await btn('Process Algebra');
  for (let i = 1; i <= 9; i++) {
    await q('.iod-pa select').selectOption({ index: i });
    await btn('Display as Interaction Overview Diagram');
    console.log(
      i,
      await q('[data-node]').count(),
      await q('footer').innerText(),
    );
    if (i <= 6) {
      assert.equal(await q('.iod-pa').count(), 0);
      await btn('Process Algebra');
    } else assert.equal(await q('[role=alert]').count(), 1);
  }
  await q('.iod-pa select').selectOption({ index: 4 });
  await btn('Display as Interaction Overview Diagram');

  await q('[data-node="n1"]').click();
  await btn('Expand');
  await btn('Auto Layout');
  assert.equal(await q('[data-node] svg').count(), 2);
  await btn('Collapse');
  await q('[data-node="n2"]').dblclick();
  await q('.dsd-editor-root svg').first().waitFor();
  await btn('Apply & return to IOD');
  await btn('Undo');
  await btn('Redo');
  await btn('Fit to View');
  const download = async (name) => {
    const job = p.waitForEvent('download');
    await btn(name);
    return (await job).path();
  };

  const json = async () =>
    JSON.parse(fs.readFileSync(await download('Save JSON'), 'utf8'));
  const drag = async (loc, dx, dy) => {
    const r = await loc.boundingBox();
    const x = r.x + r.width / 2,
      y = r.y + r.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 6 });
    await p.mouse.up();
  };
  const before = await json();
  await drag(q('[data-node="n2"]'), 45, 8);
  await drag(q('[data-node="n2"] [data-editor] rect').last(), 20, 10);
  await q('[data-flow="f0"] polyline').last().click();
  await drag(q('[data-flow="f0"] circle'), -40, 14);
  const after = await json();
  assert.notEqual(before.nodes[2].x, after.nodes[2].x);
  assert.ok(after.nodes[2].width > 384);
  assert.ok(after.flows[0].via.length);
  assert.equal(after.stale, false);
  await q('input').filter({ visible: true }).nth(1).fill('confirmed');
  assert.equal((await json()).stale, true);
  const file = await download('Save JSON'),
    saved = JSON.parse(fs.readFileSync(file));
  await btn('New IOD');
  await p.locator('input[aria-label="Open File (Smart)"]').setInputFiles(file);
  await q('[data-node="n2"]').waitFor();
  assert.deepEqual(await json(), saved);
  const svg = fs.readFileSync(await download('Export SVG'), 'utf8');
  assert.ok(svg.includes('confirmed') && svg.includes('submitOrder'));
  const project = p.waitForEvent('download');
  await p.getByRole('button', { name: 'Save Project' }).click();
  const projectFile = await (await project).path();
  await btn('New IOD');
  p.once('dialog', (d) => d.accept());
  await p
    .locator('input[aria-label="Open File (Smart)"]')
    .setInputFiles(projectFile);
  await q('[data-node="n2"]').waitFor();
  assert.deepEqual(await json(), saved);
  console.log('DRAG RESIZE ROUTE STALE JSON SVG PROJECT PASS');
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
