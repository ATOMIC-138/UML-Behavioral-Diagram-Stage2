import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync,existsSync,statSync } from 'node:fs';
import { resolve,sep,extname } from 'node:path';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright-core');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,...(!process.env.CHROME_PATH && {channel:'chrome'})});
try {
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  page.setDefaultTimeout(12000);
  const url=process.argv.includes('--static')?'http://localhost:4173/':process.argv[2]??'http://127.0.0.1:4173';
  if(process.argv.includes('--static')){
    const root=resolve('dist'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
    await page.route('http://localhost:4173/**',async route=>{
      const pathname=decodeURIComponent(new URL(route.request().url()).pathname);
      const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
      if(!path.startsWith(root+sep)||!existsSync(path)||!statSync(path).isFile())return route.fulfill({status:404,body:'not found'});
      return route.fulfill({path,...(types[extname(path)]?{contentType:types[extname(path)]}:{})});
    });
  }
  await page.goto(url);await page.waitForFunction(()=>document.querySelector('#sample-select')?.options.length>1);
  await page.getByRole('tab',{name:/^Activity Diagram/}).click();
  const manager=page.locator('details').filter({has:page.getByText('Shared Libraries',{exact:true})}).first();
  const expand=async()=>{if(!await manager.evaluate(e=>e.open))await manager.locator('summary').first().click();};
  const click=name=>manager.getByRole('button',{name,exact:true}).click();
  const save=async()=>{
    const [f]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save Project',exact:true}).click()]);
    return JSON.parse(readFileSync(await f.path(),'utf8'));
  };
  const open=async(project,name)=>{
    await page.getByLabel('Open File (Smart)').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await page.locator('.app-notice').filter({hasText:'Opened project "'+name+'"'}).waitFor();
  };
  await expand(); await click('Preview Station example');await click('Commit import');
  await manager.locator('select').first().selectOption('interactions');
  const base=await save(), lib=base.sharedLibraries.exchange;
  await click('New record');
  const behavior=lib.interactions.find(i=>i.id==='I1');
  // Create the alternative in the manager, so it is in the native cache when the PA is projected.
  await manager.getByLabel('Record JSON').fill(JSON.stringify({...behavior,id:'I2',name:'Read replacement'}));
  await click('Save record');
  await manager.locator('summary').first().click();
  const ad=page.locator('.activity-workspace');
  await ad.locator('[data-action=process-algebra]').click();
  await ad.locator('#ad-library').selectOption('P2');await ad.locator('#ad-read').click();await ad.locator('#pa-load').click();
  assert.equal(await ad.locator('#pa-error').textContent(),'');
  const initial=await save();
  const work=initial.diagrams.activity;
  initial.views.push({...work,version:1,id:'saved-ad',name:'Saved Activity',projectId:initial.projectId});
  initial.parked.push({id:'parked-ad',work:structuredClone(work)});
  await open(initial,'activity-reassignment.project.json');
  await expand();await manager.locator('select').first().selectOption('usages');await click('i1');
  const panel=manager.getByRole('region',{name:'Usage reassignment'});
  await panel.getByLabel('Replacement interaction').selectOption('I2');
  await panel.getByLabel('Replacement condition').selectOption('C2');
  await click('Preview reassignment');
  const impact=panel.getByRole('region',{name:'Reassignment impact'});
  await impact.waitFor().catch(async e=>{console.error(await panel.innerText());throw e;});
  assert.match(await impact.innerText(),/Saved Activity/);assert.match(await impact.innerText(),/parked/);
  await click('Confirm reassignment');
  const changed=await save();
  function check(project,interactionId,conditionId){
    const usage=project.sharedLibraries.exchange.usages.find(u=>u.id==='U1');
    assert.equal(usage.interactionId,interactionId);assert.equal(usage.conditionId,conditionId);
    for(const target of [project.diagrams.activity,project.views[0],project.parked[0].work]){
      const revision=project.revisions.find(r=>r.revisionId===target.revisionId);
      const matches=revision.drawing.nodes.filter(n=>['S1','S3'].includes(n.usageId));
      assert.equal(matches.length,2);
      for(const n of matches){assert.equal(n.libraryBinding.interactionId,interactionId);assert.equal(n.libraryBinding.conditionId,conditionId);}
      assert.equal(revision.process.source.context.library.usages.find(u=>u.id==='U1').interactionId,interactionId);
    }
  }
  check(changed,'I2','C2');
  await click('Undo reassignment');check(await save(),'I1','C1');
  await click('Redo reassignment');check(await save(),'I2','C2');
  await open(changed,'activity-reassignment-reopened.project.json');check(await save(),'I2','C2');
  assert.deepEqual(errors,[]);
  console.log('PASS native AD live/named/parked reassign, guard binding, undo/redo, project save/reopen');
}finally{await browser.close();}
