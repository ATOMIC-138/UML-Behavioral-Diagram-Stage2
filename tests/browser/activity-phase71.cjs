const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const weakCases=[
 ['(i1 alt[x,else] i2) seq i3',['p','q','p'],['02']],
 ['i1 seq (i2 alt[x,y] i3)',['p','p','p'],['01','02']],
 ['i1 seq (loop(2,4)[ok]: i2 . C)',['p','p'],['01']],
 ['(i1 alt[x,y] i2) seq (i3 par i4)',['p','p','p','r'],['02','12']],
 ['i1 seq i2',['p','p'],['01']],
 ['i1 seq (i2 par i3)',['p,q','p','r'],['01']],
 ['(i1 par i2) seq i3',['p','r','p'],['02']],
 ['(i1 par i2) seq (i3 par i4)',['p','r','p','r'],['02','13']],
 ['i1 seq i2 seq i3',['p','r','p'],['02']],
 ['i1 seq (i2 seq i3)',['p','p','p'],['01','02','12']],
 ['(i1 seq i2) par i3',['p','p','p'],['01']],
 ['i1 seq i1',['A','B'],[]],
 ['i1 seq (ref Prepare)',['p','p'],['01'],
  {definitions:{Prepare:{kind:'AD',source:'ref Inner'},Inner:{kind:'AD',source:'i2 . C'}}}],
];
async function weak(p,helpers) {
  const {ad,action,capture,native,saveProject,reopen,fresh,evidence,clearDiagram}=helpers;
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  // Wait until the editor, including the file input listener, is mounted.
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  const inspector=p.locator('.process-inspector:has(#process-target-select)');
  await inspector.locator('summary').first().click();
  await inspector.locator('details summary').click();
  async function bind(root,values){
    await root.getByText('設定 seq 弱序',{exact:true}).click();
    const inputs=root.locator('[data-weak-site]');
    assert.equal(await inputs.count(),values.length);
    for(const [i,v] of values.entries())await inputs.nth(i).fill(v);
    await root.getByText('確認動作相依',{exact:true}).click();
    assert.equal(await inputs.count(),0);
  }
  for(const [source,participants,want,ctx] of weakCases){
    await clearDiagram(p);
    const reason=await native(p,source,ctx||{});
    assert.match(reason,/seq/);
    assert.equal((await capture(p)).nodes.length,0);
    await action(p,'process-algebra');
    await bind(ad(p),participants);
    await ad(p).locator('#pa-load').click();
    assert.equal(await ad(p).locator('#pa-error').textContent(),'');
    const before=await capture(p);
    function check(d) {
      const table=d.meta.source.context.weakSequence;
      assert.equal(table.source,source);
      const reach=[];
      for(const [i] of table.sites.entries()){
        const seen=new Set(['a'+i]);
        for(const id of seen)for(const e of d.edges)if(e.from===id)seen.add(e.to);
        for(const [j] of table.sites.entries())if(i!==j&&seen.has('a'+j))reach.push(String(i)+j);
      }
      assert.deepEqual(reach,want);
      if(source.includes('loop(2,4)')){
        assert.deepEqual(d.edges.find(e=>e.label==='[ok]').loopBounds,{min:2,max:4});
        assert.ok(d.edges.some(e=>e.label==='[else]'));
      }
      if(source.includes('alt[')){
        assert.equal(d.nodes.filter(n=>n.type==='decision').length,1);
        assert.equal(d.nodes.filter(n=>n.type==='merge').length,1);
        assert.equal(d.nodes.filter(n=>n.type==='join').length,0);
      }
      if(ctx){
        const returns=d.nodes.filter(n=>n.type==='connector' && n.label==='C' && n.continuation);
        assert.equal(returns.length,1);
        assert.deepEqual(d.edges.filter(e=>e.to===returns[0].id).map(e=>e.from),['a1']);
        assert.equal(d.nodes.filter(n=>n.type==='flowFinal').length,0);
      }
      assert.deepEqual(table,before.meta.source.context.weakSequence);
    }
    check(before);
    await inspector.locator('textarea').first().fill(source);
    await inspector.locator('textarea').nth(1).fill(ctx?JSON.stringify(ctx):'');
    await bind(inspector,participants);
    const [popup]=await Promise.all([p.context().waitForEvent('page'),inspector.getByText('Generate preview',{exact:true}).click()]);
    try {
      await ad(popup).locator('#doc-status[data-projection-path=data]').waitFor({state:'attached'});
      check(await capture(popup));
      await reopen(p,await saveProject(p));
      check(await capture(p));
      for(const mode of ['smart','structured']){
        for(const page of [p,popup]){
          await ad(page).locator('#fresh-layout').selectOption(mode);
          check(await fresh(page));
          await evidence(page,'seq-'+weakCases.findIndex(c=>c[0]===source)+'-'+mode+(page===p?'-native':'-common'));
        }
      }
    } finally {await popup.close();}
    console.log('PASS',source,JSON.stringify(want),reason);
    if(!await inspector.locator('textarea').first().isVisible())await inspector.locator('summary').first().click();
    if(!await inspector.locator('textarea').nth(1).isVisible())await inspector.locator('details summary').click();
  }
  for(const source of ['i1 seq (ref Prepare)','i1 seq (i2 alt[x,y] (i3 . 0))','i1 seq (loop(2,4)[ok]: i2 . 0)']){
    const ctx={definitions:{Prepare:{kind:'AD',source:'ref Inner'},Inner:{kind:'AD',source:'i2 . 0'}}};
    const before=await capture(p);
    assert.ok(await native(p,source,ctx));
    await action(p,'process-algebra');
    await ad(p).getByText('設定 seq 弱序',{exact:true}).click();
    const reason=await ad(p).locator('[data-weak-order] [aria-live=polite]').textContent();
    assert.match(reason,/Weak ordering/);
    await p.keyboard.press('Escape');
    const after=await capture(p);
    assert.deepEqual(after.activityData,before.activityData);
    assert.deepEqual(after.nodes,before.nodes);
    assert.deepEqual(after.edges,before.edges);
    console.log('SAFE',source,reason);
  }
  await clearDiagram(p);
  assert.equal(await native(p,'fork(i1,i2)',{}),'');
  const checkFork=d=>{
    assert.deepEqual(d.nodes.map(n=>n.type).sort(),['action','action','fork','initial']);
    assert.equal(d.edges.length,3);
  };
  checkFork(await capture(p));
  await reopen(p,await saveProject(p));
  for(const mode of ['smart','structured']){
    await ad(p).locator('#fresh-layout').selectOption(mode);
    checkFork(await fresh(p));
    await evidence(p,'open-fork-'+mode);
  }
  console.log('PASS open fork, no implicit continuation or synchronization');
}

function tools71(p,h){
  const {ad,native,action,capture,fresh,saveProject,reopen,clickVisibleEdge}=h;
  const root=ad(p),one=s=>root.locator(s).first(),get=()=>capture(p);
  const dest=process.env.PHASE71;
  const store=(name,step,v)=>{
    if(!dest)return;
    const dir=path.join(dest,'finding5',name);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,step+(typeof v==='string'?'.svg':'.json')),
      typeof v==='string'?v:JSON.stringify(v,null,2));
  };
  const keys=['activityData','activityBranches','activitySemantic','activityHandlers','activityPartitions'];
  function compare(d){
    const nodes=d.nodes.map(n=>[n.id,n.type,n.label,n.interaction,n.usageId,n.libraryBinding,n.invocation,
      n.joinSpec,n.pins?.map(t=>[t.id,t.name,t.type,t.dir,t.role])??[],n.boundary,n.specialAction]);
    const edges=d.edges.map(e=>[e.id,e.kind,e.from,e.to,e.label,e.name,e.weight,e.probability,e.sourcePin,e.targetPin,
      e.handler,e.triggerUsageId,e.triggerEdgeId,e.interruptRegionId,e.constraint]);
    const regions=(d.regions||[]).map(r=>[r.id,r.kind,r.members,r.label,r.mode]);
    return JSON.parse(JSON.stringify([d.meta?.source?.context?.participants,
      nodes.sort(),edges.sort(),regions.sort(),keys.map(k=>d[k])]));
  }
  const field=async(selector,v)=>{
    const element=one(selector);
    if(await element.evaluate(el=>el.tagName)==='SELECT')await element.selectOption(v);
    else {await element.fill(v);await element.press('Tab');}
  };
  async function load(source,context={}){
    assert.equal(await native(p,source,context),'');
    return get();
  }
  const node=async id=>one('.node-hit[data-id="'+id+'"]').click();
  const click=selector=>one(selector).click();
  async function drag(selector,x,y,side=false){
    const box=await one(selector).boundingBox();
    assert.ok(box,selector);
    const a=side?box.x:box.x+box.width/2,b=box.y+box.height/2;
    await p.mouse.move(a,b);
    await p.mouse.down();
    await p.mouse.move(a+x,b+y,{steps:8});
    await p.mouse.up();
  }
  async function trip(name,a,b,check=()=>{},history=true){
    store(name,'A-original',a);
    store(name,'B-edited',b);
    check(b,'edited');
    if(history){
      await action(p,'undo');
      const undone=await get();
      const geometry=d=>[d.nodes.map(n=>[n.id,n.x,n.y]),d.edges.map(e=>[e.id,e.waypoints,e.guardPosition])];
      if(JSON.stringify(compare(a))===JSON.stringify(compare(b))){
        assert.notDeepEqual(geometry(undone),geometry(b));
        assert.deepEqual(geometry(undone),geometry(a));
      }else assert.notDeepEqual(compare(undone),compare(b));
      await action(p,'redo');
      assert.deepEqual(compare(await get()),compare(b));
    }
    const saved=await saveProject(p);
    await reopen(p,saved);
    const c=await get();
    store(name,'C-open',c);
    assert.deepEqual(compare(c),compare(b));
    check(c,'open');
    const key=keys.find(k=>c[k]);
    assert.ok(key,name+' lacks semantic payload');
    const model={source:c.meta?.source,[key]:c[key]};
    assert.ok(!JSON.stringify(model[key]).includes('"waypoints":'));
    store(name,'D-model-only',model);
    for(const mode of ['smart','structured']){
      await one('#fresh-layout').selectOption(mode);
      const d=await fresh(p);
      store(name,mode==='smart'?'E-smart':'F-structured',d);
      assert.deepEqual(compare(d),compare(b));
      check(d,mode);
      const svg=await capture(p,'export-svg');
      assert.match(svg,/<svg/);
      assert.doesNotMatch(svg,/NaN|Infinity/);
      store(name,'G-'+mode,svg);
    }
    console.log('PASS',name,key);
  }
  return {root,one,get,store,compare,field,load,node,click,drag,trip,edge:id=>clickVisibleEdge(p,id)};
}

async function run71(p,h,batches){
 p.setDefaultTimeout(8000);
 await p.getByText('Activity Diagram',{exact:true}).first().click();
 await h.ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
 const failed=[];
 for(const [name,test] of Object.entries(batches)){
   if(process.env.PHASE71_CASES&&!process.env.PHASE71_CASES.split(',').includes(name))continue;
   try{await test(tools71(p,h));}
   catch(e){
     failed.push(name);console.log('FAIL',name,String(e.stack).slice(0,1500));
     if(process.env.PHASE71)await p.screenshot({path:path.join(process.env.PHASE71,'failure-'+name+'.png')});
     await p.reload({waitUntil:'domcontentloaded'});
     await p.getByText('Activity Diagram',{exact:true}).first().click();
     await h.ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
   }
 }
 assert.deepEqual(failed,[]);
}

async function handlers(p,h){
 const project='([catch["Error": iFix . C]]: iWork . C)';
 const identity=(d,name)=>{
   const n=d.nodes.find(n=>n.interaction===name);
   assert.ok(n);
   return [n.id,n.usageId];
 };
 async function structure(t,index,op,changes={}){
   const panel=t.one('[data-handler-tools]');
   if(!await panel.evaluate(el=>el.open))await t.click('[data-handler-tools] summary');
   const row=panel.locator('[data-handler-row="'+index+'"]');
   for(const [key,v] of Object.entries(changes)){
     const f=row.locator('[data-h-'+key+']');
     if(key==='scope'||key==='kind')await f.selectOption(v);
     else await f.fill(v);
   }
   await row.locator('[data-op='+op+']').click();
 }
 return run71(p,h,{
   create:async t=>{
     const a=await t.load('iWork . C');
     await structure(t,-1,'add',{event:'Error',body:'iFix . C'});
     await t.trip('handler-create',a,await t.get(),d=>{
       assert.equal(d.edges.find(e=>e.handler)?.name,'Error');
       assert.deepEqual(identity(d,'iWork'),identity(a,'iWork'));
     });
   },
   replace:async t=>{
     const a=await t.load(project);
     await structure(t,0,'replace',{body:'iRetry . C'});
     const b=await t.get();
     await t.trip('09-handler-body',a,b,d=>{
       const e=d.edges.find(e=>e.handler);
       assert.equal(d.nodes.find(n=>n.id===e.to).interaction,'iRetry');
       assert.ok(!d.nodes.some(n=>n.interaction==='iFix'));
     });
   },
   target:async t=>{
     const a=await t.load('([catch["One": iFix . C, "Two": iRetry . C]]: iWork . C)');
     const [first,second]=a.edges.filter(e=>e.handler);
     await t.field('[data-catch="'+first.id+'"]',second.to);
     await t.field('[data-catch="'+second.id+'"]',first.to);
     await t.click('[data-cmd=apply-handlers]');
     await t.trip('09-handler-target',a,await t.get(),d=>{
       assert.equal(d.edges.find(e=>e.id===first.id).to,second.to);
       assert.equal(d.edges.find(e=>e.id===second.id).to,first.to);
     });
   },
   pin:async t=>{
     const a=await t.load(project);
     await t.field('[data-handler-pin]','fault');
     await t.field('[data-handler-id]','NewError');
     await t.click('[data-cmd=apply-handlers]');
     await t.trip('handler-pin',a,await t.get(),d=>{
       const e=d.edges.find(e=>e.handler);
       const pin=d.nodes.find(n=>n.id===e.to).pins.find(pin=>pin.id===e.targetPin);
       assert.equal(pin.name,'fault');assert.equal(pin.type,'NewError');
     });
   },
   event:async t=>{
     const a=await t.load('iWork . C');
     await structure(t,-1,'add',{kind:'interrupt',event:'iStop',body:'iFix . C'});
     const b=await t.get();
     await t.trip('handler-event-create',a,b,d=>assert.ok(d.edges.some(e=>e.kind==='interrupt')));
     await structure(t,0,'replace',{kind:'accept',event:'iPause'});
     await t.trip('handler-toggle',b,await t.get(),d=>{
       assert.equal(d.edges.find(e=>e.handler?.event==='iPause')?.kind,'control');
       assert.ok(!d.edges.some(e=>e.kind==='interrupt'));
     });
   },
   remove:async t=>{
     const a=await t.load(project);
     await structure(t,0,'remove');
     await t.trip('handler-delete',a,await t.get(),d=>{
       assert.ok(!d.edges.some(e=>e.handler));assert.ok(!d.nodes.some(n=>n.interaction==='iFix'));
     });
   },
   protect:async t=>{
     const a=await t.load('iA . iB . C');
     await structure(t,-1,'add',{scope:'1',event:'Fault',body:'iFix . C'});
     const b=await t.get();
     const scope=async token=>{
       const options=await t.one('[data-handler-row="0"] [data-h-scope]').locator('option').allTextContents();
       const choice=options.findIndex(label=>label.endsWith(' · '+token));
       assert.ok(choice>0);
       return String(choice-1);
     };
     assert.equal(b.nodes.find(n=>n.id===b.edges.find(e=>e.handler).from).interaction,'iA');
     await structure(t,0,'replace',{scope:await scope('iB')});
     const c=await t.get();
     await t.trip('handler-action',b,c,d=>{
       for(const x of ['iA','iB','iFix'])assert.deepEqual(identity(d,x),identity(b,x));
       assert.equal(d.edges.find(e=>e.handler).targetPin,b.edges.find(e=>e.handler).targetPin);
       assert.equal(d.nodes.find(n=>n.id===d.edges.find(e=>e.handler).from).interaction,'iB');
     });
     await structure(t,0,'replace',{scope:'0'});
     await t.trip('handler-region',c,await t.get(),d=>assert.ok(d.regions.some(r=>r.id===d.edges.find(e=>e.handler).from)));
   },
   nested:async t=>{
     const a=await t.load('([accept[iNotice: iReview . C]]: iWork . C)');
     await structure(t,-1,'add',{scope:'1',event:'Fault',body:'iFix . C'});
     const b=await t.get();
     await t.trip('nested-handler-create',a,b,d=>{
       const accept=d.edges.filter(e=>e.handler?.kind==='accept');
       assert.equal(accept.length,1);
       assert.equal(accept[0].kind,'control');
       const caught=d.edges.filter(e=>e.handler?.kind==='catch');
       assert.equal(caught.length,1);
       assert.equal(caught[0].name,'Fault');
       assert.ok(d.nodes.some(x=>x.interaction==='iFix'&&x.id===caught[0].to));
     });
     await structure(t,1,'remove');
     await t.trip('nested-handler-delete',b,await t.get(),d=>{
       assert.deepEqual(d.edges.filter(e=>e.handler).map(e=>e.handler.kind),['accept']);
       assert.ok(!d.nodes.some(x=>x.interaction==='iFix'));
     });
   },
   aliases:async t=>{
     const source='i1 seq i2';
     const a=await t.get();
     const context={participants:[{id:'Desk',label:'Same'},{id:'Office',label:'Same'}],
       interactions:{i1:{label:'Read',from:'Desk',to:'Desk'},i2:{label:'Read',from:'Office',to:'Office'}}};
     await h.action(p,'process-algebra');
     await t.one('#pa-source').fill(source);
     await t.one('#pa-context').fill(JSON.stringify(context));
     await t.root.getByText('設定 seq 弱序',{exact:true}).click();
     const values=await t.root.locator('[data-weak-site]').evaluateAll(es=>es.map(e=>e.value));
     assert.deepEqual(values,['Desk','Office']);
     await t.root.getByText('確認動作相依',{exact:true}).click();
     await t.click('#pa-load');
     assert.equal(await t.one('#pa-error').textContent(),'');
     await t.trip('seq-ids',a,await t.get(),d=>{
       assert.deepEqual(d.meta.source.context.weakSequence.dependencies,[]);
       assert.deepEqual(d.nodes.filter(n=>n.type==='action').map(n=>n.label),['Read','Read']);
       assert.equal(new Set(d.nodes.filter(n=>n.type==='action').map(n=>n.usageId)).size,2);
     },false);
   },
   invalid:async t=>{
     const a=await t.load(project);
     await structure(t,0,'replace',{body:'i1 seq'});
     const after=await t.get();
     // Export timestamps change on every JSON capture.
     after.meta.savedAt=a.meta.savedAt;
     assert.deepEqual(after,a);
     console.log('PASS invalid handler protected');
   }
 });
}

async function firm(p,h){
 const context=require('../../fixtures/rs-order-conversion.smd.json').meta.context;
 const alt='i1 alt[g1,g2] i2 alt[g3] i3';
 const getNode=(d,id)=>d.nodes.find(n=>n.id===id);
 const id=(d,t)=>d.nodes.find(n=>n.interaction===t).id;
 const incoming=(d,t)=>d.edges.find(e=>e.to===id(d,t));
 const getEdge=(d,key)=>d.edges.find(e=>e.id===key);
 const clickGuard=async(t,e)=>t.edge(e.id);
 const moveLabel=async (t,key)=>{
   const selector='[data-move-guard="'+key+'"]';
   const before=await t.one(selector).boundingBox();
   await t.drag(selector,18,-23);
   // Rendering replaces the SVG overlay. Observe the new connected
   // handle and the move together, without holding its old DOM node.
   const moved=await p.waitForFunction(({selector,y})=>{
     const el=document.querySelector('.activity-workspace '+selector);
     if(!el?.isConnected)return false;
     const r=el.getBoundingClientRect();
     return r.width>0 && r.height>0 && Math.abs(r.y-y)>8 && r.y;
   },{selector,y:before.y});
   assert.ok(Math.abs((await moved.jsonValue())-before.y)>8);
 };
 return run71(p,h,{
   target:async t=>{
     const a=await t.load(alt,context);
     const e=incoming(a,'i2');
     await clickGuard(t,e);
     await t.field('[data-field=branchTarget]',id(a,'i1'));
     const b=await t.get();
     const verify=d=>assert.equal(getEdge(d,e.id).to,id(a,'i1'));
     await t.trip('01-activity-target',a,b,verify);
     const before=await t.get();
     await t.edge(e.id);
     await moveLabel(t,e.id);
     const moved=await t.get();
     assert.deepEqual(t.compare(before),t.compare(moved));
     assert.equal(before.meta.sourceStale,moved.meta.sourceStale);
     await t.trip('11-drag-after-target',before,moved,(d,stage)=>{
       verify(d);
       assert.equal(!!getEdge(d,e.id).guardPosition,['edited','open'].includes(stage));
     });
   },
   guard:async t=>{
     const a=await t.load(alt,context),e=incoming(a,'i1');
     await clickGuard(t,e);
     await t.field('input[data-field=label]','[ready]');
     await t.trip('03-guard',a,await t.get(),d=>assert.equal(getEdge(d,e.id).label,'[ready]'));
   },
   join:async t=>{
     const a=await t.load('i1 par i2 par i3',context),join=a.nodes.find(n=>n.type==='join');
     await t.node(join.id);
     await t.field('input[data-field=joinSpec]','allReady');
     await t.trip('04-join',a,await t.get(),d=>assert.equal(getNode(d,join.id).joinSpec,'allReady'));
   },
   operation:async t=>{
     const {calls}=require('../activity/phase3Cases.cjs');
     const a=await t.load(calls.source,calls.context),n=a.nodes.find(n=>n.invocation?.kind==='operation');
     await t.node(n.id);
     await t.field('input[data-field=invoke-operationRefId]','op5');
     await t.field('input[data-field=invoke-operation]','resend');
     await t.field('input[data-field=invoke-signature]','resend(Box)');
     await t.trip('02-operation',a,await t.get(),d=>{
       const v=getNode(d,n.id).invocation;
       assert.equal(v.operationRefId,'op5');assert.equal(v.operation,'resend');assert.equal(v.signature,'resend(Box)');
     });
   },
   pin:async t=>{
     const a=await t.load('i1 . i2 . C',{interactions:{i1:{label:'A',outputs:['data : Order']},i2:{label:'B'}}});
     const key=id(a,'i1'),pin=getNode(a,key).pins[0];
     await t.node(key);
     await t.field('[data-field=pin-name]','request');
     await t.field('[data-field=pin-type]','Request');
     await t.trip('05-typed-pin',a,await t.get(),d=>{
       const x=getNode(d,key).pins.find(v=>v.id===pin.id);
       assert.equal(x.name,'request');assert.equal(x.type,'Request');
     });
   },
   name:async t=>{
     const a=await t.load('i1 . i2 . C',context),e=incoming(a,'i2');
     await t.edge(e.id);
     await t.field('input[data-field=name]','approvalRoute');
     await t.trip('ordinary-edge-name',a,await t.get(),d=>{
       const changed=getEdge(d,e.id);
       assert.equal(changed.name,'approvalRoute');
       assert.deepEqual([changed.from,changed.to,changed.label],[e.from,e.to,e.label]);
     });
     assert.match(await h.capture(p,'export-svg'),/approvalRoute/);
   },
   weight:async t=>{
     const a=await t.load(alt,context),e=incoming(a,'i1');
     await clickGuard(t,e);await t.field('input[data-field=weight]','batchSize + 1');
     await t.trip('06-weight',a,await t.get(),d=>assert.equal(getEdge(d,e.id).weight,'batchSize + 1'));
   },
   long:async t=>{
     const a=await t.load(alt,context),key=id(a,'i2');
     const label='Recheck the allocated shipping destinations and confirm the customer delivery address · 核對配送地址';
     await t.node(key);
     await t.field('textarea[data-field=label]',label);
     await t.trip('12-long-label',a,await t.get(),d=>assert.equal(getNode(d,key).label,label));
   }
 });
}

async function fields(p,h){
 const context=require('../../fixtures/rs-order-conversion.smd.json').meta.context;
 const expansion='([expansion[parallel]]: i1 . C)';
 const sel=r=>'.region-hit[data-id="'+r.id+'"]';
 const assignments=d=>d.edges.filter(e=>e.kind==='interrupt').map(e=>[e.id,e.triggerUsageId]);
 const ends=d=>d.edges.map(e=>[e.id,e.from,e.to]);
 return run71(p,h,{
   mode:async t=>{
     const a=await t.load(expansion,context),r=a.regions.find(r=>r.kind==='expansion');
     const box=await t.one(sel(r)).boundingBox();
     await p.mouse.click(box.x,box.y+box.height/2);
     await t.field('[data-field=mode]','stream');
     await t.trip('07-expansion',a,await t.get(),d=>assert.equal(d.regions.find(x=>x.id===r.id).mode,'stream'));
   },
   exit:async t=>{
     const a=await t.load('([interrupt[i2:i3 . C]]: i1 . C)',context);
     const first=a.edges.find(e=>e.kind==='interrupt');
     const r=a.regions.find(x=>x.id===first.interruptRegionId);
     const second=a.edges.find(e=>e.kind==='control'&&r.members.includes(e.from)&&!r.members.includes(e.to));
     await t.field('[data-handler-exit]',second.id);
     await t.click('[data-cmd=apply-handlers]');
     await t.trip('08-interrupt',a,await t.get(),d=>{
       assert.deepEqual(ends(d),ends(a));
       const [e]=d.edges.filter(e=>e.kind==='interrupt');
       assert.equal(e.id,second.id);
       assert.equal(e.handler.triggerNodeId,first.from);
     });
   },
   binding:async t=>{
     const rows=require('../activity/phase7Cases.cjs');
     const station=structuredClone(rows.find(r=>r.id==='8.3'&&r.arm==='B').p);
     const b=station.context.options.dataBindings;
     b.structured[0].members.push('n2');
     b.interruptBindings[0].exitEdgeId='e2';
     const a=await t.load(station.source,station.context);
     assert.deepEqual(assignments(a),[['e2','S1']]);
     await t.edge('e2');
     await t.field('select[data-field=interruptBinding]',JSON.stringify(['group','S2']));
     await t.trip('10-usage-site',a,await t.get(),d=>{
       assert.deepEqual(ends(d),ends(a));
       assert.deepEqual(assignments(d),[['e2','S2']]);
     });
   },
   move:async t=>{
     const a=await t.load(expansion,context),r=a.regions.find(r=>r.kind==='expansion');
     const member=d=>d.nodes.find(n=>n.id===r.members[0]);
     await t.drag(sel(r),42,12,true);
     const moved=await t.get();
     assert.notEqual(member(moved).x,member(a).x);
     assert.deepEqual(t.compare(moved),t.compare(a));
     await t.trip('13-region',a,moved);
     const start=await t.get();
     for(const e of start.edges){
       await t.edge(e.id);
       const s='.seg-handle[data-id="'+e.id+'"]';
       if(!await t.one(s).count())continue;
       const horizontal=await t.one(s).evaluate(el=>el.classList.contains('h'));
       await t.drag(s,horizontal?0:34,horizontal?34:0);
       const routed=await t.get();
       assert.notDeepEqual(routed.edges,start.edges);
       assert.deepEqual(t.compare(routed),t.compare(start));
       await t.trip('13-route',start,routed);
       return;
     }
     assert.fail('No segment');
   },
   shared:async function shared(t){
     // Use the published example's interaction, operation, roles, usage
     // records and sites. Adapt only the expression and matching offsets.
     const source='i1 seq i2 seq i1';
     const library=structuredClone(require('../../examples/group-c-libraries/LibraryExample.json'));
     library.processes[1].expression=source;
     Object.assign(library.usages[0].sites[1],{start:14,end:16});
     Object.assign(library.usages[1].sites[0],{start:7,end:9});
     const ctx={library,processId:'P2',interactions:{}};
     const a=await t.get();
     await h.action(p,'process-algebra');
     await t.one('#pa-source').fill(source);
     await t.one('#pa-context').fill(JSON.stringify(ctx));
     await t.root.getByText('設定 seq 弱序',{exact:true}).click();
     for(const [i,v] of ['left','right','left'].entries())await t.root.locator('[data-weak-site]').nth(i).fill(v);
     await t.root.getByText('確認動作相依',{exact:true}).click();
     await t.click('#pa-load');
     assert.equal(await t.one('#pa-error').textContent(),'');
     const b=await t.get();
     const check=d=>{
       assert.deepEqual(d.meta.source.context.weakSequence.dependencies,[[0,2]]);
       assert.deepEqual(d.nodes.filter(n=>n.libraryBinding).map(n=>[n.libraryBinding.usageId,n.libraryBinding.siteId,
         n.libraryBinding.interactionId,n.invocation.operationRefId,n.invocation.receiverRoleId]),
         [['U1','S1','I1','OP1','left'],['U2','S2','I1','OP1','right'],['U1','S3','I1','OP1','left']]);
     };
     check(b);
     for(const key of ['siteId','participants']){
       const invalid=structuredClone(b.meta.source.context);
       delete invalid.weakSequence.sites[1][key];
       const reason=await h.native(p,source,invalid);
       assert.ok(reason);console.log('SAFE missing',key,reason);
       const now=await t.get();
       now.meta.savedAt=b.meta.savedAt;
       assert.deepEqual(now,b);
     }
     await t.trip('seq-iut',a,b,check,false);
   },
   lane:async t=>{
     const tab=label=>p.getByText(label,{exact:true}).first().click();
     await tab('Block Definition Diagram');
     await tab('Open Library BDD');
     await tab('Load Station example');
     await tab('Activity Diagram');
     await h.action(p,'process-algebra');
     await t.field('#pa-example','partitions');
     await t.click('#pa-load');
     const a=await t.get();
     const plan=d=>d.activityPartitions.graph.plan;
     const fin=d=>plan(d).parts.find(n=>n.id==='d1-p2');
     const tgt=d=>plan(d).targets.find(n=>n.id==='R1');
     const pick=()=>t.click('.lane-header[data-id="d1-p2"]');
     await pick();
     await t.click('#props [data-cmd=lane-left]');
     const b=await t.get();
     assert.notDeepEqual(plan(a),plan(b));
     await t.trip('14-lane-order',a,b,d=>assert.equal(fin(d).allocation,'R1'));
     const before=await t.get();
     await pick();
     await t.field('input[data-field=name]','Billing');
     await t.field('[data-partition-action=renameTarget][data-key=R1]','orderSensor');
     await t.trip('15-allocation',before,await t.get(),d=>{
       assert.equal(fin(d).allocation,'R1');
       assert.ok(Object.values(fin(d)).includes('Billing'));
       assert.ok(Object.values(tgt(d)).includes('orderSensor'));
       assert.deepEqual([tgt(d).ownerId,tgt(d).typeId],[tgt(a).ownerId,tgt(a).typeId]);
     });
   }
 });
}

async function identity(p,h){
  await run71(p,h,{identity:async t=>{
    const library=structuredClone(require('../../examples/group-c-libraries/LibraryExample.json'));
    const source=library.processes[1].expression='i1 seq i2 seq i1';
    Object.assign(library.usages[0].sites[1],{start:14,end:16});
    Object.assign(library.usages[1].sites[0],{start:7,end:9});
    await h.action(p,'process-algebra');
    await t.one('#pa-source').fill(source);
    await t.one('#pa-context').fill(JSON.stringify({library,processId:'P2',interactions:{}}));
    await t.root.getByText('設定 seq 弱序',{exact:true}).click();
    for(const [i,v] of ['left','right','left'].entries())await t.root.locator('[data-weak-site]').nth(i).fill(v);
    await t.root.getByText('確認動作相依',{exact:true}).click();
    await t.click('#pa-load');
    assert.equal(await t.one('#pa-error').textContent(),'');
    const a=await t.get();
    await t.drag('.node-hit[data-id="a0"]',43,18);
    const b=await t.get();
    const snapshot=async()=>JSON.parse((await h.saveProject(p)).toString());
    const original=await snapshot();
    for(const field of ['processId','libraryId']){
      const ctx=structuredClone(b.meta.source.context);
      const site=ctx.weakSequence.sites[0];
      delete site.usageId;
      site[field]='unrelated';
      assert.match(await h.native(p,source,ctx),/binding changed/i);
      const after=await t.get();
      after.meta.savedAt=b.meta.savedAt;
      assert.deepEqual(after,b);
      const saved=await snapshot();
      assert.deepEqual(saved.sharedLibraries,original.sharedLibraries);
      assert.ok(!JSON.stringify(saved).includes('unrelated'));
      console.log('SAFE without usageId',field);
    }
    await t.trip('73-identity',a,b,d=>{
      assert.deepEqual(d.meta.source.context.weakSequence,b.meta.source.context.weakSequence);
      assert.deepEqual(d.nodes.filter(n=>n.libraryBinding).map(n=>n.usageId),['S1','S2','S3']);
    });
  }});
}
module.exports={run71,weak,handlers,firm,fields,identity};
