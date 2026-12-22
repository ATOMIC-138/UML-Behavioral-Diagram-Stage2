// Run from the project root with Playwright and Chrome. Set CHROME_PATH or CHECK_DIR if needed.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_PATH || require.resolve('playwright', {
 paths: [process.cwd(),path.dirname(process.execPath)]
}));
const out=path.resolve(process.env.CHECK_DIR || fs.mkdtempSync(path.join(require('node:os').tmpdir(),'replay-')));
const baseline=path.resolve(process.env.BASELINE_DIR || 'tests/fixtures/named-views');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const equal=require('node:util').isDeepStrictEqual;
const config={
 SMD:['State Machine','svg.diagram-canvas',':scope > g[transform]','[data-node-id],[data-region-id],[data-edge-id] .edge-hit,[data-edge-label-id]'],
 SD:['Sequence','.sequence-canvas-host svg.dsd-svg-canvas','.dsd-viewport','[data-frame-key],.dsd-lifeline-header,.dsd-message-hit'],
 AD:['Activity','.activity-workspace svg#canvas','#vp','.hierarchy-hit,.node-hit,.edge-hit,.hierarchy-collapsed-label']
};
let p,b,kind,canvas,dir,url,errors;
const delay=(n=230)=>p.waitForTimeout(n);
const loc=s=>canvas.locator(s).first();
const obj=(name,v)=>fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(v,null,2)+'\n');
const snap=async name=>{await p.mouse.move(4,4);await delay(350);await p.screenshot({path:path.join(dir,name+'.png')});};
async function launch(first){
  errors=[];
  b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  p=await b.newPage({viewport:{width:1700,height:1060},deviceScaleFactor:1,acceptDownloads:true});
  p.setDefaultTimeout(4800);
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  p.on('dialog',async d=>{console.log(d.type(),d.message().slice(0,100));await d.accept()});
  await p.goto(url,{waitUntil:'load'});
  await p.locator('svg.diagram-canvas [data-node-id]').first().waitFor();
  await p.locator('.activity-workspace #canvas .hits').waitFor({state:'attached'});
  canvas=p.locator(config[kind][1]).first();
  await delay(400);
  if(first){
    await p.getByRole('tab',{name:new RegExp(config[kind][0]+' Diagram')}).click();
    if(kind==='SD')await p.getByLabel('循序圖範例').selectOption('7');
    if(kind==='AD')await p.locator('#sample-select').selectOption('subactivity-nested');
    await delay(550);
  }
}
async function collect(){
 const data=await canvas.evaluate((svg,[, ,vp,sel])=>{
   const g=svg.querySelector(vp),c=svg.getBoundingClientRect();
   const list=[...svg.querySelectorAll(sel)].map(e=>{
    let r=e.getBoundingClientRect(),t=e.closest('[data-id],[data-edge-id],[data-node-id],[data-region-id],[data-edge-label-id]');
    const id=e.dataset.frameKey||t?.dataset.id||t?.dataset.edgeId||t?.dataset.nodeId||t?.dataset.regionId||t?.dataset.edgeLabelId||e.textContent;
    return {id,type:e.getAttribute('class')||e.dataset.kind,mode:e.parentElement.getAttribute('data-display-mode'),box:[r.x,r.y,r.width,r.height].map(n=>Math.round(n*1000)/1000),d:e.getAttribute('d')};
   });
   const scroll=[]; for(let a=svg;a;a=a.parentElement)if(a.scrollWidth>a.clientWidth+1||a.scrollHeight>a.clientHeight+1)scroll.push([a.tagName,a.getAttribute('class'),a.scrollLeft,a.scrollTop]);
   return {canvas:[c.x,c.y,c.width,c.height],camera:g.getAttribute('transform'),scroll,list,labels:[...g.querySelectorAll('text')].map(e=>e.textContent).filter(Boolean)};
 },config[kind]);
 if(kind==='AD')data.backEnabled=await p.locator('[data-action=hierarchy-back]').isEnabled();
 return data;
}
async function save(name,project=false){
 const el=project?p.getByRole('button',{name:'Save Project',exact:true}):p.locator('button[data-save-json]:visible');
 const [download]=await Promise.all([p.waitForEvent('download'),el.click()]);
 const file=path.join(dir,name+'.json');
 await download.saveAs(file);await delay();
 return JSON.parse(fs.readFileSync(file,'utf8'));
}
async function drag(x,y,dx,dy,button='left'){
 await p.mouse.move(x,y);await p.mouse.down({button});await p.mouse.move(x+dx,y+dy,{steps:9});await p.mouse.up({button});await delay();
}
async function move(s,dx,dy){
 const a=await loc(s).boundingBox();assert(a,s);await drag(a.x+a.width/2,a.y+a.height/2,dx,dy);
}
async function border(s,cmd){
 const xy=await loc(s).evaluate(el=>{
  const r=el.getBoundingClientRect(),c=el.ownerSVGElement.getBoundingClientRect();
  for(const t of [.31,.62,.48,.82,.18,.07,.93])for(const [x,y] of [[r.left+t*r.width,r.top],[r.left,r.top+t*r.height],[r.right,r.top+t*r.height],[r.left+t*r.width,r.bottom],[r.left+t*r.width,r.top+4]]){
    if(x<c.left+1||x>c.right-1||y<c.top+1||y>c.bottom-1)continue;
    const h=document.elementFromPoint(x,y);
    if(el.dataset.frameKey||el.contains(h))return [x,y];
  }
 });
 assert(xy,'no hit on '+s);
 await p.mouse.click(...xy,{button:'right'});await delay(105);
 if(cmd){
  const menu=kind==='SD'?p.locator('.dsd-context-menu-item:visible').filter({hasText:new RegExp('^'+cmd+'$')}):p.getByRole('menuitem',{name:cmd,exact:true});
  await menu.first().click({timeout:2400});await delay(300)
 }
}
async function run(){
 const vite=await import(pathToFileURL(path.resolve('node_modules/vite/dist/node/index.js')).href);
 const server=await vite.createServer({server:{host:'127.0.0.1',port:5191},logLevel:'error'});
 try{
 await server.listen();url=server.resolvedUrls.local[0];
 for(kind of process.argv.slice(2).length?process.argv.slice(2):Object.keys(config)){
  dir=path.join(out,kind);fs.mkdirSync(dir,{recursive:true});
  try{
   await experiment();
  }catch(e){console.error(kind,e);process.exitCode=1;if(p&&!p.isClosed()){await snap('failure');console.log((await p.locator('body').innerText()).slice(-480))}}
  finally{if(b)await b.close()}
 }
 }finally{await server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});

const ref='.dsd-reference-rect[data-frame-key*="payment-ref"]';
async function load(name) {
 await p.locator('.header-actions input[type=file]').setInputFiles(path.join(dir,name+'.json'));
 await delay(1100);
 assert.equal(await p.getByRole('tab',{name:new RegExp(config[kind][0]+' Diagram')}).getAttribute('aria-selected'),'true');
 const text=await p.locator('.global-banner').allTextContents();
 console.log('import',name,text.join('').slice(0,100));
 assert(!await p.locator('.global-banner.is-error:visible').count());
 const close=p.locator('.global-banner button:visible').first();
 if(await close.isVisible())await close.click();
 await delay(700);
 await canvas.waitFor({state:'visible'});
}
async function smdEdit(){
 await move('[data-node-id=sample]',25,0);
 await move('[data-edge-label-id=monitor-stop]',14,-48);
 const hit=await loc('[data-edge-id=monitor-begin] .edge-hit').boundingBox();
 await p.mouse.dblclick(hit.x+hit.width*.44,hit.y+hit.height*.5);await delay();
 await move('circle.waypoint',0,-30);
 await border('[data-region-id=motion-region]','Collapse Region');
}
async function sdEdit(){
 await move('[data-id=Payment] .dsd-lifeline-header',44,0);
 await move('.dsd-message-hit',0,-12);
 await canvas.focus();await p.keyboard.press('3');await delay();
 await border('[data-id=order-par] .dsd-fragment-rect','Collapse');
 await border(ref,'Locate in Hierarchy');
}
async function adEdit(){
 await move('.node-hit[data-id=A3]',0,16);
 const hit=await loc('.edge-hit[data-id=e1]').boundingBox();
 await p.mouse.click(hit.x+hit.width/2,hit.y+hit.height/2);await delay();
 // The revised fit uses a different scale. Match the original 36 diagram units.
 const scale=await canvas.evaluate(svg=>svg.querySelector('#vp').getCTM().a);
 await move('.seg-handle.v[data-id=e1]',36*scale,0);
 await border('.hierarchy-hit[data-id=processing]','Focus Subactivity');
 await border('.hierarchy-hit[data-id=processing-detail]','Collapse Subactivity');
}
async function camera(){
 const old=await collect();
 const [x,y,w,h]=old.canvas;
 await p.mouse.move(x+w*.45,y+h*.48);await p.mouse.wheel(0,kind==='SD'?185:kind==='SMD'?-145:-110);await delay(350);
 const z=await collect();
 if(kind==='AD')await drag(x+560,y+346,162,105,'middle');
 if(kind==='SMD')await drag(x+80,y+135,176,53);
 if(kind==='SD')await drag(x+w-105,y+155,-96,186);
 const result=await collect();
 console.log('camera',old.camera,z.camera,result.camera);
 assert.notEqual(old.camera,z.camera);assert.notEqual(z.camera,result.camera);
}
async function detail(name){
 await snap(name);
 const data=await collect();await delay(350);const later=await collect();
 assert.deepEqual(data,later,'unstable canvas');
 if(kind==='SD'){
  await border(ref);
  data.backEnabled=await p.getByText('Back to Parent',{exact:true}).filter({visible:true}).count().then(n=>n>0);
  assert(await p.locator('.dsd-context-menu-item:visible').filter({hasText:'Locate in Hierarchy'}).first().isVisible(),'frame menu');
  await snap(name+'-menu');await p.keyboard.press('Escape');await p.mouse.click(6,6);await delay();
  assert.equal(data.camera,(await collect()).camera);
 }
 data.errors=[...errors];assert.deepEqual(errors,[]);
 obj(name+'-screen',data);
 console.log(name,data.camera,'back',data.backEnabled,'labels',data.labels.length);
 return data;
}
function summary(draw){
 const get=(l,id)=>l.find(e=>e.id===id);
 if(kind==='SMD')return {x:get(draw.nodes,'sample').x,label:get(draw.edges,'monitor-stop').labelAnchor,wp:get(draw.edges,'monitor-begin').waypoints,collapsed:draw.regions.filter(r=>r.collapsed).map(r=>r.id)};
 if(kind==='SD')return {x:get(draw.lifelines,'Payment').x,y:get(draw.messages,'m1').y,depth:draw.navigation.depth,frames:draw.navigation.frames,viewport:draw.navigation.viewport};
 if(kind==='AD')return {y:get(draw.nodes,'A3').y,edge:get(draw.edges,'e1'),hierarchies:draw.hierarchies.map(r=>r.id)};
}

async function experiment(){
 const original=path.join(baseline,kind);
 const previous=read(path.join(original,'result.json'));
 const active={SMD:'state-machine',SD:'sequence',AD:'activity'}[kind];
 const report={kind,previous,legacy:{},newFiles:{}};
 for(const mode of ['standalone','project']){
  fs.copyFileSync(path.join(original,mode+'.json'),path.join(dir,'old-'+mode+'.json'));
  await launch(false);await load('old-'+mode);
  const screen=await detail('old-'+mode);
  const returned=summary(await save('old-'+mode+'-reexport'));
  report.legacy[mode]={returned,camera:screen.camera,back:screen.backEnabled,scroll:screen.scroll};
  assert.deepEqual(returned,previous.saved);
  await b.close();
 }
 await launch(true);
 if(kind==='AD'){
  fs.copyFileSync(path.join(original,'fixture.json'),path.join(dir,'fixture.json'));
  await load('fixture');
 }
 const initial=await save('initial');assert.deepEqual(JSON.parse(JSON.stringify(summary(initial))),previous.initial);
 await ({SMD:smdEdit,SD:sdEdit,AD:adEdit})[kind]();await camera();
 const pre=await detail('before');
 const drawing=await save('standalone');
 await p.locator('.nv-trigger').click();await p.locator('.nv-create').click();
 await p.locator('.nv-dialog input').fill(kind+' replay');
 await p.locator('.nv-dialog button[type=submit]').click();await p.locator('.nv-trigger').click();
 const project=await save('project',true);
 assert.equal(project.activeDiagram,active);
 assert.equal(project.views.length,1);assert.equal(project.version,2);
 const view=project.views[0];
 assert.deepEqual(view.camera,project.diagrams[active].camera);
 assert.deepEqual(view.display,project.diagrams[active].display);
 if(kind==='SD')assert.equal(view.display.focusPath.at(-1)[1],'payment-ref');
 if(kind==='AD')assert.equal(view.display.rootId,'processing');
 report.saved=summary(drawing);report.browser=b.version();report.before=pre.camera;report.canvas=pre.canvas;
 report.sameInputs=equal(report.saved,previous.saved);report.matchStep2Camera=pre.camera===previous.before;
 console.log(kind,'saved',JSON.stringify(report.saved),report.sameInputs,report.matchStep2Camera);
 await b.close();
 for(const mode of ['standalone','project']){
  await launch(false);await load(mode);
  if(mode==='project'){
   await p.locator('.nv-trigger').click();
   await p.getByRole('button',{name:'Open View · '+view.name,exact:true}).click();
   assert.equal(await p.locator('.nv-dialog').count(),0);
   await p.locator('.nv-trigger').click();await delay(550);
  }
  const after=await detail(mode+'-after');
  const returned=summary(await save(mode+'-reexport'));
  const result={camera:after.camera,sameCamera:after.camera===pre.camera,sameFields:equal(returned,report.saved),
    returned,backBefore:pre.backEnabled,backAfter:after.backEnabled,scroll:after.scroll,
    sameItems:equal(after.list,pre.list),count:after.list.length};
  report.newFiles[mode]=result;obj('result',report);
  console.log(kind,mode,JSON.stringify(result));
  assert(result.sameFields);
  if(mode==='project'){
   assert(result.sameCamera);assert.equal(after.backEnabled,pre.backEnabled);
   assert.deepEqual(after.list,pre.list);
  }
  await b.close();
 }
 console.log('PASS',kind,'legacy and integrated replay');
}
