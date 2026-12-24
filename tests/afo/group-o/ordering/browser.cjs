const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const os = require("node:os");

async function verify(page) {
  page.setDefaultTimeout(12000);
  page.on("pageerror", error => console.error(error));
  const button = name => page.getByRole("button", { name, exact: true });
  await page.getByText("Sequence Diagram", { exact: true }).first().click();
  const saved = button("Save to Browser");
  await saved.waitFor();
  await page.evaluate(async () => {
    const { example } = await import("/fixtures/afo/ordering/demo.js");
    const { computeInitialLayout } = await import("/src/sequence/layout/layoutEngine.js");
    const { saveLayout } = await import("/src/sequence/persistence/storage.js");
    saveLayout(computeInitialLayout(example()));
  });
  async function reopen() {
    await saved.locator("xpath=following-sibling::button[1]").click();
    await page.locator(".saved-items-list li").filter({ hasText: "orders" }).locator("button").first().click();
    await button("Fit to View").click();
  }
  await reopen();
  const order = page.locator(".dsd-ordering path").first();
  async function pickOrder() {
    const point = await order.evaluate(el => {
      const p = el.getPointAtLength(el.getTotalLength() * 0.35).matrixTransform(el.getScreenCTM());
      return { x: p.x, y: p.y };
    });
    await page.mouse.click(point.x, point.y);
  }
  const dialog = page.locator(".dsd-editor-root dialog[open]");
  const select = (i, index) => dialog.locator("select").nth(i).selectOption({ index });
  const apply = async () => {
    await dialog.getByText("Apply").click();
    if (await dialog.isVisible()) throw Error(await dialog.innerText());
  };
  await pickOrder();
  await select(0, 1);
  await select(1, 3);
  await apply();
  await page.locator(".dsd-gate rect").last().click();
  await select(0, 1);
  await select(2, 5);
  await apply();
  await saved.click();
  await reopen();
  const records = await page.evaluate(async () => {
    const { example } = await import("/fixtures/afo/ordering/demo.js");
    const { regenerate } = await import("/src/sequence/features/ordering/index.js");
    const { computeInitialLayout } = await import("/src/sequence/layout/layoutEngine.js");
    const { loadLayout } = await import("/src/sequence/persistence/storage.js");
    return computeInitialLayout(regenerate(example(), loadLayout("orders"))).meta.afo.records;
  });
  assert.deepEqual(records[2].targets.map(t => [t.id, t.end]), [["first", "receive"], ["middle", "receive"]]);
  assert.equal(records[4].scope.id, "right");
  assert.equal(records[4].targets[0].id, "first");
  assert.equal(records[4].targets[1].id, "in");
  await page.locator(".dsd-editor-root").first().screenshot({ path: path.join(os.tmpdir(), "O1.png") });
  const download = page.waitForEvent("download");
  await button("Export SVG").click();
  await (await download).saveAs(path.join(os.tmpdir(), "O1.svg"));
  assert.match(require("node:fs").readFileSync(path.join(os.tmpdir(), "O1.svg"), "utf8"), /dsd-ordering/);
  await pickOrder();
  await dialog.getByText("Delete").click();
  assert.equal(await page.locator(".dsd-ordering").count(), 0);
  await button("+ Ordering").click();
  await apply();
  await button("+ Gate").click();
  await select(0, 2);
  await apply();
  assert.equal(await page.locator(".dsd-gate").count(), 3);
  await page.locator(".dsd-gate rect").last().click();
  await dialog.getByText("Delete").click();
  assert.equal(await page.locator(".dsd-gate").count(), 2);
  console.log("O1 browser PASS");
}

(async () => {
  const { createServer } = await import("vite");
  const server = await createServer({ server: { host: "127.0.0.1" }, logLevel: "error" });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
    await page.goto(server.resolvedUrls.local[0]);
    await verify(page);
  } finally {
    await browser?.close();
    await server.close();
  }
})();
