// Run from the repository root with playwright-core on NODE_PATH and Edge installed.
// Alternatively set AFO_BROWSER_EXECUTABLE to a compatible Chromium executable.
// Set AFO_BROWSER_ARTIFACT_PREFIX to write verification artifacts outside fixtures.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { chromium } = require("playwright-core");
const artifactPrefix = process.env.AFO_BROWSER_ARTIFACT_PREFIX || "fixtures/afo/group-a";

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
  const data = {diagramId:"AFO-Case5",algebra:"call >> event",model:{
    participants:[{id:"a",instanceId:"obj",typeId:"class",instanceName:"cart",typeName:"Basket"},{id:"b"}],
    interactions:{
      call:{type:"async",from:"a",to:"b",label:"notify",operationRefId:"op",arguments:["arg"]},
      event:{type:"signal",from:"a",to:"b",label:"notify",signalRefId:"sig",payload:["data"]},
    }
  }};
  await upload(data);
  for (const [i,sort] of ["asynchronous","signal"].entries()) {
    await root.locator(".uml-message .dsd-message-label").nth(i).dblclick();
    const dialog = page.getByRole("dialog",{name:/Edit Interaction/});
    assert.equal(await dialog.getByLabel(/UML Message Sort/).inputValue(),sort);
    // The integrated F1 editor exposes actuals directly in use scope.
    const common = dialog.locator(".ie-common summary");
    if (await common.count()) await common.click();
    await dialog.getByLabel(i ? /Payload, comma/ : /Arguments, comma/).fill(i ? "newData":"newArg");
    await dialog.getByRole("button",{name:/Save interaction/}).click();
  }
  await root.locator(".uml-message .dsd-message-label").first().click({button:"right"});
  await page.getByText("Add coregion",{exact:true}).click();
  const form = page.locator(".dsd-element-form:visible");
  await form.getByRole("checkbox").nth(0).check();
  await form.getByRole("checkbox").nth(1).check();
  await form.getByRole("button",{name:"Save"}).click();
  await root.locator("[data-coregion]").waitFor();
  const saved = await reopen(data.diagramId);
  assert.equal(saved.messages[0].operationRefId,"op");
  assert.deepEqual(saved.messages[0].arguments,["newArg"]);
  assert.equal(saved.messages[1].signalRefId,"sig");
  assert.deepEqual(saved.messages[1].payload,["newData"]);
  assert.equal(saved.meta.context.coregions.length,1);
  const download = page.waitForEvent("download");
  await button("Export SVG").click();
  const svg = await fs.readFile(await (await download).path(),"utf8");
  assert.match(svg,/data-coregion/);
  assert.match(svg,/cart : Basket/);
  assert.deepEqual(errors,[]);
  await fs.writeFile(artifactPrefix + ".svg",svg);
  await fs.writeFile(artifactPrefix + ".json",JSON.stringify(data,null,2));
  await page.screenshot({path:artifactPrefix + ".png"});
  console.log("PASS Case 5 editing, coregion, reopen, layout and SVG");
}

(async () => {
  const server = await (await import("vite")).createServer({ server: { host: "127.0.0.1" }, logLevel: "error" });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch(process.env.AFO_BROWSER_EXECUTABLE
      ? { executablePath: process.env.AFO_BROWSER_EXECUTABLE, headless: true }
      : { channel: "msedge" });
    console.log(browser.version());
    const page = await browser.newPage({ viewport: { width: 1680, height: 1120 } });
    await page.goto(server.resolvedUrls.local[0], { timeout: 150000 });
    await verify(page);
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
