// Run from the project root with Playwright and Chrome. Set CHROME_PATH or CHECK_DIR if needed.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_PATH || require.resolve('playwright', {
 paths: [process.cwd(),path.dirname(process.execPath)]
}));
const dir = path.resolve(process.env.CHECK_DIR || fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ad-views-')));
console.log('Browser evidence',dir);
fs.mkdirSync(dir,{recursive:true});
(async () => {
 const vite = await import(pathToFileURL(path.resolve('node_modules/vite/dist/node/index.js')).href);
 const server = await vite.createServer({server:{host:'127.0.0.1',port:5192},logLevel:'error'});
 let b,p;
 const errors=[];
 const btn = name => p.getByRole('button',{name,exact:true});
 const click = name => btn(name).click();
 const l = selector => p.locator(selector);
 const submit = () => l('.nv-dialog button[type=submit]').click();
 const shot = name => p.screenshot({path:path.join(dir,name+'.png')});
 const delay = ms => p.waitForTimeout(ms);
 async function init() {
  p=await b.newPage({viewport:{width:1700,height:1060},acceptDownloads:true});
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  p.on('dialog',d=>d.accept());
  p.setDefaultTimeout(4600);
  await p.goto(server.resolvedUrls.local[0]);
  await l('svg.diagram-canvas [data-node-id]').first().waitFor();
  await l('.activity-workspace #canvas .hits').first().waitFor({state:'attached'});
  await delay(400);
 }
 async function save(name) {
  const [dl]=await Promise.all([p.waitForEvent('download'),click('Save Project')]);
  const file=path.join(dir,name+'.json');
  await dl.saveAs(file);
  await delay(120);
  if(await btn('關閉通知').count()) await click('關閉通知');
  const j=JSON.parse(fs.readFileSync(file,'utf8'));
  console.log(name,j.version,j.views?.map(v=>v.name),j.revisions?.length,'revisions',j.parked?.length,'parked');
  return j;
 }
 async function load(file) {
  await l('.header-actions input[type=file]').setInputFiles(file);
  await l('.global-banner').first().waitFor();
  console.log(await l('.global-banner').first().textContent());
  assert.equal(await l('.global-banner.is-error').count(),0);
  if(await btn('關閉通知').count()) await click('關閉通知');
  await delay(350);
 }
 async function create(name) {
  await l('.nv-create').click();
  await l('.nv-dialog input').fill(name);
  await submit();
 }
 async function panel(show) {
  if (Boolean(await l('.nv-panel').count())!==show) await l('.nv-trigger').click();
 }
 async function add(i) {
  await panel(true);await create(names[i]);await panel(false);await delay(120);
 }
 async function open(i,copy=false) {
  await panel(true);await click('Open View · '+names[i]);
  if(copy) await click('開啟可編輯副本');
  assert.equal(await l('.nv-dialog').count(),0);
  await panel(false);await delay(200);
 }
 const names=Array.from({length:10},(_,i)=>'Orders '+String(i+1).padStart(2,'0'));
 const ad=s=>l('.activity-workspace '+s).first();
 const canvas=()=>ad('#canvas');
 const tab=()=>p.getByRole('tab',{name:/^Activity Diagram/}).click();
 async function drag(x,y,dx,dy,button='left'){
  await p.mouse.move(x,y);await p.mouse.down({button});await p.mouse.move(x+dx,y+dy,{steps:9});await p.mouse.up({button});await delay(160);
 }
 async function move(s,dx,dy){
  const a=await ad(s).boundingBox();assert(a,s);await drag(a.x+a.width/2,a.y+a.height/2,dx,dy);
 }
 async function border(id,cmd){
  const xy=await ad('.hierarchy-hit[data-id="'+id+'"]').evaluate(el=>{
   const r=el.getBoundingClientRect(),c=el.ownerSVGElement.getBoundingClientRect();
   for(const t of [.31,.62,.48,.82,.18,.07,.93])for(const [x,y] of [[r.left+t*r.width,r.top],[r.left,r.top+t*r.height],[r.right,r.top+t*r.height],[r.left+t*r.width,r.bottom]]){
    if(x<c.left+1||x>c.right-1||y<c.top+1||y>c.bottom-1)continue;
    if(document.elementFromPoint(x,y)===el)return [x,y];
   }
  });
  assert(xy,'no hit on '+id);
  await p.mouse.click(...xy,{button:'right'});
  await p.getByRole('menuitem',{name:cmd,exact:true}).click();await delay(150);
 }
 const file=key=>path.join(dir,key+'.json');
 const bytes=key=>fs.statSync(file(key)).size;
 const restart=async key=>{await p.close();await init();await load(file(key));};
 const drawing=(j,work=j.diagrams.activity)=>j.revisions.find(r=>r.revisionId===work.revisionId).drawing;
 const nodeX=j=>drawing(j).nodes.find(n=>n.id==='A3').x;
 try{
  await server.listen();
  b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  await init();await tab();await load(path.resolve('examples/named-views/orders.ad.json'));
  // Create then delete a temporary view so every file uses the same v2 writer.
  await panel(true);await create('Temporary');await click('管理 Temporary');await click('Delete');await submit();await panel(false);
  const a=await save('A');assert.equal(a.version,2);assert.equal(a.views.length,0);
  await restart('A');assert.deepEqual(await save('A-reopened'),a);
  const box=await canvas().boundingBox();
  for(let i=0;i<9;i++){
   if(i===2||i===6)await border('receipt','Collapse Subactivity');
   if(i===4)await border('receipt','Expand Subactivity');
   if(i===5)await border('notice','Collapse Subactivity');
   await p.mouse.move(box.x+box.width*.51,box.y+box.height*.45);
   await p.mouse.wheel(0,i%3===0?66:-48);await delay(190);
   await drag(box.x+box.width*.55,box.y+box.height*.6,i%2?22:-16,i%3?12:-24,'middle');
   await add(i);
  }
  // Finish with the exact baseline head. The difference then contains just the list.
  await click('Show All Subactivities');await delay(230);await add(9);
  const ten=await save('B');
  assert.equal(ten.views.length,10);
  assert.equal(new Set(ten.views.map(v=>JSON.stringify([v.display,v.camera]))).size,10);
  assert.equal(new Set(ten.views.map(v=>v.revisionId)).size,1);
  assert(ten.views.every(v=>v.revisionId===a.diagrams.activity.revisionId));
  assert.deepEqual({...ten,views:[]},a);
  await restart('B');assert.deepEqual(await save('B-reopened'),ten);
  await panel(true);await shot('ten');await panel(false);
  await move('.node-hit[data-id=A3]',42,0);
  const c=await save('C');assert.notEqual(nodeX(c),nodeX(ten));
  assert.deepEqual(ten.views,c.views);assert.equal(c.revisions.length,ten.revisions.length+1);
  assert.deepEqual(c.revisions.slice(0,-1),ten.revisions);
  assert.deepEqual({...c,revisions:ten.revisions,diagrams:{...c.diagrams,activity:{...c.diagrams.activity,revisionId:ten.diagrams.activity.revisionId}}},ten);
  await restart('C');assert.deepEqual(await save('C-reopened'),c);
  await open(9,true);const old=await save('C-prior');assert.equal(nodeX(old),nodeX(ten));
  await panel(true);await l('.nv-return').first().click();await click('返回暫存工作');await panel(false);await delay(220);
  const resumed=await save('C-resumed');assert.equal(nodeX(resumed),nodeX(c));
  const stats={browser:b.version(),bytes:{A:bytes('A'),B:bytes('B'),C:bytes('C')},
   tenViewBytes:bytes('B')-bytes('A'),meanViewBytes:(bytes('B')-bytes('A'))/10,
   manualLayoutBytes:bytes('C')-bytes('B'),projectId:a.projectId,revisionIds:ten.views.map(v=>v.revisionId),
   records:[a,ten,c].map(j=>({views:j.views.length,allRevisions:j.revisions.length,activityRevisions:j.revisions.filter(r=>r.kind==='activity').length,head:j.diagrams.activity.revisionId,A3x:nodeX(j)}))};
  for(const [k,v] of Object.entries({A:a,B:ten,C:c}))assert.equal(Buffer.byteLength(JSON.stringify(v,null,2)),bytes(k));
  assert.deepEqual(errors,[]);fs.writeFileSync(file('bytes'),JSON.stringify(stats,null,2));console.log('PASS',JSON.stringify(stats));
 }catch(e){console.error(e);process.exitCode=1;if(p&&!p.isClosed())await shot('failure')}
 finally{await b?.close();await server.close()}
})();
