const assert = require('node:assert/strict');

// Fixture expectations are independent of the migration implementation.
const defaults = {
  SD: 'occ1 occ2 occ3 occ4 occ5 occ6',
  AD: 'A1 A2 A3 A4 A5 A6 A7',
  SMD: 'motion-done calibration-done monitor-stop',
};
const sites = {
  Orders: defaults,
  changed: { ...defaults, AD: 'browse place receive backorder notify confirm invoice pay record pick pack ship getparcel close' },
  Presentation: { ...defaults, SD: 'm1 m2 m3 m4', AD: 'A1 A2 A3 A4 A5' },
  Final: { ...defaults, SD: 'm1 m2 m3 m4 m5', SMD: 'fail poll last persist shutdown-request' },
};

async function checkMigration(server, fixture, before, after) {
  if (before.sharedLibraries?.exchange !== undefined) {
    assert.deepEqual(after, before);
    return;
  }
  const {readLibrary, libraryIssues} = await server.ssrLoadModule('/src/shared/libraries/model.ts');
  const exchange = readLibrary(after.sharedLibraries?.exchange);
  assert.deepEqual(libraryIssues(exchange), []);
  const expected = Object.entries(sites[fixture]).flatMap(([diagram, ids]) =>
    ids.split(' ').map(id => diagram + '/' + id));
  const actual = exchange.usages.map(usage => {
    assert.equal(usage.sites.length, 1);
    const [site] = usage.sites;
    assert.equal(site.legacy, true);
    return site.diagram + '/' + site.element;
  });
  assert.deepEqual(actual.sort(), expected.sort());
  // Only the validated exchange may be added. Preserve all existing catalogs,
  // drawings, cameras, views, revisions and parked work exactly.
  assert.deepEqual(after, {
    ...before, sharedLibraries: { ...before.sharedLibraries, exchange },
  });
  console.log('PASS first migration', fixture, actual.length, 'legacy sites');
}

// Match the saved drawing area, not a particular browser's toolbar height.
// Reload at the target size so that exact camera equality remains mandatory.
async function matchFixtureCanvas(page, selector, camera, reload) {
  const canvas = page.locator(selector).first();
  const measure = () => canvas.evaluate(el => {
    const {width, height} = el.getBoundingClientRect();
    return {width, height};
  });
  const actual = await measure();
  const target = camera.canvas;
  if (actual.width === target.width && actual.height === target.height) return;
  const viewport = page.viewportSize();
  await page.setViewportSize({
    width: viewport.width + Math.round(target.width - actual.width),
    height: viewport.height + Math.round(target.height - actual.height),
  });
  await reload();
  assert.deepEqual(await measure(), target);
  console.log('PASS matched fixture canvas', actual, target);
}

module.exports = { checkMigration, matchFixtureCanvas };
