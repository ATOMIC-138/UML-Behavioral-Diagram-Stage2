// Group C Assignment 2: real browser acceptance (Playwright-core + Chromium).
// CHROME_PATH=/usr/bin/chromium node tests/browser/a2-transition-analysis.mjs
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { preview, createServer } from 'vite';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const baseline=process.env.A2_BASELINE_ROOT;
const server=baseline
  ? await createServer({root:baseline,server:{host:'127.0.0.1',port:0}})
  : await preview({preview:{host:'127.0.0.1',port:0}});
if(baseline) await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true});
const context=await browser.newContext({viewport:{width:1600,height:1000}});
const errors=[];
context.on('page',p=>{p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());p.setDefaultTimeout(15000);});
const page=await context.newPage();
const url='http://127.0.0.1:'+server.httpServer.address().port;
const workspace=p=>p.locator('.workspace-slot:not([hidden])');
const registry=p=>workspace(p).locator('.panel-card').filter({has:p.getByRole('heading',{name:'Reference Registry',exact:true})});
const label=(p,id)=>workspace(p).locator('[data-edge-label-id="'+id+'"]');
const say=x=>console.log('PASS '+x);
const screenshot=async(p,name)=>{
  if(!process.env.A2_SCREENSHOTS)return;
  await mkdir(process.env.A2_SCREENSHOTS,{recursive:true});
  await p.screenshot({path:process.env.A2_SCREENSHOTS+'/'+name+'.png'});
};
const openFile=async(p,name,data)=>{
  await p.getByLabel('Open File (Smart)').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
};
const save=async(p,button)=>{
  const [file]=await Promise.all([p.waitForEvent('download'),button.click()]);
  return JSON.parse(await readFile(await file.path(),'utf8'));
};
const saveDiagram=p=>save(p,workspace(p).locator('[data-save-json]'));
const saveProject=p=>save(p,p.getByRole('button',{name:'Save Project',exact:true}));
const popup=async(p,button)=>{
  const [child]=await Promise.all([p.waitForEvent('popup'),button.click()]);
  await workspace(child).locator('.diagram-canvas').waitFor();
  return child;
};
const manage=async p=>{
  const panel=registry(p);
  if(!(await panel.getByRole('button',{name:'Save Reference',exact:true}).isVisible())) await panel.getByRole('button',{name:'Manage References'}).click();
  return panel;
};
const row=(panel,name)=>panel.getByText(name,{exact:true}).locator('..');
const openRegistered=async(p,name)=>popup(p,row(await manage(p),name).getByRole('button',{name:'Open',exact:true}));
const setRef=async(p,name,source)=>{
  const panel=await manage(p);
  await panel.locator('input').fill(name);
  await panel.locator('textarea').fill(source);
  await panel.getByRole('button',{name:'Save Reference',exact:true}).click();
  await p.getByRole('status').filter({hasText:'Reference saved.'}).waitFor();
};
const menu=async(p,id)=>{
  await label(p,id).click({button:'right'});
  const m=workspace(p).getByRole('menu',{name:'Transition Label',exact:true});
  await m.waitFor();
  return m;
};
const behavior=async(p,id)=>{
  const m=await menu(p,id);
  await m.getByRole('menuitem',{name:'Behavior',exact:true}).click();
  return m;
};
try{
  await page.goto(url);
  await page.locator('#sample-select option').first().waitFor({state:'attached'});
  const fixture=JSON.parse(await readFile(new URL('../../fixtures/group-c-hover-inspection.json',import.meta.url),'utf8'));
  fixture.format='state-machine-diagram';
  fixture.metadata={modelId:'a2-browser-model',referenceDefinitions:[
    {name:'DispatchProcess',processAlgebra:'(on[signal["start"]] guard[ready], pre["begin()"] post["end()"], name["Validate"], behavior[ref ValidateOrder]) >> C'},
    {name:'ValidateOrder',processAlgebra:'(-, -, behavior[Order.validate(In: order)]) >> C'},
    {name:'RecordProc',processAlgebra:'i1 . C'},
  ]};
  fixture.meta={context:{interactions:{i1:{label:'Old'}},definitions:{RecordProc:{kind:'SMD',source:'i1 . C',context:{smdRecords:{version:1,states:{inner:{label:'Original inner state'}},usages:{i1:{state:'inner'}}}}}}}};
  fixture.edges.find(e=>e.id==='inherited').interaction.behavior.paRef='DispatchProcess';
  await openFile(page,'a2.smd.json',fixture);
  await label(page,'guarded').waitFor();
  const m=await menu(page,'guarded');
  assert.ok(await m.getByRole('menuitem',{name:/Format \/ Line Breaks/}).isVisible());
  if(baseline){
    assert.equal(await m.getByRole('menuitem',{name:'Behavior',exact:true}).count(),0);
    console.log('REPRODUCED baseline: right-click label has Group L formatting, no Behavior inspection entry');
    await screenshot(page,'baseline-label-menu');
    await page.keyboard.press('Escape');
    const first=await openRegistered(page,'RecordProc');
    await first.locator('[data-node-id="state:inner"]').waitFor();
    await setRef(first,'RecordProc','i1 >> i1 . C');
    await first.close();
    const again=await openRegistered(page,'RecordProc');
    await again.locator('[data-node-id="state:inner"]').waitFor();
    const saved=await saveDiagram(again);
    assert.equal(saved.meta.source,'i1 . C');
    console.log('REPRODUCED baseline: child saved changed expression, parent reopened stale original context');
  } else {
    await page.keyboard.press('Escape');
    const conditions=workspace(page).locator('[data-transition-label="condition"]').filter({hasText:'requestReceived'});
    await conditions.hover();
    assert.match(await conditions.locator('title').textContent(),/requestReceived.*\nGuard: request.isValid/);
    const action=workspace(page).locator('[data-transition-label="action"]').filter({hasText:'auditStart()'});
    await action.hover();
    for(const value of ['auditStart()','checkRequest','validate(request)','auditEnd()']) assert.ok((await action.locator('title').textContent()).includes(value));
    say('01–02 condition/action hover structured fields');
    let bm=await behavior(page,'missing');
    for(const value of ['Precode','Name','Behavior','Postcode']) assert.ok((await bm.locator('dl').textContent()).includes(value));
    assert.equal(await bm.locator('dd').filter({hasText:/^\s*-\s*$/}).count(),3);
    say('03 absent fields display dash');
    await page.keyboard.press('Escape');
    bm=await behavior(page,'guarded');
    assert.ok(await bm.getByRole('menuitem',{name:/Format \/ Line Breaks/}).isVisible());
    assert.ok(await bm.getByText('validate(request)',{exact:true}).isVisible());
    assert.equal(await bm.getByRole('button',{name:'validate(request)',exact:true}).count(),0);
    await screenshot(page,'corrected-behavior-menu');
    say('04–05 label Behavior context menu with operation signature; Group L formatting still present');
    await bm.getByRole('menuitem',{name:'Edit Interaction Name...'}).click();
    await bm.getByLabel('Interaction name').fill('Renamed request');
    await bm.getByRole('button',{name:'Save name'}).click();
    await label(page,'guarded').getByText('Renamed request',{exact:true}).waitFor();
    say('08 name editing updates transition label');
    bm=await behavior(page,'process-reference');
    const child=await popup(page,bm.getByRole('button',{name:'ref DispatchProcess',exact:true}));
    await label(child,'e0').waitFor();
    const nestedMenu=await behavior(child,'e0');
    assert.match(await nestedMenu.locator('dl').textContent(),/begin\(\).*Validate.*ref ValidateOrder.*end\(\)/s);
    const nested=await popup(child,nestedMenu.getByRole('button',{name:'ref ValidateOrder',exact:true}));
    await label(nested,'e0').waitFor();
    const nestedData=await saveDiagram(nested);
    assert.match(nestedData.edges[0].interaction.behavior.signature,/Order\s*\.\s*validate/);
    say('06–07, 11 reference opens separate editor and nested reference retains metadata');
    await nested.close();
    await setRef(child,'DispatchProcess','(-, -, name["Updated child"], behavior[ref ValidateOrder]) >> C');
    await child.close();
    assert.ok(await label(page,'guarded').isVisible());
    bm=await behavior(page,'inherited');
    const second=await popup(page,bm.getByRole('button',{name:'ref DispatchProcess',exact:true}));
    await label(second,'e0').getByText('Updated child',{exact:true}).waitFor();
    await second.close();
    say('10,12–13 both occurrences resolve same latest saved definition; child closing leaves parent intact');
    // Rich record-backed definition: native editor save, not merely registry text edit.
    const record=await openRegistered(page,'RecordProc');
    await record.locator('[data-node-id="state:inner"]').click();
    await record.getByRole('complementary',{name:'屬性'}).getByLabel('名稱',{exact:true}).fill('Updated inner state');
    await record.locator('[data-node-label-id="state:inner"]').getByText('Updated inner state',{exact:true}).waitFor();
    await saveDiagram(record);
    await record.close();
    const fresh=await openRegistered(page,'RecordProc');
    await fresh.locator('[data-node-label-id="state:inner"]').getByText('Updated inner state',{exact:true}).waitFor();
    await fresh.close();
    say('12 native child Save JSON persists rich records and stable state ID to parent');
    // Missing target: add an unresolved named behavior in the existing fixture via separate child.
    await setRef(page,'MissingProbe','(-, -, behavior[ref DoesNotExist]) >> C');
    const missing=await openRegistered(page,'MissingProbe');
    await label(missing,'e0').waitFor();
    bm=await behavior(missing,'e0');
    await bm.getByRole('button',{name:'ref DoesNotExist',exact:true}).click();
    await missing.getByRole('status').filter({hasText:'Reference "DoesNotExist" was not found.'}).waitFor();
    await missing.close();
    say('09 missing definition shows useful error, no empty popup');
    const file=await saveProject(page);
    const modules = await createServer({
      configFile: false,
      server: { middlewareMode: true, hmr: false }
    });

    let project;
    try {
      const { decodeProjectFile } =
        await modules.ssrLoadModule('/src/shared/projectDocument.ts');
      project = decodeProjectFile(file).project;
    } finally {
      await modules.close();
    }

    const smd = project.diagrams['state-machine'];
    assert.equal(smd.metadata.modelId, 'a2-browser-model');
    assert.equal(smd.edges.find(e => e.id === 'guarded').interaction.behavior.name, 'Renamed request');
    await page.evaluate(()=>localStorage.clear());
    await page.reload();
    await page.locator('#sample-select option').first().waitFor({state:'attached'});
    await openFile(page,'a2.project.json',file);
    await label(page,'guarded').getByText('Renamed request',{exact:true}).waitFor();
    const restored=await openRegistered(page,'RecordProc');
    await restored.locator('[data-node-label-id="state:inner"]').getByText('Updated inner state',{exact:true}).waitFor();
    await restored.close();
    const restoredLegacy=await openRegistered(page,'DispatchProcess');
    await label(restoredLegacy,'e0').getByText('Updated child',{exact:true}).waitFor();
    await restoredLegacy.close();
    say('14 application reload + project reopen with cleared storage preserves named definitions, rename and rich records');
    assert.deepEqual(errors,[]);
  }
}finally{
  await browser.close();
  if(baseline) await server.close(); else await new Promise(resolve=>server.httpServer.close(resolve));
}
