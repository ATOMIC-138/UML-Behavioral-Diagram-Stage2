const assert=require('node:assert/strict');
const fs=require('node:fs');
async function conditional(p,{ad,action,native,capture,fresh}){
 const root=ad(p),s=require('../activity/conditionalSample.cjs');
 const expected=s.context.options.dataBindings.structured[0].conditional;
 const dir=process.env.PHASE72;
 fs.mkdirSync(dir,{recursive:true});
 const errors=[];
 const frame='.region-hit[data-id="quote"]';
 const select=async report=>{
   const hit=await p.waitForFunction(selector=>{
     const el=document.querySelector(selector);
     if(!el)return false;
     const {x,y,width:w,height:h}=el.getBoundingClientRect();
     const points=[[x+23,y],[x,y+h/2],[x+w/2,y],[x+w,y+h/2],[x+w/2,y+h]];
     const i=points.findIndex(([a,b])=>document.elementFromPoint(a,b)?.closest(selector)===el);
     return i<0?false:{xy:points[i],original:points[0],index:i,box:[x,y,w,h],
       originalHit:document.elementFromPoint(...points[0])?.outerHTML.slice(0,135),
       ready:document.querySelector('.activity-workspace #doc-status').dataset.projectionPath}
   },frame);
   const point=await hit.jsonValue();
   report.hits.push(point);
   await p.mouse.click(...point.xy);
   await root.locator('#props [data-field="structuredPins"]').first().waitFor({state:'attached'});
   report.selection=await root.locator('#props [data-clause]').count();
   assert.equal(report.selection,2);
 };
 const graph=async()=> (await capture(p)).activityData.graph;
 for(let n=0;n<Number(process.env.REPEATS||15);n++){
   const row={n,cold:n%5===0,hits:[]};
   const trace=n%5===0;
   if(trace)await p.context().tracing.start({screenshots:true,snapshots:true});
   try{
     if(row.cold||errors.includes(n-1)){
       await p.reload({waitUntil:'domcontentloaded'});
       await p.getByText('Activity Diagram',{exact:true}).first().click();
       await root.locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
     }
     assert.equal(await native(p,s.source,s.context),'');
     const before=await graph();
     assert.deepEqual(before.regions.find(r=>r.id==='quote').conditional,expected);
     await select(row);
     const handle=await root.locator(frame).elementHandle();
     await root.locator('#props [data-clause=high] [data-cmd=clause-remove]').click();
     await root.locator('#props [data-cmd=apply-conditional]').click();
     const reduced=await graph();
     assert.deepEqual(reduced.regions.find(r=>r.id==='quote').members,['test-low','body-low']);
     await action(p,'undo');
     await p.waitForFunction(sel=>document.querySelector(sel)&&document.querySelector('[data-id="test-low"].node-hit'),frame);
     row.replaced=await handle.evaluate(el=>!el.isConnected);
     await select(row);
     assert.deepEqual(await graph(),before);
     await action(p,'redo');assert.deepEqual(await graph(),reduced);
     await action(p,'undo');assert.deepEqual((await fresh(p)).activityData.graph,before);
     row.ok=true;
   }catch(e){
     errors.push(n);row.failure=e.message.slice(0,400);
     await p.screenshot({path:dir+'/fail-'+n+'.png'});
   }finally{
     if(trace)await p.context().tracing.stop({path:dir+'/trace-'+n+'.zip'});
     fs.appendFileSync(dir+'/runs.jsonl',JSON.stringify(row)+'\n');
     console.log(n,row.ok,row.failure||'');
   }
 }
 assert.deepEqual(errors,[]);
}

async function traversal(p,h){
 await require('./activity-phase71.cjs').run71(p,h,{edge:async t=>{
   const station=structuredClone(require('../activity/phase7Cases.cjs').find(r=>r.id==='8.3'&&r.arm==='B').p);
   const b=station.context.options.dataBindings;
   b.structured[0].members.push('n2');
   b.interruptBindings[0].exitEdgeId='e2';
   await t.load(station.source,station.context);
   const targets=d=>d.edges.filter(e=>e.kind==='interrupt').map(e=>[e.id,e.triggerEdgeId,e.triggerUsageId]);
   for(const id of ['e1','e2','S2','']){
     const a=await t.get();
     await t.edge('e2');
     const usage=id==='S2';
     await t.field('select[data-field=interruptBinding]',id?JSON.stringify(usage?['group',id]:['group',null,id]):'');
     await t.trip('72-rebind-'+(id||'clear'),a,await t.get(),d=>{
       assert.deepEqual(targets(d),id?[['e2',usage?undefined:id,usage?id:undefined]]:[]);
       assert.equal(d.edges.find(e=>e.id==='e1').kind,'control');
     });
   }
   b.interruptBindings=[{regionId:'group',exitEdgeId:'e2',triggerEdgeId:'e1'}];
   const start=await t.load(station.source,station.context);
   for(const id of ['e2','e1']){
     await t.edge(id);
     const selector='.seg-handle[data-id="'+id+'"]';
     if(!await t.one(selector).count())continue;
     const horizontal=await t.one(selector).evaluate(el=>el.classList.contains('h'));
     await t.drag(selector,horizontal?0:34,horizontal?34:0);
     const routed=await t.get();
     assert.notDeepEqual(routed.edges,start.edges);
     assert.deepEqual(t.compare(routed),t.compare(start));
     await t.trip('72-traversal-route',start,routed);
     return;
   }
   assert.fail('No editable segment');
 }});
}

async function scopes(p,h){
 await p.getByText('Activity Diagram',{exact:true}).first().click();
 await h.ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
 p.setDefaultTimeout(8000);
 const project=JSON.parse((await h.saveProject(p)).toString());
 const lib=structuredClone(require('../../examples/group-c-libraries/LibraryExample.json'));
 const owner=lib.processes[1];
 const source=owner.expression='i1 seq i2 seq i1';
 Object.assign(lib.usages[0].sites[1],{start:14,end:16});
 Object.assign(lib.usages[1].sites[0],{start:7,end:9});
 lib.processes.push({...owner,id:'P3',scope:'other'});
 for(const u of lib.usages)u.sites.push(...u.sites.map(s=>({...s,id:s.id+'b',processId:'P3'})));
 project.sharedLibraries.exchange=lib;
 const inspector=p.locator('.process-inspector:has(#process-target-select)');
 async function open(data){
   await p.getByLabel('Open File (Smart)').setInputFiles({name:'scopes.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
   await p.getByText(/Opened project "scopes.json"/).waitFor();
   if(!await inspector.evaluate(el=>el.open))await inspector.locator('summary').first().click();
   await inspector.locator('#process-target-select').selectOption('AD');
 }
 await open(project);
 const select=inspector.locator('select').filter({has:p.locator('option[value=P3]')}).first();
 const prepare=inspector.getByText('設定 seq 弱序',{exact:true});
 const fields=inspector.locator('[data-weak-site]');
 await select.selectOption('P2');
 await prepare.click();
 await fields.first().fill('unsaved-draft');
 await select.selectOption('P3');
 assert.equal(await fields.count(),0);
 await prepare.click();
 assert.ok(!(await fields.first().inputValue()).includes('unsaved-draft'));
 for(const [i,v] of ['left','right','left'].entries())await fields.nth(i).fill(v);
 await inspector.getByText('確認動作相依',{exact:true}).click();
 const text=inspector.locator('textarea').nth(1);
 const ctx=JSON.parse(await text.inputValue());
 assert.deepEqual(Object.keys(ctx),['weakSequence']);
 assert.deepEqual(ctx.weakSequence.sites.map(s=>s.siteId),['S1b','S2b','S3b']);
 const saved=JSON.parse((await h.saveProject(p)).toString());
 assert.deepEqual(saved.sharedLibraries.exchange,lib);
 assert.equal(saved.sharedLibraries.processWorkspace.draft.processId,'P3');
 await p.reload({waitUntil:'domcontentloaded'});
 await open(saved);
 assert.deepEqual(JSON.parse(await text.inputValue()).weakSequence,ctx.weakSequence);
 if(!await text.isVisible())await inspector.locator('details summary').click();
 const before=await h.capture(p);
 for(const field of ['libraryId','processId']){
   const bad=structuredClone(ctx);
   delete bad.weakSequence.sites[0].usageId;
   bad.weakSequence.sites[0][field]='unrelated';
   await text.fill(JSON.stringify(bad));
   await inspector.getByText('Generate preview',{exact:true}).click();
   await inspector.locator('[role=status]').filter({hasText:/binding changed/i}).waitFor();
   const after=await h.capture(p);
   assert.deepEqual(after.nodes,before.nodes);
   assert.deepEqual(after.edges,before.edges);
   assert.deepEqual(JSON.parse((await h.saveProject(p)).toString()).sharedLibraries.exchange,lib);
   console.log('SAFE common without usageId',field);
 }
 await text.fill(JSON.stringify(ctx));
 const [popup]=await Promise.all([p.context().waitForEvent('page'),inspector.getByText('Generate preview',{exact:true}).click()]);
 try{
   await h.ad(popup).locator('#doc-status[data-projection-path=data]').waitFor({state:'attached'});
   const d=await h.capture(popup);
   assert.deepEqual(d.nodes.filter(n=>n.libraryBinding).map(n=>n.usageId),['S1b','S2b','S3b']);
 }finally{await popup.close()}
 await select.selectOption('P2');
 assert.ok(!(await text.inputValue()).includes('weakSequence'));
 await open(project);
 assert.ok(!(await text.inputValue()).includes('S1b'));
 console.log('PASS same-name scopes, draft restore, preview IDs and project switch',source);
}

async function bound(p,h){
 await require('./activity-phase71.cjs').run71(p,h,{nested:async t=>{
   const scenario=require('../activity/sharedHandlers.cjs')();
   scenario.context.notes=[{text:'Keep this',attachTo:'iFix'}];
   const {source,context}=scenario;
   const seed=JSON.parse(await h.saveProject(p));
   seed.sharedLibraries.exchange=context.library;
   await p.getByLabel('Open File (Smart)').setInputFiles({name:'nested.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(seed))});
   await p.getByText(/Opened project "nested.json"/).waitFor();
   await t.one('#doc-status[data-projection-path]').waitFor({state:'attached'});
   const original=JSON.parse(await h.saveProject(p));
   const untouched=original.sharedLibraries.exchange;
   assert.equal(untouched.libraryId,context.library.libraryId);
   const a=await t.load(source,context);
   const bindings=d=>d.nodes.filter(n=>n.libraryBinding).map(n=>[n.id,n.usageId,n.libraryBinding]);
   const check=d=>{
     assert.deepEqual(bindings(d),bindings(a));
     assert.equal(d.notes[0].text,'Keep this');
     assert.equal(d.notes[0].attachTo,a.notes[0].attachTo);
     assert.equal(d.nodes.find(n=>n.id===d.notes[0].attachTo).interaction,'iFix');
     assert.equal(d.edges.filter(e=>e.kind==='exception').length,1);
   };
   async function edit(index,op,changes={}){
     const panel=t.one('[data-handler-tools]');
     if(!await panel.evaluate(el=>el.open))await t.click('[data-handler-tools] summary');
     const row=panel.locator('[data-handler-row="'+index+'"]');
     for(const [key,v] of Object.entries(changes)){
       const f=row.locator('[data-h-'+key+']');
       if(key==='scope'||key==='kind')await f.selectOption(v);
       else await f.fill(v);
     }
     await row.locator('[data-op='+op+']').click();
     console.log('handler',op,await t.one('#toast').textContent());
     return t.get();
   }
   const b=await edit(1,'replace',{body:'iRetry . C'});
   await t.trip('72-body',a,b,d=>{check(d);assert.ok(d.nodes.some(n=>n.interaction==='iRetry'));});
   const c=await edit(0,'replace',{kind:'accept'});
   await t.trip('72-accept',b,c,d=>{check(d);assert.equal(d.edges.find(e=>e.handler?.kind==='accept').kind,'control');});
   const restored=await edit(0,'replace',{kind:'interrupt'});
   await t.trip('72-event',c,restored,d=>{check(d);assert.equal(d.edges.find(e=>e.handler?.event==='I1').kind,'interrupt');});
   const ambiguous=await edit(-1,'add',{kind:'accept',event:'I1',body:'iAudit . C'});
   assert.deepEqual(t.compare(ambiguous),t.compare(restored));
   const add=await edit(-1,'add',{kind:'accept',event:'I2',body:'iAudit . C'});
   await t.trip('72-add',restored,add,d=>{check(d);assert.equal(d.edges.filter(e=>e.handler).length,3);});
   const del=await edit(0,'remove');
   await t.trip('72-delete',add,del,d=>{check(d);assert.equal(d.edges.filter(e=>e.handler).length,2);});
   const rejected=await edit(1,'replace',{body:'i1 . C'});
   assert.deepEqual(t.compare(rejected),t.compare(del));
   const scope=await t.one('[data-handler-row="1"] [data-h-scope]').evaluate(el=>[...el.options].filter(o=>o.textContent.endsWith(' · i1'))[1].value);
   const moved=await edit(1,'replace',{scope,body:'iRetry . C'});
   await t.trip('72-scope',del,moved,d=>{check(d);assert.equal(d.edges.find(e=>e.kind==='exception').from,d.nodes.find(n=>n.usageId==='S2').id);});
   await t.field('[data-handler-pin]','failure');
   await t.click('[data-cmd=apply-handlers]');
   await t.trip('72-pin',moved,await t.get(),d=>{
     check(d);
     const edge=d.edges.find(e=>e.kind==='exception');
     assert.equal(d.nodes.find(n=>n.id===edge.to).pins.find(q=>q.id===edge.targetPin).name,'failure');
   });
   const after=JSON.parse(await h.saveProject(p));
   assert.deepEqual(after.sharedLibraries.exchange,untouched);
   for(const [name,data] of Object.entries(original.diagrams)){
     if(name!=='activity')assert.deepEqual(after.diagrams[name],data,name);
   }
 }});
}
module.exports={conditional,traversal,scopes,bound};
