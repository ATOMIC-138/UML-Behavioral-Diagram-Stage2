// Run from the repository root with playwright-core on NODE_PATH and Edge installed.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { chromium } = require("playwright-core");

async function verify(page) {
  const errors = [];
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  page.setDefaultTimeout(10000);
  const tab = name => page.getByText(name + " Diagram", { exact: true }).first().click({ timeout: 90000 });
  await tab("Sequence");
  const root = page.locator(".sequence-workspace");
  const button = name => root.getByRole("button", { name, exact: true });
  const fit = () => button("Fit to View").click();
  const upload = async data => {
    await root.locator("input[type=file]").setInputFiles({
      name: data.diagramId + ".json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data))
    });
    await root.getByText(data.diagramId, { exact: true }).first().waitFor();
    await fit();
  };
  const read = id => page.evaluate(async id =>
    (await import("/src/sequence/persistence/storage.js")).loadLayout(id), id);
  async function reopen(id) {
    const save = button("Save to Browser");
    await save.click();
    await save.locator("xpath=following-sibling::button[1]").click();
    await page.locator(".saved-items-list li").filter({ hasText: id }).locator("button").first().click();
    await button("Auto Layout").click();
    await fit();
    await save.click();
    return read(id);
  }
  const bars = root.locator(".activation-bar");
  const events = root.locator('circle[data-afo-target*="message"]');
  const action = name => root.locator('[data-action="' + name + '"]').click();
  const nested = root.locator(".dsd-nested-interaction");
  const refs = root.locator(".dsd-reference");
  const bind = async (index, buyer) => {
    await refs.nth(index).locator(".dsd-reference-handle text").last().dblclick();
    await root.getByLabel(/Lifelines \(child/).fill(JSON.stringify({ buyer }));
    await button("Update Ref").click();
  };
  async function mode(name) {
    const box = await refs.first().locator(".dsd-reference-rect").boundingBox();
    await page.mouse.click(box.x + box.width, box.y + box.height / 2, { button: "right" });
    await page.getByText(name, { exact: true }).last().click();
  }
  const legacy = await page.evaluate(async () => {
    const { native } = await import("/fixtures/afo/occurrences/native.js");
    const { computeInitialLayout } = await import("/src/sequence/layout/layoutEngine.js");
    const { diagramId, lifelines, messages } = native();
    return computeInitialLayout({ diagramId, lifelines, messages, fragments: [] });
  });
  assert.ok(!legacy.meta?.afo);
  await upload(legacy);
  await action("add");
  await events.nth(3).click();
  await events.nth(5).click();
  assert.equal(await bars.count(), 1);
  await root.locator('circle[data-afo-target*="execution"]').first().click();
  await action("remove");
  assert.equal(await bars.count(), 0);
  console.log("Legacy SD creation and deletion passed");

  const input = await page.evaluate(async () => (await import("/fixtures/afo/groupF.js")).case3());
  await upload(input);
  const ids = await refs.evaluateAll(nodes => nodes.map(n => n.dataset.id));
  await bind(0, "Client");
  await bind(1, "Server");
  await mode("Collapse");
  await mode("Expand");
  await bind(0, "Backup");
  await mode("Collapse");
  const saved = await reopen(input.diagramId);
  assert.deepEqual(saved.references.map(r => r.id), ids);
  assert.deepEqual(saved.references.map(r => r.participantBindings.buyer), ["Backup", "Server"]);
  assert.equal(await nested.count(), 1);
  await mode("Expand");
  assert.equal(await nested.count(), 2);
  console.log("Case 3 passed");

  const raw = await page.evaluate(async () => (await import("/fixtures/afo/groupF.js")).combined());
  await upload(raw);
  await button("Edit SD Frame").click();
  const frame = page.getByRole("dialog", { name: "Edit SD frame" });
  await frame.getByLabel("Interaction name").fill("Checkout reviewed");
  await frame.getByRole("button", { name: "Save SD frame" }).click();
  await root.locator('.uml-message[data-id="' + raw.messages[0].id + '"] .dsd-message-label').first().dblclick();
  const dialog = page.getByRole("dialog", { name: /Edit Interaction/ });
  await dialog.getByLabel("Actual arguments").fill("discount");
  await dialog.getByRole("button", { name: /Save interaction/ }).click();
  await bind(0, "Backup");
  assert.equal(await events.count(), 8);
  await root.locator('circle[aria-label="inner finish"]').click();
  await action("finish");
  await events.nth(4).click();
  const header = id => root.locator('.dsd-lifeline[data-id="' + id + '"] .dsd-lifeline-header').first();
  const server = await header("Server").boundingBox();
  const backup = await header("Backup").boundingBox();
  const x = server.x + server.width / 2, y = server.y + server.height / 2;
  const reach = backup.x + backup.width / 2;
  const oldX = await events.nth(1).getAttribute("cx");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(reach + Math.sign(reach - x) * 125, y, { steps: 8 });
  await page.mouse.up();
  assert.notEqual(await events.nth(1).getAttribute("cx"), oldX);
  assert.equal(await bars.count(), 3);
  console.log("Lifeline drag and remeasurement passed");
  for (const name of ["Activity", "State Machine", "Sequence"]) await tab(name);
  assert.equal(await root.locator("[data-action=add]").count(), 1);
  await root.locator('circle[aria-label="inner finish"]').click();
  assert.ok(await root.locator('[data-action="remove"]').isEnabled());
  const result = await reopen(raw.diagramId);
  assert.ok(await root.locator('[data-action="remove"]').isDisabled());
  assert.equal(result.title, "Checkout reviewed");
  assert.equal(result.references[0].participantBindings.buyer, "Backup");
  assert.deepEqual(result.references[1].returns, { receipt: "second" });
  const records = result.meta.afo.records;
  assert.deepEqual(records.find(r => r.kind === "messageProperties").overrides.arguments, ["discount"]);
  assert.equal(records.find(r => r.id === "inner").targets[2].end, "send");
  assert.equal(await bars.count(), 3);
  const download = page.waitForEvent("download");
  await button("Export SVG").click();
  const svg = await fs.readFile(await (await download).path(), "utf8");
  for (const text of ["Checkout reviewed", "Money", "discount", "receipt", "valid"]) assert.ok(svg.includes(text), text);
  assert.equal(svg.match(/activation-bar/g)?.length, 3);
  assert.equal(svg.match(/dsd-nested-interaction/g)?.length, 2);
  assert.doesNotMatch(svg, /NaN|undefined|data-afo-target/);
  assert.deepEqual(errors, []);
  await fs.writeFile("fixtures/afo/group-f.svg", svg);
  await page.screenshot({ path: "fixtures/afo/group-f.png" });
  console.log("Combined editing, switching, reopen, regeneration and export passed");
}

(async () => {
  const server = await (await import("vite")).createServer({ server: { host: "127.0.0.1" }, logLevel: "error" });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: "msedge" });
    console.log(browser.version());
    const page = await browser.newPage({ viewport: { width: 1680, height: 1120 } });
    await page.goto(server.resolvedUrls.local[0], { timeout: 150000 });
    await verify(page);
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
