const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
module.exports=async({generate,click,scope,selectNode,selectEdge,exportData,evaluate,undo,redo,download,setField,prop})=>{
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
};
