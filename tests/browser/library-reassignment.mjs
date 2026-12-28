import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, sep, extname } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({channel:'chrome',headless:true});
const localStatic = process.argv.includes('--static');
const url = localStatic ? 'http://localhost:4173/' : process.argv[2] ?? 'http://127.0.0.1:4173';
const errors=[];
try {
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(error.message));
  // Optional offline mode: serve only the already-built dist files through
  // Playwright's in-process request fixture; no loopback server is needed.
  if (localStatic) {
    const root=resolve('dist');
    const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
    await page.route('http://localhost:4173/**',async route=>{
      const pathname=decodeURIComponent(new URL(route.request().url()).pathname);
      const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
      if(!path.startsWith(root+sep)||!existsSync(path)||!statSync(path).isFile())return route.fulfill({status:404,body:'not found'});
      return route.fulfill({path,...(types[extname(path)]?{contentType:types[extname(path)]}:{})});
    });
  }
  await page.goto(url);
  await page.waitForFunction(()=>document.querySelector('#sample-select')?.options.length>1).catch(async e=>{console.error('Page errors:',errors);console.error((await page.locator('body').innerText()).slice(0,1000));throw e;});
  const manager=page.locator('details').filter({has:page.getByText('Shared Libraries',{exact:true})}).first();
  const expand=async()=>{if(!await manager.evaluate(e=>e.open))await manager.locator('summary').first().click();};
  const click=name=>manager.getByRole('button',{name,exact:true}).click();
  const save=async()=>{
    const [f]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save Project',exact:true}).click()]);
    return JSON.parse(readFileSync(await f.path(),'utf8'));
  };
  const open=async(project,name)=>{
    page.once('dialog',d=>d.accept());
    await page.getByLabel('Open File (Smart)').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await page.locator('.app-notice').waitFor(); console.log('OPEN NOTICE',await page.locator('.app-notice').innerText());
    await page.locator('.app-notice').filter({hasText:'Opened project "'+name+'"'}).waitFor();
  };
  await expand();
  await click('Preview Station example');
  await click('Commit import');
  await page.getByRole('tab',{name:/^Sequence Diagram/}).click();
  const base=await save();
  const library=base.sharedLibraries.exchange;
  const interaction=library.interactions.find(i=>i.id==='I1');
  library.interactions.push({...interaction,id:'I2',name:'Read replacement'});
  // Project revisions with stable SD message site identity, both a named and a parked view.
  const work=base.diagrams.sequence;
  const revision=base.revisions.find(r=>r.revisionId===work.revisionId);
  const message=revision.drawing.messages[0];
  message.siteId='browser-sd-site';
  message.guard='enabled';
  library.usages.find(u=>u.id==='U1').sites.push({id:message.siteId,diagram:'SD',diagramId:revision.drawing.diagramId,element:message.id});
  assert.ok(work.camera);
  base.views.push({...work,version:1,id:'assignment4-view',name:'Saved SD',projectId:base.projectId});
  base.parked.push({id:'assignment4-parked',work:structuredClone(work)});
  await open(base,'reassignment.project.json');
  await expand();
  await manager.locator('select').first().selectOption('usages');
  await click('i1');
  const panel=manager.getByRole('region',{name:'Usage reassignment'});
  const raw=manager.getByLabel('Record JSON');
  const old=JSON.parse(await raw.inputValue());
  await raw.fill(JSON.stringify({...old,interactionId:'I2'}));
  await click('Save record');
  await manager.getByText(/Discard the draft and use Preview reassignment/).waitFor();
  assert.equal(await panel.getByRole('button',{name:'Preview reassignment'}).isDisabled(),true);
  await click('Discard draft');
  await panel.getByLabel('Replacement interaction').selectOption('I2');
  await panel.getByLabel('Replacement condition').selectOption('C2');
  await click('Preview reassignment');
  const impact=panel.getByRole('region',{name:'Reassignment impact'});
  await impact.waitFor();
  assert.match(await impact.innerText(),/5 verified locations/);
  assert.match(await impact.innerText(),/Saved SD/);
  assert.match(await impact.innerText(),/parked/);
  await click('Cancel reassignment');
  assert.deepEqual((await save()).sharedLibraries.exchange.usages,library.usages);
  await click('Preview reassignment');
  await click('Confirm reassignment');
  const changed=await save();
  assert.deepEqual(changed.sharedLibraries.exchange.usages.find(u=>u.id==='U1'),{...library.usages.find(u=>u.id==='U1'),interactionId:'I2',conditionId:'C2'});
  await click('Undo reassignment');
  assert.deepEqual((await save()).sharedLibraries.exchange.usages,library.usages);
  await click('Redo reassignment');
  assert.deepEqual((await save()).sharedLibraries.exchange.usages,changed.sharedLibraries.exchange.usages);
  await open(changed,'reassigned-reopened.project.json');
  await expand();
  await manager.locator('select').first().selectOption('usages');
  await click('i1');
  assert.equal(await panel.getByLabel('Replacement interaction').inputValue(),'I2');
  assert.equal(await panel.getByLabel('Replacement condition').inputValue(),'C2');
  assert.equal(await panel.getByRole('button',{name:'Undo reassignment'}).isDisabled(),true);
  // A site found only in unopened named/parked revisions is still included.
  const archiveOnly=structuredClone(base);
  const active=archiveOnly.diagrams.sequence;
  const newRevision=structuredClone(archiveOnly.revisions.find(r=>r.revisionId===active.revisionId));
  newRevision.revisionId='unbound-active-revision';
  delete newRevision.drawing.messages[0].siteId;
  archiveOnly.revisions.push(newRevision);
  active.revisionId=newRevision.revisionId;
  await open(archiveOnly,'archive-only.project.json');
  await expand();
  await manager.locator('select').first().selectOption('usages');
  await click('i1');
  await panel.getByLabel('Replacement condition').selectOption('C2');
  await click('Preview reassignment');
  await impact.waitFor();
  assert.match(await impact.innerText(),/4 verified locations/);
  assert.doesNotMatch(await impact.innerText(),/SD · current/);
  await click('Confirm reassignment');
  const archived=await save();
  assert.equal(archived.sharedLibraries.exchange.usages.find(u=>u.id==='U1').conditionId,'C2');
    
  const replacementCondition=library.conditions.find(c=>c.id==='C2');
  assert.ok(replacementCondition);
  
  const savedView=archived.views.find(v=>v.id==='assignment4-view');
  const parkedView=archived.parked.find(v=>v.id==='assignment4-parked');
  
  assert.ok(savedView);
  assert.ok(parkedView);
  
  const getMessage=revisionId=>{
    const revision=archived.revisions.find(r=>r.revisionId===revisionId);
    assert.ok(revision);
    const updatedMessage=revision.drawing.messages.find(m=>m.id===message.id);
    assert.ok(updatedMessage);
    return updatedMessage;
  };
  
  for(const revisionId of [
    savedView.revisionId,
    parkedView.work.revisionId
  ]){
    const updatedMessage=getMessage(revisionId);
    assert.equal(updatedMessage.siteId,message.siteId);
    assert.equal(updatedMessage.guard,replacementCondition.guard);
  }
  
  const currentMessage=getMessage(archived.diagrams.sequence.revisionId);
  assert.equal(currentMessage.siteId,undefined);
  assert.equal(currentMessage.guard,message.guard);
  
  assert.deepEqual(errors,[]);
  console.log('PASS cross-workspace impact, cancel, confirmed reassignment, undo/redo and project reopen');
} finally {await browser.close();}
