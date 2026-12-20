const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 960 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
  await page.goto("http://127.0.0.1:5193/tests/afo/group-o/timing/demo.html");
  const field = name => page.locator("form [name=" + name + "]");
  const item = kind => page.locator('[data-timing="' + kind + '"] text').first();
  const save = () => page.getByRole("button", { name: "Save", exact: true }).click();
  await item("timeObservation").click();
  assert.equal(await field("title").inputValue(), "t0");
  await field("title").fill("origin");
  await field("start").selectOption({ index: 2 });
  await save();
  await item("timeConstraint").click();
  await field("expression").fill("origin + 3");
  await save();
  await item("durationObservation").click();
  await field("title").fill("latency");
  await save();
  await item("durationConstraint").click();
  await field("upper").fill("19");
  await field("unit").fill("min");
  await field("finish").selectOption({ index: 5 });
  await save();
  await page.reload();
  for (let i = 0; i < 2; i++) {
    await item("durationConstraint").click();
    assert.equal(await field("upper").inputValue(), "19");
    assert.equal(await field("unit").inputValue(), "min");
    assert.equal(await field("finish").evaluate(el => el.selectedIndex), 5);
    assert.match(await item("timeConstraint").textContent(), /origin \+ 3/);
    assert.match(await item("durationConstraint").textContent(), /latency/);
    assert.equal(await item("timeObservation").textContent(), "origin");
    if (!i) await Promise.all([page.waitForEvent("load"), page.click("#regenerate")]);
  }
  await field("selection").selectOption("");
  await field("kind").selectOption("timeObservation");
  await field("start").selectOption({ index: 1 });
  await field("title").fill("manual");
  await save();
  assert.equal(await page.locator("[data-timing]").count(), 5);
  await page.getByRole("button", { name: "Delete" }).click();
  assert.equal(await page.locator("[data-timing]").count(), 4);
  const svg = await page.evaluate(() => window.exportTiming());
  assert.match(svg, /19.*min/);
  if (process.env.O2_EVIDENCE) {
    const path = require("node:path");
    require("node:fs").writeFileSync(path.join(process.env.O2_EVIDENCE, "timing.svg"), svg);
    await page.screenshot({ path: path.join(process.env.O2_EVIDENCE, "timing.png") });
  }
  assert.deepEqual(errors, []);
  console.log("PASS", browser.version());
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try { await run(browser); } finally { await browser.close(); }
})();
