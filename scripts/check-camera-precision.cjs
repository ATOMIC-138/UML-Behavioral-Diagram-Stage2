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
 const server = await vite.createServer({server:{host:'127.0.0.1',port:5193},logLevel:'error'});
 let b,p;
 const errors=[];
 const btn = name => p.getByRole('button',{name,exact:true});
 const click = name => btn(name).click();
 const l = selector => p.locator(selector);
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
 const config={
  SMD:['Recovery','svg.diagram-canvas',':scope > g[transform]',['[data-node-id=send]','[data-node-id=stop]']],
  SD:['Checkout','svg.dsd-svg-canvas','.dsd-viewport',['.dsd-lifeline-header','.dsd-lifeline-header']],
  AD:['Orders','svg#canvas','#vp',['.node-hit[data-id=A2]','.node-hit[data-id=A3]']]
 };
 const results={};
 const normal={width:1700,height:1060}, short={width:1700,height:810}, narrow={width:1250,height:1060};
 const near=(a,b,key)=>assert(Math.abs(a-b)<1,key+' '+a+' vs '+b);
 const error=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 const activate=async title=>{await p.getByRole('tab',{name:new RegExp('^'+title+' Diagram')}).click();await delay(320)};
 async function test(kind){
  const [name,sel,group,targets]=config[kind];
  const read=()=>l(sel).first().evaluate((svg,[kind,g,selectors])=>{
   const b=svg.getBoundingClientRect(), m=svg.querySelector(g).getCTM();
   const points=selectors.map((s,i)=>{
    const el=svg.querySelectorAll(s)[kind==='SD'?4+i:0],r=el.getBoundingClientRect();
    return [r.x-b.x+r.width/2,r.y-b.y+r.height/2];
   });
   const box=(svg.closest('.smd-area')||svg.parentElement).getBoundingClientRect();
   return {width:b.width,height:b.height,pan:[m.e,m.f],scale:m.a,points,
    margins:[b.left-box.left,box.right-b.right,b.top-box.top,box.bottom-b.bottom]};
  },[kind,group,targets]);
  async function settled(){
   await delay(460);const a=await read();await delay(370);assert.deepEqual(await read(),a,'late jump in '+kind);return a;
  }
  await init();
  const output=path.resolve(dir,'..',kind,name+'.json');
  await load(fs.existsSync(output)?output:path.resolve('examples/named-views/'+name+'.project.json'));
  const before=await settled();
  for(const [x,y] of before.points)assert(x>0&&x<before.width&&y>0&&y<before.height);
  const project=await save(kind+'-saved');
  const target=project.views.at(-1);
  assert.deepEqual(project.diagrams[target.kind].camera,target.camera);
  await shot(kind+'-before');
  await p.close();await init();await load(path.join(dir,kind+'-saved.json'));
  const reopened=await settled();
  await l('.nv-trigger').click();await click('Open View · '+target.name);await l('.nv-trigger').click();
  const recall=await settled();
  await activate(kind==='AD'?'Sequence':'Activity');
  await activate({SMD:'State Machine',SD:'Sequence',AD:'Activity'}[kind]);
  const tab=await settled();await shot(kind+'-tab');
  function verify(v,factor=1){
   near(v.scale,factor*before.scale,'scale');assert(Math.abs(v.scale-factor*before.scale)<0.00001);
   const deltas=v.points.map((pt,i)=>error(pt,before.points[i].map((x,j)=>{
    const axis=j?'height':'width';return v[axis]/2+factor*(x-before[axis]/2);
   })));
   assert(Math.max(...deltas)<=1,'landmark '+kind+' '+JSON.stringify(deltas));return deltas;
  }
  const deltas={reopened:verify(reopened),recall:verify(recall),tab:verify(tab)};
  await p.setViewportSize(short);const center=await settled();deltas.center=verify(center);await shot(kind+'-center');
  const toggle=()=>click('原始取景');
  await toggle();const extent=await settled();await shot(kind+'-extent');
  const ratio=Math.min(center.width/before.width,center.height/before.height);
  near(extent.width,ratio*before.width,'width');near(extent.height,ratio*before.height,'height');
  near(extent.margins[0],extent.margins[1],'side margins');assert(extent.margins[0]>40);
  deltas.extent=verify(extent,ratio);
  await p.setViewportSize(narrow);const vertical=await settled();await shot(kind+'-vertical');
  near(vertical.margins[2],vertical.margins[3],'top/bottom margins');assert(vertical.margins[2]>40);
  near(vertical.height/vertical.scale,before.height/before.scale,'height extent');
  near(vertical.width/vertical.scale,before.width/before.scale,'width extent');
  deltas.vertical=verify(vertical,vertical.scale/before.scale);
  await toggle();const reset=await settled();deltas.reset=verify(reset);
  await p.setViewportSize(normal);const back=await settled();deltas.back=verify(back);
  results[kind]={name,target:target.name,before,reopened,recall,tab,center,extent,vertical,reset,back,deltas};
  fs.writeFileSync(path.join(dir,'precision.json'),JSON.stringify(results,null,2));
  console.log('PASS',kind,JSON.stringify(deltas));await p.close();
 }
 try{
  await server.listen();
  b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  for(const k of Object.keys(config))await test(k);
  assert.deepEqual(errors,[]);console.log('PASS stable cameras and margins in Chrome',b.version());
 }catch(e){console.error(e);process.exitCode=1;if(p&&!p.isClosed())await shot('failure')}
 finally{await b?.close();await server.close()}
})();
