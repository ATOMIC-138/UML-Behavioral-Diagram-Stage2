const assert = require('node:assert/strict');
const sample = require('../activity/expansionCollections.cjs');

module.exports = async function collections({command,generate,scope,click,evaluate,choose,setField,prop,
  exportData,tool,selectNode,undo,redo,download,newSession,upload,waitFor,state,svg,screenshot}) {
  const session=await newSession();
  assert.equal(await generate(sample.source,'smart',sample.context),null);
  const graph=async name=>(await exportData(name)).activityData.graph;
  const first=await graph('four');
  assert.equal(first.nodes.filter(n=>n.boundary).length,4);
  const region=async ()=>{
    const point=await evaluate(()=>{
      const r=document.querySelector('.region-hit[data-id=batch]').getBoundingClientRect();
      return {x:r.x+32,y:r.top};
    });
    for(const type of ['mousePressed','mouseReleased'])
      await command('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});
  };
  await region();
  await choose('mode','iterative');
  await setField(prop('padding'),'20');
  const original=await graph('iterative');
  assert.deepEqual(original,{...first,regions:[{...first.regions[0],mode:'iterative'}]});
  await click(scope+'[data-cmd=add-boundary][data-dir=in]');
  const added=(await graph('added')).nodes.find(n=>!first.nodes.some(old=>old.id===n.id));
  assert.equal(added.boundary.dir,'in');
  await choose('boundaryDir','out');
  await setField(prop('collection'),'invoices');
  assert.notEqual((await graph('rejected')).nodes.find(n=>n.id===added.id).boundary.collection,'invoices');
  await setField(prop('collection'),'archives');
  await setField(prop('elementType'),'Invoice');
  const expected=await graph('edited');
  assert.deepEqual(expected.nodes.find(n=>n.id===added.id).boundary,
    {dir:'out',regionId:'batch',collection:'archives',elementType:'Invoice'});
  await tool('delete');
  assert.deepEqual(await graph('deleted'),original);
  await undo();
  assert.deepEqual(await graph('undo'),expected);
  await redo();
  assert.deepEqual(await graph('redo'),original);
  await undo();
  const transfer=await download('export-json','.json','collections');
  const file=transfer+'.copy.json';
  const {readFileSync,writeFileSync}=require('node:fs');
  const content=readFileSync(transfer);
  assert.deepEqual(JSON.parse(content).activityData.graph,expected);
  writeFileSync(file,content);
  await command('Target.disposeBrowserContext',{browserContextId:session},null);
  await newSession();
  await upload(file);
  await waitFor('reopen',async()=> (await state()).projectionPath==='data');
  for(const layout of ['smart','structured']){
    await evaluate(mode=>{document.querySelector('#fresh-layout').value=mode;},layout);
    await tool('fresh-projection');
    assert.ok(await evaluate(mode=>document.querySelector('#toast').textContent.endsWith(' '+mode),layout));
    assert.deepEqual(await graph(layout),expected);
    const xml=await svg('collections-'+layout);
    assert.equal((xml.match(/data-kind="expansionNode"/g)||[]).length,5);
    for(const s of ['«iterative»','taxFlow','invoiceFlow','archives : Invoice']) assert.ok(xml.includes(s),s);
    await screenshot('collections-'+layout);
  }
  await selectNode('taxes');
  assert.ok(await evaluate(()=>document.querySelector('[data-field=boundaryDir]').disabled));
};
