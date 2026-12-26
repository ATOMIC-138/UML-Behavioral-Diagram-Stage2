// Live production acceptance for normal PA without explicit SMD records.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await preview({ preview: { host:'127.0.0.1', port:0 } });
let browser;
try {
  browser = await chromium.launch({ ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:process.env.O3_BROWSER_CHANNEL||'chrome'}),headless:true });
  const page=await browser.newPage({viewport:{width:1440,height:950},acceptDownloads:true});
  const errors=[];
  page.context().on('page', p=>p.on('pageerror',e=>errors.push(e.message)));
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
  await page.getByRole('tab',{name:/^State Machine Diagram/}).click();
  const fixture=JSON.parse(await readFile(new URL('../../fixtures/rs-order-conversion.smd.json',import.meta.url)));
  const labels=['Prepare invoice','Pack order','Dispatch order'];
  const workspace=p=>p.locator('.workspace-slot:not([hidden])');
  async function inspector(p) {
    const panel=p.locator('.process-inspector').filter({has:p.locator('#process-target-select')});
    if(await panel.getAttribute('open')===null)await panel.locator('summary').first().click();
    return panel;
  }
  async function generate(p,source) {
    const panel=await inspector(p);
    await panel.getByLabel('Process expression').fill(source);
    const details=panel.getByText('Model records, definitions and IOD boundaries');
    if(!(await panel.getByLabel('Optional model/check context (JSON)').isVisible()))await details.click();
    await panel.getByLabel('Optional model/check context (JSON)').fill(JSON.stringify(fixture.meta.context));
    const [popup]=await Promise.all([p.context().waitForEvent('page'),panel.getByRole('button',{name:'Generate preview'}).click()]);
    await popup.locator('[data-node-id="n1"]').waitFor();
    return popup;
  }
  async function save(p) {
    const [download]=await Promise.all([p.waitForEvent('download'),workspace(p).locator('[data-save-json]').click()]);
    return await readFile(await download.path());
  }
  function verify(doc,ordinaryIDs,guarded) {
    assert.deepEqual(doc.nodes.filter(n=>n.umlKind==='state').map(n=>n.id).sort(),ordinaryIDs);
    assert.ok(doc.nodes.filter(n=>n.umlKind==='state').every(n=>n.label===''&&n.anonymous===true&&!n.interaction));
    const edges=doc.edges.filter(e=>e.sourceInteractionId);
    assert.equal(edges.length,3);
    assert.deepEqual(edges.map(e=>e.label),labels);
    assert.deepEqual(edges.map(e=>e.sourceInteractionId),['i1','i2','i3']);
    if(guarded)assert.deepEqual(edges.map(e=>e.guard),['g1','g2','g3']);
    assert.equal(doc.meta.context.smdRecords,undefined);
  }
  const seq=await generate(page,'i1 >> i2 >> i3');
  verify(JSON.parse(await save(seq)),['n2','n3','n4'],false);
  for(let i=0;i<3;i++)await seq.locator('[data-edge-label-id="e'+(i+1)+'"]').getByText(labels[i],{exact:false}).waitFor();
  for(const label of labels)assert.equal(await seq.locator('[data-node-label-id]').getByText(label,{exact:true}).count(),0);
  console.log('PASS plain sequence: anonymous node titles, three rendered interaction labels on edges');
  const alt=await generate(page,'i1 alt[g1,g2] i2 alt[g3] i3');
  const before=JSON.parse(await save(alt));
  verify(before,['n3','n4','n5'],true);
  for(let i=0;i<3;i++){
    const t=alt.locator('[data-edge-label-id="e'+(i+2)+'"]');
    await t.waitFor();
    const text=await t.textContent();
    assert.ok(text.includes(labels[i])&&text.includes('[g'+(i+1)+']'),text);
  }
  console.log('PASS plain alternative: labels and all guards visible on the original three choice exits');
  await alt.locator('[data-node-id="n3"]').click();
  const prop=alt.getByRole('complementary',{name:'屬性'});
  await prop.getByLabel('不顯示名稱').uncheck();
  await prop.getByLabel('名稱',{exact:true}).fill('Reviewed');
  await prop.getByLabel('名稱',{exact:true}).press('Tab');
  await alt.locator('[data-node-label-id="n3"]').getByText('Reviewed',{exact:true}).waitFor();
  const bytes=await save(alt);const edited=JSON.parse(bytes);
  assert.equal(edited.meta.sourceStale,false);
  assert.equal(edited.meta.context.smdRecords.mode,'authoredPaths');
  assert.deepEqual(edited.edges.map(e=>[e.id,e.source,e.target,e.sourceInteractionId,e.guard]),before.edges.map(e=>[e.id,e.source,e.target,e.sourceInteractionId,e.guard]));
  await alt.getByLabel('Open File (Smart)').setInputFiles({name:'plain-edited.smd.json',mimeType:'application/json',buffer:bytes});
  await alt.locator('[data-node-label-id="n3"]').getByText('Reviewed',{exact:true}).waitFor();
  const panel=await inspector(alt);
  await panel.getByRole('button',{name:'Load current diagram'}).click();
  const [fresh]=await Promise.all([alt.context().waitForEvent('page'),panel.getByRole('button',{name:'Generate preview'}).click()]);
  await fresh.locator('[data-node-label-id="n3"]').getByText('Reviewed',{exact:true}).waitFor();
  const rebuilt=JSON.parse(await save(fresh));
  const semantic=d=>d.edges.map(e=>[e.id,e.source,e.target,e.sourceInteractionId,e.guard,e.label]).sort();
  assert.deepEqual(semantic(rebuilt),semantic(edited));
  assert.equal(rebuilt.nodes.find(n=>n.id==='n3').label,'Reviewed');
  assert.ok(rebuilt.nodes.filter(n=>n.id==='n4'||n.id==='n5').every(n=>n.anonymous===true&&n.label===''));
  assert.deepEqual(errors,[]);
  console.log('PASS plain PA: graphical state rename, save/reopen, source-only fresh generation, unchanged edge semantics');
} finally {await browser?.close();await new Promise(r=>server.httpServer.close(r));}
