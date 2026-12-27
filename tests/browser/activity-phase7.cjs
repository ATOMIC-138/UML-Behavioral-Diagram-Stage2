const assert = require('node:assert/strict');

async function phase7(p,{ad,action,capture,native,clearDiagram,semantics,saveProject,reopen,fresh,evidence,clickVisibleEdge}) {
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  const weakSequence={source:'i1 seq (i2 par i3)',sites:[
    {token:'i1',participants:['p','q']},{token:'i2',participants:['p']},{token:'i3',participants:['r']}
  ],dependencies:[[0,1]]};
  const inspector=p.locator('.process-inspector:has(#process-target-select)');
  await inspector.locator('summary').first().click();
  await inspector.locator('details summary').click();
  const cases=['i1 par i2','i1 par i2 par i3','i1 par (i2 par i3)','i1 par (i2 . 0)',weakSequence.source];
  for (const source of cases) {
    const ctx=source===weakSequence.source?{weakSequence}:{};
    await clearDiagram(p);
    assert.equal(await native(p,source,ctx),'');
    const before=await capture(p);
    assert.ok(before.nodes.some(n=>n.type==='fork'));
    if(ctx.weakSequence){
      assert.equal(await native(p,source,{weakSequence:{...weakSequence,dependencies:[]}})==='',false);
      assert.deepEqual(semantics(await capture(p)),semantics(before));
    }
    await inspector.locator('textarea').first().fill(source);
    await inspector.locator('textarea').nth(1).fill(JSON.stringify(ctx));
    const [popup]=await Promise.all([p.context().waitForEvent('page'),inspector.getByText('Generate preview',{exact:true}).click()]);
    try {
      await ad(popup).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
      assert.deepEqual(semantics(await fresh(popup)),semantics(before));
    } finally { await popup.close(); }
    console.log('Both inputs',source);
  }
  for (const source of [weakSequence.source,cases[1]]) {
    const weak=source===weakSequence.source;
    assert.equal(await native(p,source,weak?{weakSequence}:{}),'');
    const original=await capture(p);
    const id=t=>original.nodes.find(n=>n.interaction===t).id;
    await ad(p).locator('.node-hit[data-id="'+id('i2')+'"]').click();
    const label=ad(p).locator('textarea[data-field=label]');
    await label.fill('PhaseSeven');
    await label.press('Tab');
    const renamed=d=>d.nodes.find(n=>n.id===id('i2')).label==='PhaseSeven';
    assert.ok(renamed(await capture(p)));
    await action(p,'undo');
    assert.ok(!renamed(await capture(p)));
    await action(p,'redo');
    assert.ok(renamed(await capture(p)));
    if (!weak) {
      const edge=original.edges.find(e=>e.to===id('i2'));
      await ad(p).locator('.node-hit[data-id="'+id('i2')+'"]').click();
      await ad(p).locator('select[data-par-swap]').selectOption(id('i1'));
      assert.equal((await capture(p)).edges.find(e=>e.id===edge.id).to,id('i1'));
    }
    const edges=d=>d.edges.map(e=>[e.id,e.from,e.to]).sort();
    const edited=edges(await capture(p));
    assert.equal(JSON.stringify(edited)===JSON.stringify(edges(original)),weak);
    await reopen(p,await saveProject(p));
    assert.deepEqual(edges(await capture(p)),edited);
    for (const mode of ['smart','structured']) {
      await ad(p).locator('#fresh-layout').selectOption(mode);
      const d=await fresh(p);
      assert.ok(renamed(d));
      assert.deepEqual(edges(d),edited);
      if(weak) assert.deepEqual(d.meta.source.context.weakSequence,weakSequence);
      assert.match(await evidence(p,(weak?'weak':'parallel')+mode),/PhaseSeven/);
      console.log('PASS edit/history/reopen/fresh/svg',source,mode,edited);
    }
  }
}

async function compare7(p,{ad,action,capture,native,clearDiagram,semantics,saveProject,reopen,fresh,evidence,clickVisibleEdge}){
  p.setDefaultTimeout(6000);
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  const rows=require('../activity/phase7Cases.cjs');
  const failures=[];
  for(const {id,arm,p:project} of rows){
    const code=id+arm;
    try{
      const before=await capture(p);
      const reason=await native(p,project.source,project.context);
      if(arm==='C'&&!['4.2','4.8'].includes(id)){
        assert.ok(reason);
        assert.deepEqual(semantics(await capture(p)),semantics(before));
        console.log(code,'unchanged',reason);
        continue;
      }
      assert.equal(reason,'');
      const original=await capture(p);
      const item=s=>ad(p).locator(s).first();
      const field=async(s,v)=>{
        const f=item(s);
        if(await f.evaluate(e=>e.tagName)==='SELECT')await f.selectOption(v);
        else {await f.fill(v);await f.press('Tab');}
      };
      const hit=n=>item('.node-hit[data-id="'+n+'"]').click();
      const node=(d,k)=>d.nodes.find(n=>n.id===k);
      const event=arm==='A'&&['8.2','8.5'].includes(id);
      let value;
      if(id==='7.5'){
        await hit('items');
        await field('input[data-field="collection"]','NewSensors');
        value=d=>node(d,'items').boundary.collection;
      }else if(id==='7.3'){
        const rect=await item('.region-hit[data-id="quote"]').boundingBox();
        await p.mouse.click(rect.x,rect.y+rect.height/2);
        await item('[data-clause="low"] [data-condition]').fill('low amended');
        await item('[data-cmd=apply-conditional]').click();
        value=d=>d.regions.find(r=>r.id==='quote').conditional.clauses[0].condition;
      }else if(event||['8.4','8.6'].includes(id)){
        await field(event?'[data-event-edge]':'[data-handler-id]',event?'iStop':id==='8.4'?'C2':'B1');
        await item('[data-cmd=apply-handlers]').click();
        value=d=>{const e=d.edges.find(e=>e.handler);return event?e.handler.event:id==='8.4'?e.handler.conditionId:e.name;};
      }else if(id==='8.3'){
        await clickVisibleEdge(p,'e1');
        const selector='select[data-field=interruptBinding]';
        const selected=await item(selector).inputValue();
        assert.equal(selected,JSON.stringify(['group',arm==='B'?'S1':'n1']));
        await field(selector,'');
        const cleared=await capture(p);
        assert.equal(cleared.edges.find(e=>e.id==='e1').kind,'control');
        assert.ok(!cleared.edges.some(e=>e.triggerUsageId));
        await field(selector,selected);
        const bound=await capture(p);
        assert.deepEqual(bound.edges.map(e=>[e.id,e.from,e.to,e.triggerUsageId]),
          original.edges.map(e=>[e.id,e.from,e.to,e.triggerUsageId]));
        await action(p,'undo');
        await action(p,'redo');
        assert.deepEqual(semantics(await capture(p)),semantics(bound));
        await field('input[data-field=weight]','2');
        value=d=>[d.edges.find(e=>e.id==='e1').weight,d.edges.find(e=>e.id==='e1').triggerUsageId];
      }else if(id.startsWith('8.')){
        await clickVisibleEdge(p,'e1');
        await field('input[data-field=weight]','2');
        value=d=>d.edges.find(e=>e.id==='e1').weight;
      }else if(id==='9.3'&&arm==='A'){
        await hit('n1');
        await item('[data-special] summary').click();
        await item('input[data-special-target]').fill('B1');
        await item('[data-cmd=bind-special]').click();
        value=d=>node(d,'n1').specialAction.target;
      }else{
        await hit('n1');
        const key=node(original,'n1').invocation.kind==='operation'?'signature':'reference';
        await field('input[data-field="invoke-'+key+'"]',key==='signature'?'sample(int)':'Ship');
        value=d=>node(d,'n1').invocation[key];
      }
      const edited=await capture(p);
      const goal=value(edited);
      assert.notDeepEqual(goal,value(original));
      await action(p,'undo');
      assert.deepEqual(value(await capture(p)),value(original));
      await action(p,'redo');
      assert.deepEqual(value(await capture(p)),goal);
      console.log(code,'edit/history',goal);
      await reopen(p,await saveProject(p));
      assert.deepEqual(value(await capture(p)),goal);
      for(const mode of ['smart','structured']){
        await ad(p).locator('#fresh-layout').selectOption(mode);
        const d=await fresh(p);
        assert.deepEqual(value(d),goal);
        assert.deepEqual(semantics(d),semantics(edited));
        await evidence(p,code+mode);
      }
      console.log(code,'PASS');
    }catch(e){
      console.log(code,'FAIL',e.message.slice(0,265));
      failures.push(code);
      await p.goto(url);
      await p.getByText('Activity Diagram',{exact:true}).first().click();
    }
  }
  assert.deepEqual(failures,[]);
  // Two usages of OP1 in one protected region. Only the existing e2 exits it.
  const station=structuredClone(rows.find(r=>r.id==='8.3'&&r.arm==='B').p);
  const bindings=station.context.options.dataBindings;
  bindings.structured[0].members.push('n2');
  bindings.interruptBindings[0].exitEdgeId='e2';
  assert.equal(await native(p,station.source,station.context),'');
  const from=await capture(p);
  const assignments=d=>d.edges.filter(e=>e.kind==='interrupt').map(e=>[e.id,e.triggerUsageId]);
  assert.deepEqual(assignments(from),[['e2','S1']]);
  await clickVisibleEdge(p,'e2');
  await ad(p).locator('[data-field=interruptBinding]').selectOption(JSON.stringify(['group','S2']));
  await action(p,'undo');
  assert.deepEqual(assignments(await capture(p)),[['e2','S1']]);
  await action(p,'redo');
  await reopen(p,await saveProject(p));
  for(const mode of ['smart','structured']){
    await ad(p).locator('#fresh-layout').selectOption(mode);
    const after=await fresh(p);
    assert.deepEqual(assignments(after),[['e2','S2']]);
    assert.deepEqual(after.edges.map(e=>[e.id,e.from,e.to]),from.edges.map(e=>[e.id,e.from,e.to]));
    await evidence(p,'rebind-'+mode);
  }
  console.log('PASS e2 S1 to S2');
  const {library}=structuredClone(station.context);
  library.usages.forEach((usage,i)=>usage.sites.push({
    id:'S'+(i+4),diagram:'AD',element:'n'+(i+1),localId:'iCancel'
  }));
  const pa='([interrupt[iCancel: iRecover . C]]: iCancel . C)';
  assert.equal(await native(p,pa,{interactions:{},library,options:{regionConditions:{}}}),'');
  assert.equal(await ad(p).locator('[data-event-edge]').inputValue(),'I1');
  await ad(p).locator('[data-cmd=apply-handlers]').click();
  await reopen(p,await saveProject(p));
  for(const mode of ['smart','structured']){
    await ad(p).locator('#fresh-layout').selectOption(mode);
    const result=await fresh(p);
    const h=result.edges.find(e=>e.kind==='interrupt').handler;
    assert.equal(h.event,'iCancel');
    assert.equal(h.targetId,'I1');
    const trigger=result.nodes.find(n=>n.id===h.triggerNodeId);
    assert.equal(trigger.usageId,'S5');
    assert.equal(trigger.libraryBinding.conditionId,'C2');
    assert.equal(await ad(p).locator('[data-event-edge]').inputValue(),'I1');
    await evidence(p,'localEvent-'+mode);
  }
  console.log('PASS iCancel to I1 via S5 C2');
}

module.exports={phase7,compare7};
