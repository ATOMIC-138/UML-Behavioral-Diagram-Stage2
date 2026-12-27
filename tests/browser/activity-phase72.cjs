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
module.exports={conditional,traversal};
