// Run with playwright-core on NODE_PATH and Edge, or AFO_BROWSER_EXECUTABLE.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { chromium } = require("playwright-core");
const prefix = process.env.AFO_BROWSER_ARTIFACT_PREFIX || "fixtures/afo/afo-cross-dense";
(async () => {
  const server = await (await import("vite")).createServer({server:{host:"127.0.0.1"},logLevel:"error"});
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch(process.env.AFO_BROWSER_EXECUTABLE
      ? {executablePath:process.env.AFO_BROWSER_EXECUTABLE,headless:true}
      : {channel:"msedge",headless:true});
    const page = await browser.newPage({viewport:{width:1680,height:1120}});
    const errors=[];
    page.on("pageerror", e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto(server.resolvedUrls.local[0],{timeout:120000});
    await page.getByText("Sequence Diagram",{exact:true}).first().click({timeout:90000});
    const root=page.locator(".sequence-workspace");
    const button=name=>root.getByRole("button",{name,exact:true});
    const input=await page.evaluate(async()=> (await import("/fixtures/afo/crossGroup.js")).crossGroup());
    await root.locator("input[type=file]").setInputFiles({name:"afo-cross-dense.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(input))});
    await root.getByText(input.diagramId,{exact:true}).first().waitFor();
    await button("Fit to View").click();
    const clock=root.locator('[data-timing="timeObservation"] text');
    await clock.click();
    const panel=root.locator(".sequence-timing form");
    await panel.locator('[name="title"]').fill("AFO time");
    await panel.getByText("Save",{exact:true}).click();
    assert.equal(await clock.textContent(),"AFO time");
    await root.locator('circle[aria-label="inner finish"]').click();
    await root.locator('[data-action="finish"]').click();
    await root.locator('circle[data-afo-target*="message"]').nth(4).click();
    assert.equal(await root.locator(".activation-bar").count(),3);
    const save=button("Save to Browser");
    await save.click();
    await save.locator("xpath=following-sibling::button[1]").click();
    await page.locator(".saved-items-list li").filter({hasText:input.diagramId}).locator("button").first().click();
    await button("Auto Layout").click();
    await button("Fit to View").click();
    await save.click();
    const saved=await page.evaluate(async id=>(await import("/src/sequence/persistence/storage.js")).loadLayout(id), input.diagramId);
    assert.equal(saved.meta.afo.records.find(r=>r.id==="t").name,"AFO time");
    assert.equal(saved.meta.afo.records.find(r=>r.id==="inner").targets[2].end,"send");
    assert.deepEqual(saved.messages.map(m=>m.id),input.messages.map(m=>m.id));
    assert.equal(saved.meta.context.coregions[0].id,"unordered");
    assert.equal(await root.locator(".dsd-nested-interaction").count(),2);
    const download=page.waitForEvent("download");
    await button("Export SVG").click();
    const svg=await fs.readFile(await (await download).path(),"utf8");
    for(const token of ["AFO time","data-coregion","data-timing","data-notation","dsd-gate","dsd-ordering","activation-bar","dsd-nested-interaction"]) assert.ok(svg.includes(token),token);
    assert.doesNotMatch(svg,/NaN|undefined|data-afo-target/);
    assert.deepEqual(errors,[]);
    await fs.writeFile(prefix+".svg",svg);
    await page.screenshot({path:prefix+".png"});
    console.log(browser.version(),"PASS actual F3 + O2 edit, A Coregion, save/reopen, regenerate, SVG");
  } finally { await browser?.close(); await server.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
