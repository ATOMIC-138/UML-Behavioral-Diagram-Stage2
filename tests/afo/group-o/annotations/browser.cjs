// Run against a local npm run dev server, with playwright-core on NODE_PATH.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

async function main() {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 980 } });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(process.env.O3_URL || "http://127.0.0.1:5173/");
    await page.getByText("Sequence Diagram", { exact: true }).first().click();
    const root = page.locator(".sequence-workspace");
    const button = name => root.getByRole("button", { name, exact: true }).click();
    const input = await page.evaluate(async () => {
      const { example } = await import("/fixtures/afo/annotations/input.js");
      const { project } = await import("/src/sequence/contracts/foundation.js");
      const { raw, annotations } = example();
      return project(raw, { annotations });
    });
    await root.locator('input[type=file]').setInputFiles({
      name: "annotations.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(input)),
    });
    const shape = kind => root.locator('[data-notation="' + kind + '"]');
    await shape("stateInvariant").waitFor();
    await button("Fit to View");
    const dialog = page.locator("dialog[open]");
    const apply = async () => {
      await dialog.getByText("Apply", { exact: true }).click();
      if (await dialog.isVisible()) throw Error(await dialog.innerText());
    };
    for (const [kind, value] of [["stateInvariant", "active"], ["continuation", "join"],
      ["constraint", "count <= 4"], ["noteAttachment", "Updated note"]]) {
      await shape(kind).dblclick();
      await dialog.locator("input,textarea").first().fill(value);
      if (kind === "noteAttachment") {
        await dialog.locator("select").last().selectOption({ label: "message · occ3 · receive" });
      }
      await apply();
      console.log("Edited", kind);
    }
    const note = shape("noteAttachment");
    const start = await note.boundingBox();
    await page.mouse.move(start.x + 10, start.y + 10);
    await page.mouse.down();
    await page.mouse.move(start.x + 60, start.y + 55, { steps: 5 });
    await page.mouse.up();
    assert.ok((await note.boundingBox()).x > start.x + 35);
    await button("Save to Browser");
    await button("開啟瀏覽器存檔");
    await button("開啟");
    await button("Auto Layout");
    await button("Fit to View");
    assert.equal(await note.textContent(), "Updated note");
    await shape("constraint").dblclick();
    assert.equal(await dialog.locator("input").first().inputValue(), "count <= 4");
    await dialog.getByText("Cancel").click();
    const download = page.waitForEvent("download");
    await button("Export SVG");
    const svg = await fs.readFile(await (await download).path(), "utf8");
    for (const phrase of ["Updated note", "active", "join", "attempt limit", "occ3"]) assert.ok(svg.includes(phrase));
    if (process.env.O3_SCREENSHOT) await page.screenshot({ path: process.env.O3_SCREENSHOT });
    await note.dblclick();
    await dialog.getByText("Delete").click();
    assert.equal(await note.count(), 0);
    await button("+ Annotation");
    await dialog.locator("textarea").fill("Manual");
    await apply();
    assert.equal(await note.textContent(), "Manual");
    for (const kind of ["stateInvariant", "continuation", "constraint"]) {
      await button("+ Annotation");
      await dialog.locator("select").first().selectOption(kind);
      await dialog.locator("input").first().fill("manual " + kind);
      if (kind !== "stateInvariant") {
        await dialog.locator("select").nth(2).selectOption([{ index: 0 }, { index: 1 }]);
      }
      await apply();
      assert.equal(await shape(kind).count(), 2);
    }
    await button("Auto Layout");
    for (const kind of ["stateInvariant", "continuation", "constraint"]) {
      assert.equal(await shape(kind).count(), 2);
    }
    assert.deepEqual(errors, []);
    console.log("Drag, reconnect, save, reopen, regenerate, SVG, delete and create passed");
  } finally {
    await browser.close();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
