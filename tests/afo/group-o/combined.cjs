// From repository root, with playwright-core on NODE_PATH and Edge installed.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

async function main() {
  const { createServer } = await import("vite");
  const server = await createServer({ server: { host: "127.0.0.1", port: 5197, strictPort: true } });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const page = await browser.newPage({ viewport: { width: 1720, height: 1100 } });
    const errors = [];
    page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
    page.setDefaultTimeout(9000);
    await page.goto(server.resolvedUrls.local[0], { timeout: 90000 });
    const tab = name => page.getByText(name + " Diagram", { exact: true }).first().click();
    await tab("Sequence");
    const root = page.locator(".sequence-workspace");
    const button = name => root.getByRole("button", { name, exact: true });
    const panel = root.locator(".sequence-timing form");
    const clock = root.locator('[data-timing="timeObservation"] text');
    const dialog = page.locator("dialog[open]");
    const apply = async () => {
      await dialog.getByText("Apply", { exact: true }).click();
      if (await dialog.isVisible()) throw Error(await dialog.innerText());
    };
    await panel.waitFor();
    const upload = data => root.locator("input[type=file]").setInputFiles({
      name: data.diagramId + ".json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data))
    });
    const legacy = await page.evaluate(async () => (await import("/fixtures/afo/timing/input.js")).nativeInput());
    assert.ok(!legacy.meta?.afo);
    await upload(legacy);
    await root.getByText("clock", { exact: true }).first().waitFor();
    const field = name => panel.locator('[name="' + name + '"]');
    for (const kind of ["timeObservation", "timeConstraint", "durationObservation", "durationConstraint"]) {
      await field("kind").selectOption(kind);
      await field("start").selectOption({ index: 1 });
      if (kind.startsWith("duration")) await field("finish").selectOption({ index: 6 });
      if (kind.endsWith("Observation")) await field("title").fill("trial");
      else {
        await field("upper").fill("20");
        await field("unit").fill("ms");
      }
      await panel.getByText("Save", { exact: true }).click();
      const row = root.locator('[data-timing="' + kind + '"]');
      await row.waitFor();
      await field("start").selectOption({ index: 2 });
      await panel.getByText("Save", { exact: true }).click();
      assert.equal(await field("start").evaluate(el => el.selectedIndex), 2);
      await panel.getByText("Delete", { exact: true }).click();
      await row.waitFor({ state: "detached" });
    }
    console.log("Legacy SD and four timing create/reconnect/delete cycles passed");
    const input = await page.evaluate(async () => (await import("/fixtures/afo/combined.js")).combined());
    await upload(input);
    await clock.waitFor();
    await button("Fit to View").click();
    await clock.click();
    assert.equal(await dialog.count(), 0);
    await panel.locator('[name="title"]').fill("sentTime");
    await panel.getByText("Save", { exact: true }).click();
    assert.equal(await clock.textContent(), "sentTime");
    console.log("Timing edited");
    await root.locator(".dsd-gate rect").last().click();
    await dialog.locator("select").nth(2).selectOption({ index: 5 });
    await apply();
    console.log("Gate reattached");
    await root.locator('[data-notation="stateInvariant"]').dblclick();
    await dialog.locator("input").first().fill("active");
    await apply();
    const saved = button("Save to Browser");
    await saved.click();
    await saved.locator("xpath=following-sibling::button[1]").click();
    await page.locator(".saved-items-list li").filter({ hasText: "group-o-dense" }).locator("button").first().click();
    await button("Auto Layout").click();
    for (const name of ["Activity", "State Machine", "Sequence"]) await tab(name);
    await button("Fit to View").click();
    assert.equal(await panel.count(), 1);
    assert.equal(await clock.textContent(), "sentTime");
    const records = await page.evaluate(async () =>
      (await import("/src/sequence/persistence/storage.js")).loadLayout("group-o-dense").meta.afo.records);
    assert.equal(records.find(r => r.id === "out").scope.id, "right");
    assert.equal(records.find(r => r.id === "ready").condition, "active");
    assert.equal(records.find(r => r.id === "t").name, "sentTime");
    assert.equal(records.length, input.meta.afo.records.length);
    const download = page.waitForEvent("download");
    await button("Export SVG").click();
    const svg = await fs.readFile(await (await download).path(), "utf8");
    for (const phrase of ["sentTime", "active", "dsd-ordering", "attempt limit", "Check response", "retry"])
      assert.ok(svg.includes(phrase), phrase);
    assert.equal(svg.match(/dsd-gate/g)?.length, 2);
    assert.equal(svg.match(/data-timing=/g)?.length, 4);
    assert.equal(svg.match(/dsd-nested-interaction/g)?.length, 2);
    assert.doesNotMatch(svg, /NaN|undefined/);
    assert.deepEqual(errors, []);
    await fs.writeFile("fixtures/afo/group-o.svg", svg);
    await page.screenshot({ path: "fixtures/afo/group-o.png" });
    console.log(browser.version(), "PASS save/reopen, layout, switching and export");
  } finally {
    await browser?.close();
    await server.close();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
