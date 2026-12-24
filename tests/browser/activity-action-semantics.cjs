const assert = require('node:assert/strict');
const {readdirSync, writeFileSync} = require('node:fs');
const {join} = require('node:path');
const sample = require('../activity/actionSample.cjs');

module.exports = async ({command,evaluate,attach,artifacts,tab,generate,selectNode,
  state,waitFor,exportData,setField,click,undo,redo,scope}) => {
  const session = {command,evaluate,attach,artifacts,tab,scope,state,waitFor,exportData,click};
  const field = key => scope + '#props [data-sem="'+key+'"]';
  const apply = () => click(scope+'[data-cmd="apply-action"]');
  if (process.argv.includes('--accept-event')) {
    const edited = await require('./activity-accept-event.cjs')({
      ...session,generate,selectNode,field,apply,setField,undo,redo,
    });
    return verifyProject(session,edited);
  }
  assert.equal(await generate(sample.source,'smart',sample.context),null);
  await waitFor('actions',async () => (await state()).projectionPath === 'data');
  const initial = await exportData('actions-initial');
  let current = initial;
  const node = (type,doc=current) => doc.nodes.find(n => n.type === type);
  const history = async type => {
    const next = await exportData(type+'-edited');
    assert.notDeepEqual(next.activityData,current.activityData);
    await undo();
    assert.deepEqual((await exportData(type+'-undo')).activityData,current.activityData);
    await redo();
    assert.deepEqual((await exportData(type+'-redo')).activityData,next.activityData);
    current = next;
  };
  await selectNode(node('acceptTime').id);
  await setField(field('timeExpression'),'2 h');
  await apply();
  current = await exportData('relative');
  assert.equal(node('acceptTime').trigger,'relative');
  assert.equal(node('acceptTime').timeExpression,'2 h');
  await evaluate(s => {document.querySelector(s).value='absolute';},field('trigger'));
  await setField(field('timeExpression'),'2027-01-01T12:00:00Z');
  await apply();
  await history('acceptTime');
  assert.equal(node('acceptTime').trigger,'absolute');
  assert.equal(node('acceptTime').timeExpression,'2027-01-01T12:00:00Z');
  await selectNode(node('send').id);
  for (const [key,value] of Object.entries({signalRef:'Confirmed',target:'Customer',payload:'order.id'}))
    await setField(field(key),value);
  await click(field('payloadPin'));
  await apply();
  await history('send');
  const sent = node('send');
  assert.deepEqual([sent.signalRef,sent.payload,sent.target],['Confirmed','order.id','Customer']);
  assert.deepEqual(sent.pins,node('send',initial).pins);
  assert.deepEqual(sent.payloadPinIds,[sent.pins[0].id]);
  assert.equal(current.edges.find(e => e.kind === 'object').targetPin,sent.pins[0].id);
  await selectNode(sent.id);
  await setField(scope+'#props [data-field="pin-name"]','renamed');
  current = await exportData('send-renamed');
  assert.equal(node('send').pins[0].name,'renamed');
  assert.equal(node('send').pins[0].id,sent.pins[0].id);
  assert.deepEqual(node('send').payloadPinIds,sent.payloadPinIds);
  assert.equal(current.edges.find(e => e.kind === 'object').targetPin,sent.pins[0].id);
  await selectNode(node('raise').id);
  await evaluate(selector => {
    const bulk = document.querySelector(selector);
    bulk.closest('details').open = true;
  },scope+'#props [data-field="pins"]');
  await setField(scope+'#props [data-field="pins"]','in exception : Failure\nin backup : Timeout');
  current = await exportData('raise-before-binding');
  const backup = node('raise').pins.find(p => p.name === 'backup').id;
  await evaluate((selector,id) => {document.querySelector(selector).value = id;},field('valuePinId'),backup);
  await setField(field('exception'),'Timeout');
  await apply();
  await history('raise');
  const raised = node('raise');
  assert.equal(raised.exception,'Timeout');
  assert.equal(raised.valuePinId,backup);
  assert.equal(raised.pins[0].id,node('raise',initial).pins[0].id);
  assert.equal(raised.pins[1].type,'Timeout');
  assert.equal(raised.pins[1].role,'value');
  assert.equal(raised.pins[0].role,undefined);
  await verifyProject(session,current);
};

async function verifyProject({command,evaluate,attach,artifacts,tab,scope,state,waitFor,exportData,click},current) {
  const old = new Set(readdirSync(artifacts));
  await evaluate(() => [...document.querySelectorAll('.app-header button')].find(b => b.textContent === 'Save Project').click());
  const file = await waitFor('save project',() => readdirSync(artifacts).find(f => f.endsWith('.json') && !old.has(f)));
  const {browserContextId} = await command('Target.createBrowserContext',{},null);
  const target = await command('Target.createTarget',{url:'about:blank',browserContextId},null);
  await attach(target.targetId);
  await command('Browser.setDownloadBehavior',{browserContextId,behavior:'allow',downloadPath:artifacts},null);
  await command('Page.addScriptToEvaluateOnNewDocument',{source:'window.confirm = () => true;'});
  await command('Page.navigate',{url:process.env.GHIP_ACTIVITY_URL || 'http://127.0.0.1:5187/'});
  await waitFor('startup',async () => (await state())?.nodes.length);
  await tab('Activity Diagram');
  const {root} = await command('DOM.getDocument');
  const {nodeId} = await command('DOM.querySelector',{nodeId:root.nodeId,selector:'input[aria-label="Open File (Smart)"]'});
  await command('DOM.setFileInputFiles',{nodeId,files:[join(artifacts,file)]});
  await waitFor('open project',async () => (await state()).projectionPath === 'data');
  for (const mode of ['reopen','smart','structured']) {
    if (mode !== 'reopen') {
      await evaluate(layout => {document.querySelector('#fresh-layout').value = layout;},mode);
      await click(scope+'[data-action=fresh-projection]');
      assert.ok((await evaluate(() => document.querySelector('#toast').textContent)).endsWith(' '+mode));
    }
    const actual = await exportData('actions-'+mode);
    assert.deepEqual(actual.activityData,current.activityData);
    for (const n of actual.nodes) assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
    const positions = await evaluate(() => Array.from(document.querySelectorAll(
      '.activity-workspace #canvas [data-layer=nodes] rect[data-pin]'), rect => {
        const {x,y} = rect.getBoundingClientRect();
        return [rect.getAttribute('data-pin'),x,y];
      }));
    const pins = actual.nodes.flatMap(n => n.pins ?? []);
    assert.equal(positions.length,pins.length);
    assert.equal(new Set(positions.map(([,x,y]) => x+','+y)).size,pins.length);
    for (const [i,a] of actual.nodes.entries()) for (const b of actual.nodes.slice(i+1))
      assert.ok(a.x+a.width <= b.x || b.x+b.width <= a.x || a.y+a.height <= b.y || b.y+b.height <= a.y);
    const {data} = await command('Page.captureScreenshot',{format:'png'});
    writeFileSync(join(artifacts,mode+'.png'),Buffer.from(data,'base64'));
  }
}
