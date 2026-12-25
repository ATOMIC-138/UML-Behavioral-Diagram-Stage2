const assert = require('node:assert/strict');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const sample = require('../../docs/ghip/object-store/input.json');

module.exports = async function objectStore({ generate, state, selectNode, prop, setField, exportData,
  download, undo, redo, tool, upload, waitFor, evaluate, toastText, scope, artifacts }) {
  assert.equal(await generate(sample.source, 'smart', sample.context), null);
  assert.equal((await state()).projectionPath, 'data');
  const before = await exportData('objects-before');
  const expected = structuredClone(before.activityData);
  const graph = expected.graph;
  assert.equal(graph.edges.filter(e => e.kind === 'object').length, 4);
  for (const [type, label, objectType, status] of [
    ['object', 'Copy', 'Memo', 'ready'], ['dataStore', 'Vault', 'File', 'closed'],
  ]) {
    const matches = graph.nodes.filter(n => n.type === type);
    assert.equal(matches.length, 1);
    const node = matches[0];
    assert.ok(graph.edges.some(e => e.to === node.id && e.sourcePin));
    assert.ok(graph.edges.some(e => e.from === node.id && e.targetPin));
    await selectNode(node.id);
    for (const [key, value] of Object.entries({ label, objectType, state: status })) {
      await setField(prop(key), value);
      node[key] = value;
      const saved = await exportData('objects-' + type + '-' + key);
      assert.deepEqual(saved.meta.source, before.meta.source);
      assert.deepEqual(saved.activityData, expected);
    }
  }
  await undo();
  assert.equal((await exportData('objects-undo')).activityData.graph.nodes.find(n => n.type === 'dataStore').state, 'open');
  await redo();
  const edited = await exportData('objects-edited');
  assert.deepEqual(edited.activityData, expected);
  const file = join(artifacts, 'objects-import.json');
  writeFileSync(file, JSON.stringify(edited));
  await tool('random');
  await upload(file, scope + '#file-input');
  await waitFor('reopen objects', async () => (await state()).projectionPath === 'data');
  assert.deepEqual((await exportData('objects-reopened')).activityData, expected);
  for (const layout of ['smart', 'structured']) {
    await evaluate(mode => { document.querySelector('#fresh-layout').value = mode; }, layout);
    await tool('fresh-projection');
    const message = await toastText();
    assert.ok(message.endsWith(' ' + layout), message);
    assert.deepEqual((await exportData('objects-' + layout)).activityData, expected);
    const svg = readFileSync(await download('export-svg', '.svg', 'objects-' + layout), 'utf8');
    for (const text of ['Copy : Memo', '[ready]', '«datastore»', 'Vault : File', '[closed]']) {
      assert.ok(svg.includes(text), text);
    }
    assert.doesNotMatch(svg, /NaN|Infinity/);
  }
  console.log('PASS 6.4/6.5/6.7 object and data store fields, flow IDs, history, reopen, both projections and SVG', artifacts);
};
