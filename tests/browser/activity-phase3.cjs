const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
module.exports=async({command,generate,click,scope,selectNode,selectEdge,exportData,evaluate,undo,redo,download,setField,prop})=>{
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
      assert.deepEqual(next.activityData.graph,saved.activityData.graph);
      const svg=readFileSync(await download('export-svg','.svg',name+'-'+layout),'utf8');
      assert.ok(svg.includes(token),token);
      assert.ok(!svg.includes('NaN'));
    }
  };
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
