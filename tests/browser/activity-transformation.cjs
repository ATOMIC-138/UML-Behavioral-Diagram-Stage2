const assert = require('node:assert/strict');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { verifyProject } = require('./activity-action-semantics.cjs');

module.exports = async session => {
  const { command, artifacts, evaluate, generate, selectEdge, state, waitFor, exportData, download, setField, click, undo, redo, scope } = session;
  const annotations = { selectionBehavior: { id: 'select', reference: 'chooseFirst' },
    weight: 'threshold()', probability: 0.4, rateKind: 'continuous', rate: '8', units: 'Hz' };
  assert.equal(await generate('iSource . iSink . iOther . C', 'smart', {
    interactions: { iSource: { outputs: ['data : Packet'] }, iSink: { inputs: ['value : Message'], outputs: ['next : Message'] },
      iOther: { inputs: ['next : Message'] } },
    objectFlows: [
      { from: 'iSource', fromPin: 'data', to: 'iSink', toPin: 'value', ...annotations },
      { from: 'iSink', fromPin: 'next', to: 'iOther', toPin: 'next' },
    ],
  }), null);
  const initial = await exportData('transformation-before');
  const named = interaction => initial.nodes.find(node => node.interaction === interaction).id;
  const id = initial.edges.find(edge => edge.kind === 'object' && edge.from === named('iSource')).id;
  const flow = doc => doc.edges.find(edge => edge.id === id);
  const field = key => `${scope}#props [data-transformation="${key}"]`;
  const apply = () => click(`${scope}[data-cmd="apply-transformation"]`);
  const binding = { reference: 'decode', sourceType: 'Packet', resultType: 'Message' };
  const edited = { ...binding, reference: 'decodeV2' };
  const decoration = () => evaluate(id => Array.from(document.querySelectorAll('[data-transformation-edge]'))
    .filter(label => label.dataset.transformationEdge === id).map(label => label.textContent), id);
  const expectedLabel = '«transformation» decodeV2 (Packet → Message)';
  await selectEdge(id);
  await setField(field('reference'), binding.reference);
  await apply();
  assert.deepEqual((await exportData('transformation-invalid')).activitySemantic, initial.activitySemantic);
  for (const [key, value] of Object.entries(binding)) await setField(field(key), value);
  await apply();
  const added = await exportData('transformation-created');
  assert.deepEqual(flow(added).transformationBehavior, binding);
  await setField(field('reference'), edited.reference);
  await apply();
  const changed = await exportData('transformation-edited');
  assert.deepEqual(flow(changed).transformationBehavior, edited);
  assert.deepEqual({ ...flow(changed), transformationBehavior: undefined, waypoints: undefined },
    { ...flow(initial), transformationBehavior: undefined, waypoints: undefined });
  assert.deepEqual(changed.edges.filter(edge => edge.id !== id), initial.edges.filter(edge => edge.id !== id));
  await waitFor('annotated selected flow', async () => (await decoration()).includes(expectedLabel));
  assert.equal((await state()).semanticStatus, 'synced');
  await undo();
  assert.deepEqual((await exportData('transformation-undo')).activitySemantic, added.activitySemantic);
  await redo();
  assert.deepEqual((await exportData('transformation-redo')).activitySemantic, changed.activitySemantic);
  await click(`${scope}[data-cmd="clear-transformation"]`);
  assert.deepEqual((await exportData('transformation-cleared')).activitySemantic.document, initial.activitySemantic.document);
  await undo();
  await verifyProject(session, changed, 'transformation', async reopened => {
    assert.deepEqual(flow(reopened).transformationBehavior, edited);
    await waitFor('regenerated transformation', async () => (await decoration()).includes(expectedLabel));
  });
  const svg = readFileSync(await download('export-svg', '.svg', 'transformation-svg'), 'utf8');
  assert.ok(svg.includes(`data-transformation-edge="${id}"`) && svg.includes(expectedLabel));

  const legacy = structuredClone(changed);
  const { reference, ...types } = edited;
  const behaviorId = 'legacy-' + reference;
  for (const edge of [flow(legacy), legacy.activitySemantic.document.edges.find(edge => edge.id === id)]) {
    delete edge.transformationBehavior;
    edge.transformation = { ...types, behaviorId };
  }
  const file = join(artifacts, 'legacy-transformation.json');
  writeFileSync(file, JSON.stringify(legacy));
  const { root } = await command('DOM.getDocument');
  const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[aria-label="Open File (Smart)"]' });
  await command('DOM.setFileInputFiles', { nodeId, files: [file] });
  await waitFor('C transformation opened through Smart Open', async () =>
    (await decoration()).includes(`«transformation» ${behaviorId} (Packet → Message)`));
  const imported = await exportData('legacy-transformation-imported');
  assert.deepEqual(flow(imported).transformationBehavior, { ...types, reference: behaviorId });
  assert.equal(Object.hasOwn(flow(imported), 'transformation'), false);
};
