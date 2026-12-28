import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {resolve,sep,extname} from 'node:path';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright-core');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,...(!process.env.CHROME_PATH&&{channel:'chrome'})});
try {
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  page.setDefaultTimeout(15000);
  const url=process.argv.includes('--static')?'http://localhost:4173/':process.argv[2]??'http://127.0.0.1:5173/';
  if(process.argv.includes('--static')){
    const root=resolve('dist'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
    await page.route('http://localhost:4173/**',async route=>{
      const pathname=decodeURIComponent(new URL(route.request().url()).pathname);
      const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
      if(!path.startsWith(root+sep)||!existsSync(path)||!statSync(path).isFile())return route.fulfill({status:404,body:'not found'});
      return route.fulfill({path,...(types[extname(path)]?{contentType:types[extname(path)]}:{})});
    });
  }
  await page.goto(url);
  await page.waitForFunction(()=>document.querySelector('#sample-select')?.options.length>1);
  const open=async(project,name)=>{
    await page.getByLabel('Open File (Smart)').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await page.locator('.app-notice').filter({hasText:'Opened project "'+name+'"'}).waitFor();
  };
  const save=async()=>{
    const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save Project',exact:true}).click()]);
    return JSON.parse(readFileSync(await file.path(),'utf8'));
  };
  const demo=JSON.parse(readFileSync(new URL('../../examples/group-c-libraries/StationDemo.project.json',import.meta.url),'utf8'));
  await open(demo,'StationDemo.project.json');
  const manager=page.locator('details').filter({has:page.getByText('Shared Libraries',{exact:true})}).first();
  const expand=async()=>{if(!await manager.evaluate(e=>e.open)) await manager.locator('summary').first().click();};
  await expand();
  await manager.locator('select').first().selectOption('conditions');
  await manager.getByRole('button',{name:'Enabled',exact:true}).click();
  const field=manager.getByLabel('Record JSON');
  const original=JSON.parse(await field.inputValue());
  await field.fill(JSON.stringify({...original,guard:'enabledAgain'}));
  await manager.getByRole('button',{name:'Save record',exact:true}).click();
  await manager.getByRole('button',{name:'Discard draft',exact:true}).waitFor({state:'hidden'});
  const project=await save();
  function getDrawing(project,kind){
    const entry=project.diagrams[kind];
    if(project.version===1)return entry;
    const revision=project.revisions.find(r=>r.revisionId===entry.revisionId);
    return revision.drawing;
  }
  function check(p){
    assert.equal(p.sharedLibraries.exchange.conditions.find(c=>c.id==='C1').guard,'enabledAgain');
    const sd=getDrawing(p,'sequence'), ad=getDrawing(p,'activity'), sm=getDrawing(p,'state-machine');
    assert.deepEqual(sd.messages.map(m=>m.siteId),['S1','S2','S3']);
    assert.equal(sd.messages.find(m=>m.siteId==='S1').guard,'enabledAgain');
    assert.equal(sd.messages.find(m=>m.siteId==='S2').guard,'retryAllowed');
    assert.equal(sd.messages.find(m=>m.siteId==='S3').guard,'enabledAgain');
    const actionIds=ad.nodes.filter(n=>['S1','S3'].includes(n.usageId)).map(n=>n.id);
    assert.equal(ad.edges.filter(e=>actionIds.includes(e.to)&&e.label==='[enabledAgain]').length,2);
    assert.equal(sm.edges.find(e=>e.id==='read-edge').guard,'enabledAgain');
    assert.deepEqual(p.sharedLibraries.structure.features.filter(f=>f.typeId==='B2').map(f=>f.id).sort(),['left','right']);
  }
  check(project);
  await open(project,'StationDemo-reopened.project.json');
  check(await save());
  assert.deepEqual(errors,[]);
  console.log('PASS Station demo: one central condition edit persisted across SD, AD, SMD and preserved BDD/IBD role identities');
}finally{await browser.close();}
