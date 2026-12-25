const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require('playwright-core');
(async () => {
  const server=await (await import('vite')).createServer({server:{host:'127.0.0.1'},logLevel:'error'});
  let browser;
  try {
    await server.listen();
    browser=await chromium.launch(process.env.AFO_BROWSER_EXECUTABLE ? {executablePath:process.env.AFO_BROWSER_EXECUTABLE,headless:true}:{channel:'msedge',headless:true});
    const page=await browser.newPage({viewport:{width:1680,height:1120}});
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.goto(server.resolvedUrls.local[0],{timeout:120000});
    await page.getByRole('tab',{name:/^Interaction Overview Diagram/}).click();
    const root=page.locator('.workspace-slot:not([hidden])');
    const button=name=>root.getByRole('button',{name,exact:true});
    const raw=await page.evaluate(async()=> (await import('/fixtures/afo/crossGroup.js')).crossGroup());
    const open=(name,value)=>page.locator('input[aria-label="Open File (Smart)"]').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
    const save=async name=>{const [download]=await Promise.all([page.waitForEvent('download'),button(name).click()]);return JSON.parse(await fs.readFile(await download.path(),'utf8'));};
    const doc={format:'interaction-overview-diagram',version:1,nodes:[{id:'first',kind:'Inline SD',x:300,y:250,label:'First'},{id:'second',kind:'Inline SD',x:700,y:250,label:'Second'}],flows:[]};
    await open('inline-iod.json',doc);
    const node=name=>root.getByRole('img',{name}).or(root.locator('svg[aria-label="Interaction Overview canvas"] g').filter({has:root.locator('title').filter({hasText:name})})).first();
    // Select the first node and use the same raw fixture as standalone.
    await root.locator('svg[aria-label="Interaction Overview canvas"] text').filter({hasText:'First'}).click();
    await root.locator('input[aria-label="Import Inline SD"]').setInputFiles({name:'dense.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});
    await button('Edit Inline SD').click();
    const embedded=root.locator('.iod-inline-editor .sequence-workspace');
    await embedded.getByRole('button',{name:'Fit to View',exact:true}).click();
    const clock=embedded.locator('[data-timing="timeObservation"] text');
    await clock.click();
    await embedded.locator('.sequence-timing form [name=title]').fill('Inline time');
    await embedded.locator('.sequence-timing form').getByText('Save',{exact:true}).click();
    assert.equal(await clock.textContent(),'Inline time');
    await embedded.getByRole('button',{name:'Auto Layout',exact:true}).click();
    assert.equal(await clock.textContent(),'Inline time');
    await page.screenshot({path:(process.env.AFO_BROWSER_ARTIFACT_PREFIX||'fixtures/afo/inline')+'.png'});
    await button('Return to IOD').click();
    const saved=await save('Save JSON');
    assert.equal(saved.nodes[0].inlineSd.meta.afo.records.find(r=>r.id==='t').name,'Inline time');
    assert.equal(saved.nodes[1].inlineSd,undefined);
    await open('inline-iod-reopen.json',saved);
    await root.locator('svg[aria-label="Interaction Overview canvas"] text').filter({hasText:'First'}).click();
    await button('Edit Inline SD').click();
    assert.equal(await clock.textContent(),'Inline time');
    assert.equal(await embedded.locator('.activation-bar').count(),3);
    assert.deepEqual(errors,[]);
    console.log(browser.version(),'PASS native IOD inline SD import, edit, regenerate, Save JSON and Smart Open, isolated node snapshot');
  } finally {await browser?.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
