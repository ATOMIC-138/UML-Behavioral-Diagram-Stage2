const {writeFileSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const {verifyProject} = require('./activity-action-semantics.cjs');
const sample = require('../activity/actionSample.cjs');

module.exports = async session => {
  const {generate,selectNode,selectEdge,evaluate,exportData,scope,setField,click,undo,redo,waitFor,state} = session;
  const field = key => scope+'#props [data-selection="'+key+'"]';
  const read = key => evaluate(s => document.querySelector(s)?.value,field(key));
  const apply = () => click(scope+'[data-cmd="bind-selection"]');
  const clear = () => click(scope+'[data-cmd="clear-selection"]');
  const binding = (doc,id) => [...doc.nodes,...doc.edges].find(row => row.id === id).selectionBehavior;
  const context = {
    interactions:{iStart:{outputs:['item']},iWork:{inputs:['order']}},
    objectFlows:[{from:'iStart',fromPin:'item',to:'iWork',toPin:'order',rateKind:'continuous',units:'Hz'}],
  };
  assert.equal(await generate('iStart . iWork . C','smart',context),null);
  const original = await exportData('direct-before');
  const direct = original.edges.find(e => e.kind === 'object');
  await selectEdge(direct.id);
  await setField(field('reference'),'FIFO');
  await apply();
  const directId = await read('id');
  assert.ok(directId);
  const edited = await exportData('direct-edited');
  assert.deepEqual(binding(edited,direct.id),{id:directId,reference:'FIFO'});
  await undo();
  assert.equal(binding(await exportData('direct-undo'),direct.id),undefined);
  await redo();
  for (const layout of ['smart','structured']) {
    await evaluate(m => {document.querySelector('#fresh-layout').value=m;},layout);
    await click(scope+'[data-action=fresh-projection]');
    assert.ok((await evaluate(() => document.querySelector('#toast').textContent)).endsWith(' '+layout));
    const projected = await exportData('direct-'+layout);
    assert.deepEqual(projected.activitySemantic.document,edited.activitySemantic.document);
    assert.deepEqual(binding(projected,direct.id),{id:directId,reference:'FIFO'});
  }

  assert.equal(await generate(sample.source,'smart',sample.context),null);
  await waitFor('data',async () => (await state()).projectionPath === 'data');
  const initial = await exportData('selection-initial');
  const flow = initial.edges.find(e => e.kind === 'object');
  await selectNode('order');
  // Selecting a field immediately after double-clicking must cancel deferred label focus.
  await selectNode('order');
  assert.equal(await evaluate(async s => {
    const field = document.querySelector(s);
    field.focus();
    await new Promise(resolve => setTimeout(resolve,65));
    return document.activeElement.dataset.selection || document.activeElement.dataset.field;
  },field('reference')),'reference');
  await setField(field('reference'),'Oldest');
  await apply();
  const id = await read('id');
  assert.ok(id);
  await setField(field('reference'),'Priority < 3');
  await apply();
  assert.equal(await read('id'),id);
  const node = await exportData('selection-node');
  const expected = {id,reference:'Priority < 3'};
  assert.deepEqual(binding(node,'order'),expected);
  await evaluate((s,v) => {document.querySelector(s).value=v;},field('owner'),'edge:'+flow.id);
  await apply();
  const moved = await exportData('selection-moved');
  assert.equal(binding(moved,'order'),undefined);
  assert.deepEqual(binding(moved,flow.id),expected);
  assert.equal(moved.edges.find(e => e.id === flow.id).targetPin,flow.targetPin);
  await undo();
  assert.deepEqual((await exportData('move-undo')).activityData,node.activityData);
  await redo();
  await selectEdge(flow.id);
  assert.equal(await read('reference'),expected.reference);
  await clear();
  assert.equal(binding(await exportData('selection-cleared'),flow.id),undefined);
  await undo();
  await selectNode('order');
  await setField(field('reference'),'Newest');
  await setField(field('id'),'local-order-selector');
  await apply();
  const final = await exportData('selection-final');
  assert.deepEqual(binding(final,'order'),{id:'local-order-selector',reference:'Newest'});
  assert.deepEqual(binding(final,flow.id),expected);
  await verifyProject(session,final);
  const labels = await evaluate(()=>[...document.querySelectorAll(
    '.activity-workspace #canvas [data-selection-node], .activity-workspace #canvas [data-selection-edge]'
  )].map(g=>[g.dataset.selectionNode || g.dataset.selectionEdge,g.textContent]));
  assert.ok(labels.some(([owner,text])=>owner==='order' && text.includes('Newest')));
  assert.ok(labels.some(([owner,text])=>owner===flow.id && text.includes('Priority < 3')));
  await selectEdge(flow.id);
  assert.equal(await read('id'),id);
  assert.equal(await read('reference'),expected.reference);
  await evaluate(s => document.querySelector(s).scrollIntoView({block:'center'}),field('reference'));
  const capture = await session.command('Page.captureScreenshot',{format:'png'});
  writeFileSync(join(session.artifacts,'selection-inspector.png'),Buffer.from(capture.data,'base64'));
  await selectNode('order');
  assert.equal(await read('reference'),'Newest');
};
