const assert=require('node:assert/strict');
module.exports=async function partitions({command,newSession,tool,evaluate,scope,click,exportData,
  selectNode,setField,undo,redo,upload,state,waitFor,download,screenshot,svg}){
  const session=await newSession();
  await tool('process-algebra');
  await evaluate(()=>{
    const field=document.querySelector('#pa-example');
    field.value='partitions';
    field.dispatchEvent(new Event('change',{bubbles:true}));
    document.querySelector('#pa-load').click();
  });
  const loaded=()=>waitFor('partition graph',async()=>(await state()).projectionPath==='partitions');
  await loaded();
  const graph=async name=>(await exportData(name)).activityPartitions.graph;
  const first=await graph('partition-before');
  const node=first.nodes.find(n=>n.interaction==='iQuote');
  const button=(action,id)=>scope+'#props [data-partition-action="'+action+'"][data-key="'+id+'"]';
  const lane=async id=>{
    const point=await evaluate(id=>{
      const b=document.querySelector('.lane-header[data-id="'+id+'"]').getBoundingClientRect();
      return {x:b.x+b.width/2,y:b.y+b.height/2};
    },id);
    for(const type of ['mousePressed','mouseReleased']) await command('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});
  };
  await selectNode(node.id);
  await click(button('include','d1-p3'));
  const multi=await graph('multi');
  assert.ok(multi.plan.members.find(m=>m.nodeId===node.id).explicit.includes('d1-p3'));
  await click(button('exclude','company'));
  assert.deepEqual(await graph('conflict'),multi);
  await undo();
  assert.deepEqual(await graph('undo'),first);
  await redo();
  await lane('d1-p1');
  await click(button('add','d1'));
  const added=(await graph('added')).plan.parts.find(p=>!first.plan.parts.some(x=>x.id===p.id));
  assert.ok(added);
  await click(button('child',added.id));
  const child=(await graph('child')).plan.parts.find(p=>p.parent===added.id);
  assert.ok(child);
  await click(scope+'[data-jump-part="'+child.id+'"]');
  assert.equal(await evaluate(()=>document.activeElement.closest('[data-part-id]')?.dataset.partId),child.id);
  await setField(button('name',child.id),'Field office');
  await click(button('move','d2-p2')+'[value="-1"]');
  const expected=await graph('ordered');
  assert.deepEqual(expected.plan.members,multi.plan.members);
  assert.deepEqual(expected.plan.parts.filter(p=>p.dimension==='d2').map(p=>p.id),['d2-p2','d2-p1']);
  const transfer=await download('export-json','.json','tree');
  const fs=require('node:fs'), file=transfer+'.copy.json';
  fs.copyFileSync(transfer,file);
  await command('Target.disposeBrowserContext',{browserContextId:session},null);
  await newSession();
  await upload(file);
  await loaded();
  for(const layout of ['smart','structured']){
    await evaluate(mode=>{document.querySelector('#fresh-layout').value=mode;},layout);
    await tool('fresh-projection');
    assert.ok(await evaluate(mode=>document.querySelector('#toast').textContent.endsWith(' '+mode),layout));
    assert.deepEqual(await graph(layout),expected);
    const xml=await svg('tree-'+layout);
    for(const text of ['Field office','Company','data-allocation="R1"','partition·'+child.id]) assert.ok(xml.includes(text),text);
    await screenshot('tree-'+layout);
  }
};
