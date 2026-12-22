// Run after npm run build. Each new page uses a fresh browser context.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH || require.resolve('playwright',{paths:[__dirname,path.dirname(process.execPath)]}));
const demo=f=>path.join(__dirname,'../examples/named-views/final',f);
const dir=process.env.CHECK_DIR || fs.mkdtempSync(path.join(require('node:os').tmpdir(),'named-views-'));
fs.mkdirSync(dir,{recursive:true});
const out=f=>path.join(dir,f);
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const original=read(demo('Final.project.json'));
const expected=(kind,n)=>original.views.find(v=>v.kind===kind && v.diagramId===original.diagrams[kind].diagramId && v.name.startsWith(n+' '));
const sm='state-machine',sd='sequence',ad='activity';
(async()=>{
 const {preview}=await import('vite');
 const server=await preview({preview:{host:'127.0.0.1',port:0}});
 const url='http://127.0.0.1:'+server.httpServer.address().port;
 console.log('Browser evidence',dir);
 let b,p;
 const errors=[];
 const l=x=>p.locator(x);
 const pause=(ms=350)=>p.waitForTimeout(ms);
 const button=name=>p.getByRole('button',{name,exact:true});
 const click=name=>button(name).click();
 const shot=file=>p.screenshot({path:out(file+'.png')});
 const smart=file=>l('input[aria-label="Open File (Smart)"]').setInputFiles(file);
 const init=async()=>{
   if(p)await p.close();
   p=await b.newPage({viewport:{width:1700,height:1060},acceptDownloads:true});
   p.setDefaultTimeout(5500);
   p.on('pageerror',e=>errors.push(e.message));
   p.on('response',r=>{if(r.status()>=400 && !r.url().endsWith('/favicon.ico'))errors.push(r.url())});
   p.on('dialog',d=>d.accept());
   await p.goto(url);await l('svg.diagram-canvas [data-node-id]').first().waitFor();
   await l('.activity-workspace #canvas .hits').first().waitFor({state:'attached'});
   assert.equal(await p.evaluate(()=>localStorage.getItem('smd:reference-registry:d-machine')),null);
   await pause();
 };
 async function dismiss(){
   await pause();
   assert.equal(await l('.global-banner.is-error').count(),0,(await l('.global-banner').allTextContents()).join());
   if(await button('關閉通知').count())await click('關閉通知');
   await pause(160);
 }
 async function load(file){
   await smart(file);await l('.global-banner').first().waitFor();await dismiss();
   console.log('Opened',path.basename(file));
 }
 async function save(file){
   const [dl]=await Promise.all([p.waitForEvent('download'),click('Save Project')]);
   await dl.saveAs(out(file));await dismiss();return read(out(file));
 }
 async function panel(on){
   if(Boolean(await l('.nv-panel').count())!==on)await l('.nv-trigger').click();
 }
 async function open(view,cross=false){
   await panel(true);
   const name=typeof view==='string'?view:view.name;
   const btn=button('Open View · '+name);
   if(!await btn.count() && await l('.nv-panel summary').count())await l('.nv-panel summary').click();
   await btn.click();
   if(cross)await click('開啟可編輯副本');
   assert.equal(await l('.nv-dialog').count(),0);
   await panel(false);await pause(); console.log('View',name);
 }
 async function tab(name){
   await p.getByRole('tab',{name:new RegExp('^'+name+' Diagram')}).click();await pause();
 }
 async function importView(key,locate=false){
   const f=demo(key+'.view.json'),record=read(f);
   assert.deepEqual(record,{format:'uml-named-view',version:1,view:original.views.find(v=>v.id===record.view.id)});
   await smart(f);await l('dialog.nv-dialog').waitFor();
   if(locate)await l('input[aria-label="尋找專案…"]').setInputFiles(demo('Final.project.json'));
   await click(locate?'開啟專案與視圖':'開啟視圖');await dismiss();
   await panel(true);await click('管理 '+record.view.name);await click('Export View');
   const [dl]=await Promise.all([p.waitForEvent('download'),click('下載視圖檔')]);
   await dl.saveAs(out(key+'.view.json'));assert.deepEqual(read(out(key+'.view.json')),record);
   await panel(false);await dismiss();console.log('PASS import and re-export',key);
 }
 const smd=()=>l('svg.diagram-canvas').first();
 const overview=()=>smd().locator('[data-node-id=telemetry]');
 const flow=()=>l('.activity-workspace #canvas');
 const route=()=>flow().locator('.edge-hit[data-id=e1]').getAttribute('d');
 const payment=async()=>{
   const info=await l('.sequence-workspace .sd-context').innerText();
   assert.match(info,/Processor → Order/);assert.match(info,/Gateway → Ledger/);
   await l('.sequence-workspace [data-occurrence="payment-ref-2"]').first().waitFor();
 };
 try{
   b=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
   console.log('Chrome',b.version(),'project',original.projectId);
   await init();await load(demo('Final.project.json'));
   assert.deepEqual(await save('first.json'),original);
   await init();await load(out('first.json'));
   console.log('PASS clean context, disk round trip',original.views.length,'views',original.revisions.length,'revisions');
   for(const n of ['03','01','02','03']){
     await open(expected(sm,n));assert.equal(await overview().count(),n==='01'?1:0);
     assert.equal(await smd().locator('[data-node-id=logging]').count(),1);
     assert.equal(await smd().locator('[data-node-id=append]').count(),0);
   }
   await smd().locator('[data-edge-label-id=last]').first().waitFor();await shot('SMD');
   await p.setViewportSize({width:1700,height:810});await pause();
   const wide=await smd().boundingBox();await click('原始取景');await pause();
   assert((await smd().boundingBox()).width<wide.width-100);await shot('projector');
   await click('原始取景');await p.setViewportSize({width:1700,height:1060});await pause();
   await tab('Sequence');await open(expected(sd,'01'),true);
   await open(expected(sd,'02'),true);await payment();await shot('SD');
   await tab('Activity');await open(expected(ad,'01'),true);
   assert.equal(await flow().locator('.node-hit').count(),7);
   const straight=await route();await open(expected(ad,'02'),true);
   assert.equal(await flow().locator('.node-hit').count(),4);
   assert.notEqual(await route(),straight);await shot('AD');
   await click('Parent Subactivity');await pause();
   assert.equal(await l('#activity-root').textContent(),'聚焦 · 訂單處理');
   await open(expected(ad,'02'));console.log('PASS both layouts, parent navigation, projector');
   await tab('State Machine');await open(expected(sm,'01'));
   await panel(true);await l('.nv-create').click();await l('.nv-dialog input').fill('04 • Demo');
   await l('.nv-dialog button[type=submit]').click();await panel(false);
   const added=await save('added.json');assert.equal(added.views.length,10);
   assert.deepEqual(added.views.slice(0,9),original.views);
   await init();await load(out('added.json'));await open(expected(sm,'03'));await open('04 • Demo');
   assert.equal(await overview().count(),1);
   await open('01 • Equation',true);await open('02 • Edited',true);
   const edits=await save('sources.json');
   for(const id of ['eq1','eq2'])assert.deepEqual(edits.revisions.find(r=>r.revisionId===id),original.revisions.find(r=>r.revisionId===id));
   assert.deepEqual(edits.sharedLibraries,original.sharedLibraries);
   console.log('PASS new view after reopen, source versions, shared library');
   await init();await importView('SMD',true);
   await importView('SD');await payment();await importView('AD');
   assert.equal(await flow().locator('.node-hit').count(),4);
   const again=await save('imported.json');assert.deepEqual(again.views,original.views);
   assert.deepEqual(errors,[]);
   console.log('PASS final package, clean contexts, all three editors, no duplicate records');
 }catch(err){
   console.error(err);process.exitCode=1;
   if(p&&!p.isClosed()){console.log(await l('.nv-dialog,.global-banner,.nv-panel').allTextContents());await shot('failure')}
 }finally{await b?.close();await new Promise(resolve=>server.httpServer.close(resolve))}
})();
