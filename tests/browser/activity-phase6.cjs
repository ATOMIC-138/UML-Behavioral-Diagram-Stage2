const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {meta} = require('../../fixtures/rs-order-conversion.smd.json');
const url = process.env.GHIP_ACTIVITY_URL || 'http://127.0.0.1:5193/';
const ad = p => p.locator('.activity-workspace');
const upload = (p,file) => p.getByLabel('Open File (Smart)').setInputFiles(file);
const action = (p,key) => ad(p).locator('[data-action="'+key+'"]').first().click();
const capture = async (p,key='export-json') => {
  const [download] = await Promise.all([p.waitForEvent('download'),action(p,key)]);
  const text = fs.readFileSync(await download.path(),'utf8');
  return key==='export-svg' ? text : JSON.parse(text);
};
const expressions = [
  'i1', 'i1 >> i2 >> i3', 'i1 . i2 . C', 'i1 alt[g1,g2] i2',
  'i1 alt[g1,g2] i2 alt[g3] i3', '(loop(2,4)[ok]: i1 . C)', '(["Check"]: i1 . C)',
  '([expansion[parallel]]: i1 . C)', '([interrupt[i2:i3 . C]]: i1 . C)', 'ref Prepare',
];
const context = source => source==='ref Prepare'
  ? {...meta.context,definitions:{Prepare:{kind:'AD',source:'i1 . C'}}} : meta.context;
async function native(p,source,ctx=context(source)) {
  await action(p,'process-algebra');
  await ad(p).locator('#pa-source').fill(source);
  await ad(p).locator('#pa-context').fill(JSON.stringify(ctx));
  await ad(p).locator('#pa-load').click();
  const error = await ad(p).locator('#pa-error').textContent();
  if (error) await p.keyboard.press('Escape');
  return error;
}
async function matrix(p) {
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  const inspector = p.locator('.process-inspector:has(#process-target-select)');
  await inspector.locator('summary').first().click();
  await inspector.locator('details summary').click();
  const failures=[];
  for (const source of expressions) {
    const reason=await native(p,source);
    const path=reason || await ad(p).locator('#doc-status').getAttribute('data-projection-path');
    await inspector.locator('textarea').first().fill(source);
    await inspector.locator('textarea').nth(1).fill(JSON.stringify(context(source)));
    const [popup]=await Promise.all([p.context().waitForEvent('page'),inspector.getByText('Generate preview',{exact:true}).click()]);
    try {
      await ad(popup).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
      const preview=await capture(popup);
      const route=await ad(popup).locator('#doc-status').getAttribute('data-projection-path');
      console.log(source, 'native',path,'preview',route,preview.nodes.map(n=>n.label).join('/'));
      assert.equal(reason,'');
      assert.equal(path,route);
      assert.ok(['branches','data','semantic','handlers'].includes(path));
      const original=await capture(p);
      const summary=d=>[d.nodes.map(n=>[n.type,n.interaction,n.label,n.ref]),d.edges.map(e=>[e.kind,e.label,e.constraint]),d.regions?.map(r=>[r.kind,r.mode,r.label])];
      assert.deepEqual(summary(preview),summary(original));
      await action(popup,'fresh-projection');
      assert.deepEqual(summary(await capture(popup)),summary(original));
    } catch(e) { failures.push([source,e.message]); }
    finally { await popup.close(); }
  }
  assert.deepEqual(failures,[]);
}
async function startup(p) {
  let release;
  const hold=new Promise(resolve=>release=resolve);
  await p.route('**/activity-lib/editor.js',async route=>{await hold; await route.continue();});
  await p.goto(url,{waitUntil:'domcontentloaded'});
  await upload(p,'examples/named-views/Presentation.project.json');
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await upload(p,'examples/named-views/Orders.project.json');
  const notice=p.getByText(/still loading|Waiting for Activity/).first();
  await notice.waitFor({timeout:5000});
  console.log('startup',await notice.textContent());
  release();
  await p.getByText(/Opened project "Orders.project.json"/).waitFor({timeout:12000});
  await p.unroute('**/activity-lib/editor.js');
  await p.route('**/activity-lib/editor.js',route=>route.abort(),{times:1});
  await p.reload({waitUntil:'domcontentloaded'});
  await upload(p,'examples/named-views/Presentation.project.json');
  await p.getByText(/Failed to load Activity script/).filter({visible:true}).first().waitFor();
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await p.getByRole('button',{name:'Retry Activity'}).click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  await upload(p,'examples/named-views/Presentation.project.json');
  await p.getByText(/Opened project "Presentation.project.json"/).waitFor();
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  try {
    const p=await browser.newPage({viewport:{width:1580,height:1050}});
    p.context().on('dialog',d=>d.accept());
    const errors=[];
    p.context().on('weberror',e=>errors.push(e.error().message));
    if(process.argv.includes('--startup')) await startup(p);
    else {
      await p.goto(url);
      await matrix(p);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',browser.version());
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
