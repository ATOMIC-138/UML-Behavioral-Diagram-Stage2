const assert = require('node:assert/strict');
const sample = require('../activity/acceptEventSample.cjs');

module.exports = async ({generate,click,selectNode,scope,field,apply,evaluate,setField,exportData,undo,redo,state,waitFor}) => {
  const nested = '([interrupt[iCancel: iRecover . C]]: ([accept[iEvent: iHandle . C]]: iReceive . iWork . C))';
  const context = {interactions:{iReceive:{kind:'accept',label:'Incoming'}},
    options:{regionConditions:{iCancel:'expired'}}};
  assert.equal(await generate(nested,'smart',context),null);
  const mixed = await exportData('handler');
  const handler = mixed.nodes.find(n => n.handlerTrigger);
  const ordinary = mixed.nodes.find(n => n.acceptEvent);
  assert.ok(mixed.edges.some(e => e.handler?.kind === 'region'));
  await selectNode(handler.id);
  assert.equal(await evaluate(s => document.querySelector(s)?.textContent.includes('Handler trigger'),scope+'#props'),true);
  assert.equal(await evaluate(s => !!document.querySelector(s),field('eventRef')),false);

  await selectNode(ordinary.id);
  await setField(field('eventRef'),'LocalEvent');
  await apply();
  for (const mode of ['smart','structured']) {
    await evaluate(m => {document.querySelector('#fresh-layout').value=m;},mode);
    await click(scope+'[data-action=fresh-projection]');
    assert.ok((await evaluate(() => document.querySelector('#toast').textContent)).endsWith(' '+mode));
    const after = await exportData('mixed-'+mode);
    assert.equal(after.nodes.find(n => n.id === ordinary.id).acceptEvent.eventRef,'LocalEvent');
    assert.deepEqual(after.activityHandlers,mixed.activityHandlers);
  }
  assert.equal(await generate(sample.source,'smart',sample.context),null);
  await waitFor('accept data',async () => (await state()).projectionPath === 'data');
  const initial = await exportData('accept-before');
  const [a,b] = initial.nodes.filter(n => n.type === 'accept');
  await selectNode(b.id);
  await setField(field('eventRef'),'OrderReady');
  const pin = b.pins[1].id;
  await evaluate((s,id) => {document.querySelector(s).value=id;},field('resultPinId'),pin);
  await apply();
  const edited = await exportData('accept-edited');
  assert.deepEqual(edited.nodes.find(n => n.id === a.id).acceptEvent,a.acceptEvent);
  assert.deepEqual(edited.nodes.find(n => n.id === b.id).acceptEvent,
    {nodeId:b.id,interactionId:'iReceive',eventRef:'OrderReady',resultPinId:pin});
  await undo();
  assert.deepEqual((await exportData('accept-undo')).activityData,initial.activityData);
  await redo();
  assert.deepEqual((await exportData('accept-redo')).activityData,edited.activityData);
  await selectNode(b.id);
  await setField(scope+'#props [data-field="pin-name"][data-pin-id="'+pin+'"]','renamed');
  const renamed = await exportData('accept-renamed');
  const result = renamed.nodes.find(n => n.id === b.id);
  assert.equal(result.pins[1].name,'renamed');
  assert.equal(result.acceptEvent.resultPinId,pin);
  return renamed;
};
