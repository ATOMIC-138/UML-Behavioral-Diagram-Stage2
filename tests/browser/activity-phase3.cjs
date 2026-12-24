const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
module.exports=async({artifacts,state,waitFor,command,moveEdgeRoute,generate,click,scope,selectNode,selectEdge,exportData,evaluate,undo,redo,download,setField,prop})=>{
  const choose=(field,value)=>evaluate((selector,value)=>{
    const input=document.querySelector(selector);
    input.value=value;
    if(input.value!==value) throw Error(value);
    input.dispatchEvent(new Event('change',{bubbles:true}));
  },prop(field),value);
  const check=async(name,token)=>{
    const saved=await exportData(name+'-edited');
    for(const layout of ['smart','structured']){
      await evaluate(mode=>{document.querySelector('#fresh-layout').value=mode},layout);
      await click(scope+'[data-action=fresh-projection]');
      assert.ok(await evaluate(mode=>document.querySelector('.activity-workspace #toast').textContent.endsWith(mode),layout));
      const next=await exportData(name+'-'+layout);
      assert.deepEqual((next.activityData||next.activityPartitions||next.activityHandlers).graph,(saved.activityData||saved.activityPartitions||saved.activityHandlers).graph);
      const svg=readFileSync(await download('export-svg','.svg',name+'-'+layout),'utf8');
      assert.ok(svg.includes(token),token);
      assert.ok(!svg.includes('NaN'));
    }
  };
  if(process.argv.includes('--phase4')){
    const library=structuredClone(require('../../examples/group-c-libraries/LibraryExample.json'));
    const run=async index=>{
      const p=library.processes[index];
      assert.equal(await generate(p.expression,'smart',{interactions:{},library,processId:p.id}),null);
    };
    await run(1);
    await selectNode('n2');
    await choose('invoke-arguments','["port"]');
    await undo();
    await redo();
    const edited=await exportData('station');
    assert.deepEqual(edited.nodes.find(n=>n.usageId==='S2').invocation.arguments,['port']);
    await run(0);
    const {root}=await command('DOM.getDocument');
    const {nodeId}=await command('DOM.querySelector',{nodeId:root.nodeId,selector:'input[aria-label="Open File (Smart)"]'});
    const file=require('node:path').join(artifacts,'station.json');
    await command('DOM.setFileInputFiles',{nodeId,files:[file]});
    await waitFor('station reload',async()=> (await state()).nodes.length===edited.nodes.length);
    assert.deepEqual((await exportData('station-reloaded')).activityData.graph,edited.activityData.graph);
    await check('station-operation','Read');
    library.processes.push({id:'P3',name:'Ship',expression:'iShip . C',references:[]});
    await run(0);
    await selectNode('n1');
    await choose('processRef','Ship');
    assert.equal((await exportData('rebound')).nodes.find(n=>n.ref).targetProcessId,'P3');
    await click(scope+'[data-cmd=open-process]');
    assert.equal(await evaluate(()=>document.querySelector('dialog[open] img')?.alt),'Ship');
    await evaluate(()=>document.querySelector('dialog[open] button').click());
    await check('station-process','Ship');
    library.interactions.push({id:'I2',name:'Read sensor'});
    const source='([interrupt[I1: iRecover . C]]: ([catch["B2": iHandle . C]]: iWork . C))';
    assert.equal(await generate(source,'smart',{interactions:{},library,options:{regionConditions:{}}}),null);
    await evaluate(()=>{document.querySelector('[data-event-edge]').value='I2'});
    await click(scope+'[data-cmd=apply-handlers]');
    assert.equal((await exportData('rebound-event')).edges.find(e=>e.kind==='interrupt').handler.targetId,'I2');
    await check('station-event','I2');
    return;
  }
  if(process.argv.includes('--phase3-extra')){
    const cases=require('../activity/phase3Cases.cjs');
    for(const kind of ['expansion','interruptible']){
      const p=cases.partitioned(kind);
      assert.equal(await generate(p.source,'smart',p.context),null);
      const before=(await exportData('mixed-'+kind)).activityPartitions.graph;
      await click(scope+'[data-action=fit]');
      const point=await evaluate(()=>{
        const b=document.querySelector('.region-hit[data-id="group"]').getBoundingClientRect();
        return {x:b.x+23,y:b.y};
      });
      for(const type of ['mousePressed','mouseReleased']) await command('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});
      await choose(kind==='expansion'?'mode':'padding',kind==='expansion'?'iterative':'6');
      const after=await exportData(kind+'-partition');
      assert.deepEqual(after.activityPartitions.graph.plan,before.plan);
      assert.equal(kind==='expansion'?after.regions[0].mode:after.regions[0].padding,kind==='expansion'?'iterative':6);
      await check(kind+'-partition',kind==='expansion'?'iterative':'data-kind="interrupt"');
    }
    const source='([interrupt[iCancel: iRecover . C]]: ([catch["Error": iHandle . C, "Timeout": iRetry . C]]: iWork . C))';
    assert.equal(await generate(source,'smart',{options:{regionConditions:{}}}),null);
    const base=await exportData('handlers-initial');
    const event=base.edges.find(e=>e.kind==='interrupt');
    const catches=base.edges.filter(e=>e.kind==='exception');
    await evaluate((event,second)=>{
      document.querySelector('[data-event-edge="'+event+'"]').value='TimeoutEvent';
      document.querySelector('[data-handler-id="'+second+'"]').value='Late';
      const fields=document.querySelectorAll('[data-catch]');
      fields[0].value=fields[1].value;
      fields[0].dispatchEvent(new Event('change',{bubbles:true}));
    },event.id,catches[1].id);
    await click(scope+'[data-cmd=apply-handlers]');
    const changed=await exportData('handlers');
    assert.deepEqual(changed.edges.filter(e=>e.kind==='exception').map(e=>e.name),['Error','Late']);
    assert.deepEqual(changed.edges.map(e=>e.id),base.edges.map(e=>e.id));
    assert.deepEqual(changed.edges.filter(e=>e.kind==='exception').map(e=>e.targetPin),[catches[1].targetPin,catches[0].targetPin]);
    await undo();
    assert.deepEqual((await exportData('undo-catch')).activityHandlers.graph,base.activityHandlers.graph);
    await redo();
    await check('handlers','TimeoutEvent');
    const dataBindings={nodes:[{id:'buffer',type:'centralBuffer',label:'Queue',objectType:'Order'}],
      edges:['one','two'].map(id=>({id,from:'iWork',sourcePin:'n1.out.'+id,to:'buffer'}))};
    Object.assign(dataBindings.edges[0],{label:'[ok]',constraint:'{approved}',weight:'count',rateKind:'discrete',rate:'3',units:'Hz',
      selectionBehavior:{id:'s',reference:'Oldest'},transformationBehavior:{reference:'normalize',sourceType:'Order',resultType:'Order'}});
    assert.equal(await generate('iWork . C','smart',{interactions:{iWork:{outputs:['one : Order','two : Order']}},options:{dataBindings}}),null);
    await moveEdgeRoute('one');
    // Route dragging leaves its edge selected with the handles over the hit path.
    await choose('name','Delivery');
    const edited=await exportData('dense-manual');
    assert.ok(edited.edges.find(e=>e.id==='one').manual);
    assert.equal(edited.edges.filter(e=>e.to==='buffer').length,2);
    const dense=readFileSync(await download('export-svg','.svg','dense-manual'),'utf8');
    for(const label of ['[ok]','{approved}','Oldest','normalize','Delivery','weight = count','3 Hz','data-annotation-for="one"'])
      assert.ok(dense.includes(label),label);
    await check('dense','Delivery');
    return;
  }
  const project=require('../activity/structuredSample.cjs');
  project.context.options.dataBindings.structured[1].entry='n2';
  assert.equal(await generate(project.source,'smart',project.context),null);
  assert.equal((await exportData('nested-entry')).nodes.filter(n=>n.type==='initial').length,2);
  await selectNode('n2');
  await choose('label','NestedEdit');
  await check('entry','NestedEdit');
  assert.equal(await generate('iCreate . iCreate . C','smart',{interactions:{iCreate:{kind:'createObject',target:'ClassA',outputs:['order : Order']}}}),null);
  await selectNode('n2');
  await choose('specialTarget','ClassB');
  await undo();
  assert.equal((await exportData('before')).nodes.find(n=>n.id==='n2').specialAction.target,'ClassA');
  await redo();
  await check('special','ClassB');
  const source='(i1 . C) alt [yes, else] (i2 . C)';
  assert.equal(await generate(source,'smart'),null);
  const decision=(await exportData('decision')).nodes.find(n=>n.type==='decision');
  const dataBindings={nodes:['a','b'].map(id=>({id,type:'object',label:id})),edges:[{id:'aux',decisionInput:true,from:'a',to:decision.id}]};
  assert.equal(await generate(source,'smart',{options:{dataBindings}}),null);
  await selectEdge('aux');
  await choose('from','b');
  assert.equal((await exportData('reconnected')).edges.find(e=>e.id==='aux').from,'b');
  await choose('decisionInput','false');
  assert.ok(!(await exportData('ordinary')).edges.find(e=>e.id==='aux').decisionInput);
  await undo();
  await check('decision-input','decisionInputFlow');
  const cases=require('../activity/phase3Cases.cjs');
  const load=async p=>assert.equal(await generate(p.source,'smart',p.context),null);
  await load(cases.calls);
  await selectNode('n2');
  await choose('invoke-operationRefId','op5');
  await choose('invoke-signature','sendV2(Box)');
  await selectNode('n3');
  await choose('invoke-reference','Ship');
  await choose('invoke-arguments','["new"]');
  const calls=(await exportData('calls')).nodes.filter(n=>n.invocation);
  assert.equal(calls[0].invocation.reference,'Pack');
  assert.equal(calls[1].invocation.operationRefId,'op5');
  assert.deepEqual(calls[2].invocation.arguments,['new']);
  await check('calls','Ship');
  await load(cases.processRef);
  await selectNode('n1');
  await choose('processRef','B');
  await click(scope+'[data-cmd=open-process]');
  assert.equal(await evaluate(()=>document.querySelector('dialog[open] img')?.alt),'B');
  await evaluate(()=>document.querySelector('dialog[open] button').click());
  await check('process','B');
  await load(cases.collections);
  await selectNode('items');
  await choose('collectionId','orders-2');
  await choose('elementTypeId','OrderV2');
  assert.equal((await exportData('ids')).nodes.find(n=>n.id==='items').boundary.collectionId,'orders-2');
  await check('collection-ids','orders');
  for(const [parent,child] of [['loop','loop'],['conditional','conditional'],['loop','conditional'],
    ['conditional','expansion'],['expansion','expansion'],['interruptible','conditional']]){
    const name=parent+'-'+child;
    console.log('Checking',name);
    await load(cases.nested(parent,child));
    const before=(await exportData(name+'-before')).activityData.graph;
    await click(scope+'[data-action=fit]');
    const point=await evaluate(()=>{
      const el=document.querySelector('.region-hit[data-id="outer"]');
      const b=el.getBoundingClientRect();
      return {x:b.x+23,y:b.y};
    });
    for(const type of ['mousePressed','mouseReleased']) await command('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});
    const expansion=parent==='expansion';
    await choose(expansion?'mode':'label',expansion?'iterative':'Renamed');
    const after=(await exportData(name+'-after')).activityData.graph;
    assert.deepEqual(after.nodes,before.nodes);
    assert.deepEqual(after.regions.filter(r=>r.id!=='outer'),before.regions.filter(r=>r.id!=='outer'));
    assert.notDeepEqual(after.regions,before.regions);
    await check(name,expansion?'iterative':'Renamed');
  }
};
