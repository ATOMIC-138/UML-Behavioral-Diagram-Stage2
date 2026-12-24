const assert = require('node:assert/strict');

module.exports = async function expansionBindings({ newSession, tool, evaluate, selectNode, prop,
  setField, exportData, undo, redo, saveProject, upload, loaded, svg, screenshot }) {
  await newSession();
  await tool('process-algebra');
  await evaluate(() => {
    const select = document.querySelector('#pa-example');
    select.value = 'data';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#pa-load').click();
  });
  await loaded();
  const initial = await exportData('expansion-start');
  const owner = initial.nodes.find(n => n.interaction === 'iWork');
  await selectNode(owner.id);
  await evaluate(selector => {
    const bulk = document.querySelector(selector);
    bulk.closest('details').open = true;
    bulk.value += '\nin alternate : Order @left\nout alternate : Receipt @right';
    bulk.dispatchEvent(new Event('change', { bubbles: true }));
  }, prop('pins'));
  const original = (await exportData('expansion-pins')).activityData.graph;
  const pins = original.nodes.find(n => n.id === owner.id).pins;
  const bind = async (side, nodeId, pinId = null) => {
    assert.ok(await evaluate((side, value) => {
      const select = document.querySelector('#props [data-expansion="' + side + '"]');
      select.value = value;
      if (!select.value) return false;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, side, JSON.stringify([nodeId, pinId])));
  };
  const read = async name => (await exportData('expansion-' + name)).activityData.graph;
  const edge = (graph, id) => graph.edges.find(e => e.id === id);
  for (const [id,dir,inside,outside,other] of [
    ['items','in','consume','collect','web'], ['results','out','produce','archive','queue'],
  ]) {
    const input = dir === 'in';
    const key = input ? 'targetPin' : 'sourcePin';
    const pin = pins.find(p => p.dir === dir && p.name === 'alternate');
    await selectNode(id);
    await bind('element',owner.id,pin.id);
    await undo();
    assert.deepEqual(edge(await read(id+'-undo'),inside),edge(original,inside));
    await redo();
    assert.equal(edge(await read(id+'-redo'),inside)[key],pin.id);
    await selectNode(id);
    await bind('collection',other,input ? 'webOrder' : null);
    await setField(prop('collection'),id + 'Batch');
    await setField(prop('elementType'),input ? 'OrderLine' : 'ReceiptLine');
    const graph = await read(id+'-bound');
    assert.equal(edge(graph,outside)[input ? 'from' : 'to'],other);
    assert.equal(edge(graph,inside)[key],pin.id);
    assert.deepEqual(graph.nodes.find(n => n.id === id).boundary, {
      regionId:'batch', dir, collection:id+'Batch', elementType:input ? 'OrderLine' : 'ReceiptLine',
    });
  }
  const expected = await read('saved');
  const project = await saveProject('expansion-project');
  await newSession();
  await upload(project);
  await loaded();
  assert.deepEqual(await read('reopened'),expected);
  for (const mode of ['smart','structured']) {
    await evaluate(value => { document.querySelector('#fresh-layout').value = value; },mode);
    await tool('fresh-projection');
    assert.ok(await evaluate(value => document.querySelector('#toast').textContent.endsWith(' '+value),mode));
    assert.deepEqual(await read(mode),expected);
    const markup = await svg('expansion-' + mode);
    assert.match(markup,/itemsBatch : OrderLine/);
    assert.match(markup,/resultsBatch : ReceiptLine/);
    await screenshot('expansion-' + mode);
  }
  console.log('PASS 7.5 input/output bindings, history, isolated project, both layouts and SVG');
};
