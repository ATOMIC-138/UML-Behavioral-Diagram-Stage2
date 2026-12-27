// Production UI, project persistence and fresh generation from the saved exchange.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {chromium} = require('playwright-core');
const prefix=process.env.AFO_BROWSER_ARTIFACT_PREFIX;
const record=async(name,value)=>{if(prefix)await fs.writeFile(prefix+'-'+name+'.json',JSON.stringify(value,null,2))};
(async()=>{
 const server=await (await import('vite')).preview({preview:{host:'127.0.0.1',port:0}});
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  let page=await browser.newPage({viewport:{width:1680,height:1120}});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0],{timeout:90000});
  await page.getByRole('tab',{name:/^Sequence Diagram/}).click();
  let root=page.locator('.workspace-slot:not([hidden])');
  const btn=name=>root.getByRole('button',{name,exact:true});
  async function save(button){
   const [file]=await Promise.all([page.waitForEvent('download'),button.click()]);
   return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  const project=()=>save(page.getByRole('button',{name:'Save Project',exact:true}));
  const doc=()=>save(btn('Save JSON'));

  const fixture=(await import('../../../fixtures/afo/officialLibrary.js')).officialInput();
  fixture.model.participants.push({id:'c',label:'C'});
  const lib=fixture.model.library;
  lib.structure.push({id:'op-dispatch',kind:'operation',name:'dispatch'},{id:'sig-status',kind:'signal',name:'Status'});
  // Reuse the actual site records while authoring a nested process.
  fixture.algebra=lib.processes[0].expression='i1 seq (i1 alt[left,right] i2)';
  const last=lib.usages[1].sites[0];
  last.start=fixture.algebra.lastIndexOf(last.token);
  last.end=last.start+last.token.length;
  lib.processes[0].context={participants:fixture.model.participants};
  await root.locator('input[aria-label="Open JSON"]').setInputFiles({name:'input.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  async function generate(){
   await root.getByLabel('Generate SD from Process Library').selectOption('p');
   await btn('Fit to View').click();
   await root.locator('.uml-message[data-id="s1"]').first().waitFor();
  }
  await generate();
  const label=id=>root.locator('.uml-message[data-id="'+id+'"] .dsd-message-label').first();
  const dialog=page.getByRole('dialog',{name:/Edit Interaction/});
  const field=name=>dialog.getByLabel(name,{exact:typeof name==='string'});
  const submit=async()=>{
   await dialog.getByRole('button',{name:/Save interaction/}).click();
   try{await dialog.waitFor({state:'hidden'})}catch(e){console.log(await dialog.innerText());throw e}
  };
  await record('original',await doc());
  await root.locator('.dsd-fragment-handle').nth(1).click();
  await page.getByLabel('Operand 2 guard (optional)',{exact:true}).fill('deferred');
  await page.getByRole('button',{name:'Update Fragment'}).click();
  await record('nested',await project());
  await label('s1').dblclick();
  await field(/Edit scope/).selectOption('definition');
  await field(/UML Message Sort/).selectOption('asynchronous');
  await field('Operation').fill('dispatch');
  await field('Operation ID').fill('op-dispatch');
  await submit();
  const shared=await project();
  await record('definition',shared);
  console.log('definition',shared.sharedLibraries.exchange.interactions);
  await label('s1').dblclick();
  await field(/Edit scope/).selectOption('use');
  await field(/Callee \/ Receiver/).selectOption('c');
  await field(/Guard/).fill('accepted');
  await field(/Arguments, comma/).fill('parcel');
  await field(/Result destination/).fill('receipt');
  await submit();
  await label('s2').dblclick();
  await field(/Edit scope/).selectOption('use');
  await field(/UML Message Sort/).selectOption('signal');
  const signalId=field('Signal ID');
  await signalId.fill('sig-status');
  await field(/Payload, comma/).fill('status');
  await submit();
  const edited=await doc();
  await record('edited',edited);
  assert.deepEqual(edited.messages.map(m=>m.id),['s1','s2','s3']);
  const beforeMove=await project();
  const originalExchange=beforeMove.sharedLibraries.exchange;
  await record('before-move',beforeMove);
  const pos=await label('s1').boundingBox();
  await page.mouse.move(pos.x+pos.width/2,pos.y+pos.height/2);
  await page.mouse.down();
  await page.mouse.move(pos.x+pos.width/2,pos.y+pos.height/2+16,{steps:6});
  await page.mouse.up();
  const moved=await doc();
  await record('moved',moved);
  const saved=await project();
  await record('saved',saved);
  const exchange=saved.sharedLibraries.exchange;
  await record('exchange',exchange);
  assert.notEqual(moved.messages[0].y,edited.messages[0].y);
  assert.deepEqual(exchange,originalExchange);
  for(const [phase,input] of [['before',beforeMove],['after',saved]]){
    // Open the exact project in a new browser context and replace the drawing with an unrelated preset.

    page=await browser.newPage({viewport:{width:1680,height:1120}});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.goto(server.resolvedUrls.local[0],{timeout:90000});
    await page.getByRole('tab',{name:/^Sequence Diagram/}).click();
    root=page.locator('.workspace-slot:not([hidden])');
    await page.locator('.activity-workspace').getByText(/引擎已就緒/).waitFor({state:'attached'});
    page.on('dialog',d=>d.accept());
    page.on('console',m=>{if(m.type()==='error') console.log(m.text())});
    await page.getByLabel('Open File (Smart)').setInputFiles({name:'clean.project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});
    await page.getByRole('tab',{name:/^Sequence Diagram/}).click();
    await page.locator('.global-banner').filter({hasText:'clean.project.json'}).waitFor();
    try{await page.getByLabel('Generate SD from Process Library').locator('option[value="p"]').waitFor({state:'attached'})}catch(e){console.log((await page.locator("body").innerText()).slice(0,1200),errors);throw e}
    await root.locator('select').filter({has:page.locator('option',{hasText:'Pretty / Workflow'})}).first().selectOption({label:'5. Pretty / Workflow (Order Fulfillment)'});
    await root.locator('.uml-message[data-id="s1"]').first().waitFor({state:'detached'});
    assert.equal(await root.locator('.uml-message[data-id="s1"]').count(),0);
    await generate();
    const fresh=await doc();
    await record('fresh-'+phase,fresh);
    assert.deepEqual(fresh.messages.map(m=>m.usageId),['s1','s2','s3']);
    assert.equal(fresh.meta.context.interactions.read.operation,'dispatch');
    assert.equal(fresh.messages[1].guard,'ready');
    assert.deepEqual(fresh.messages[2].arguments,['z']);
    if(prefix){
      const [download]=await Promise.all([page.waitForEvent('download'),btn('Export SVG').click()]);
      const svg=await fs.readFile(await download.path(),'utf8');
      assert.doesNotMatch(svg,/NaN|undefined/);
      await fs.writeFile(prefix+'-'+phase+'.svg',svg);
    }
    if(prefix)await page.screenshot({path:prefix+'-'+phase+'.png'});
    assert.equal(exchange.interactions.find(r=>r.id==='read').operation,'dispatch');
    assert.deepEqual(fresh.messages.map(m=>m.id),['s1','s2','s3']);
    const [call,signal,other]=fresh.messages;
    assert.equal(call.receiver,'c');
    assert.equal(call.guard,'accepted');
    assert.equal(call.operationRefId,'op-dispatch');
    assert.deepEqual(call.arguments,['parcel']);
    assert.equal(fresh.meta.afo.records.find(r=>r.id==='s1').overrides.returnValue,'receipt');
    assert.equal(signal.asyncKind,'signal');
    assert.equal(signal.signalRefId,'sig-status');
    assert.deepEqual(signal.payload,['status']);
    assert.equal(signal.operationRefId,undefined);
    assert.equal(other.operationRefId,'op-dispatch');
    assert.equal(other.receiver,'a');
    assert.equal(edited.messages[2].sender,'b');
    assert.equal(edited.messages[2].receiver,'a');

    assert.deepEqual(fresh.fragments.find(f=>f.type==='alt').operands.map(o=>o.guard),['left','deferred']);
    const semantics=sd=>sd.messages.map(({id,siteId,usageId,sender,receiver,guard,asyncKind,operationRefId,signalRefId,arguments:args,payload})=>
      ({id,siteId,usageId,sender,receiver,guard,asyncKind,operationRefId,signalRefId,args,payload}));
    assert.deepEqual(semantics(edited),semantics(moved));
    assert.deepEqual(semantics(fresh),semantics(moved));
    for(const [index,sort,id,actual] of [[0,'asynchronous','op-dispatch','parcel'],[1,'signal','sig-status','status']]){
      await label(index?'s2':'s1').dblclick();
      const reopened=page.getByRole('dialog',{name:/Edit Interaction/});
      assert.ok((await reopened.innerText()).includes(index?'Message s2':'Message s1'));
      assert.equal(await reopened.getByLabel(/UML Message Sort/).inputValue(),sort);
      assert.equal(await reopened.getByLabel(index?'Signal ID':'Operation ID',{exact:true}).inputValue(),id);
      assert.equal(await reopened.getByLabel(index?/Payload, comma/:/Arguments, comma/).inputValue(),actual);
      if(!index)assert.equal(await reopened.getByLabel(/Result destination/).inputValue(),'receipt');
      if(prefix)await page.screenshot({path:prefix+'-'+phase+'-'+sort+'.png'});
      await reopened.getByRole('button',{name:'Close',exact:true}).click();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS SD definition, use, project reopen and fresh IUT generation',phase,'label drag');
  }
 } finally {await browser.close();await server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
