import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const base = 'fixtures/afo/review/';
const rows = read(process.argv[2] || base + 'after.json');
assert.equal(rows.length, 17);
const old = read(base + 'history.json');
assert.deepEqual(old, read(base + 'latest.json'));
const server = await createServer({configFile:false,server:{middlewareMode:true,watch:null},appType:'custom'});
try {
  const load = file => server.ssrLoadModule('/src/sequence/' + file + '.js');
  const { prettyToRaw } = await load('pretty/adapter');
  const { computeInitialLayout } = await load('layout/layoutEngine');
  const { parseImportedJson, serializeLayout } = await load('persistence/storage');
  const { renderModelToSvgString } = await load('renderer/sequenceSvgRenderer');
  const reopen = model => parseImportedJson(serializeLayout(model),computeInitialLayout).model;
  for (const [i, row] of rows.entries()) {
    const n = i + 1;
    const accepted = ![11,12,13,14,16].includes(n);
    assert.equal(old[i].source,row.source);
    assert.equal(Boolean(old[i].model),[1,2,3,4,10].includes(n));
    assert.equal(row.compatible,accepted);
    assert.equal(old[i].compatible,accepted);
    if (!accepted) {
      assert.equal(row.error,old[i].error);
      assert.ok(row.error && !row.model);
      continue;
    }
    assert.ok(row.model,row.error);
    const sd = reopen(row.model);
    const order = sd.messages.map(m=>m.interaction);
    const expected = n === 15 ? [] : [9,17].includes(n) ? ['i2'] :
      [2,5,6].includes(n) ? ['i1','i2','i3'] : [3,4].includes(n) ? ['i1','i2'] : ['i1'];
    assert.deepEqual(order,expected);
    for (const message of sd.messages) {
      const interaction = row.model.meta.context.interactions[message.interaction];
      assert.deepEqual([message.sender,message.receiver],[interaction.from,interaction.to]);
    }
    if ([2,3].includes(n)) assert.equal(sd.fragments[0].type,'strict');
    if ([4,5].includes(n)) assert.deepEqual(sd.fragments[0].operands.map(o=>o.guard),expected.map((_,j)=>'g'+(j+1)));
    if (n===10) assert.equal(sd.fragments[0].headerNote,'Check');
    if ([15,17].includes(n)) {
      assert.equal(sd.references[0].targetDiagramId,'Prepare');
      assert.equal(sd.interactionDefinitions.Prepare.messages[0].interaction,'i1');
    }
    assert.doesNotMatch(renderModelToSvgString(sd),/NaN|undefined/);
  }
  console.log('PASS 16 review cases and additional operand reference');
  const summary = {};
  for (const name of ['fragments','workflow','messages']) {
    const input = read('src/sequence/pretty/' + name + '.json');
    const generate = () => computeInitialLayout(prettyToRaw(structuredClone(input)));
    const signature = sd => ({
      operators:sd.fragments.map(f=>f.type), messages:sd.messages.map(m=>[m.interaction,m.type]),
      activations:sd.activations?.length ?? 0, notes:sd.notes?.length ?? 0,
    });
    const generated = generate();
    summary[name] = signature(generated);
    assert.deepEqual(signature(reopen(generated)),summary[name]);
    assert.deepEqual(signature(generate()),summary[name]);
    assert.doesNotMatch(renderModelToSvgString(generated),/NaN|undefined/);
  }
  fs.writeFileSync(base+'native.json',JSON.stringify(summary,null,2)+'\n');
  console.log('PASS native examples, reopen, independent regeneration and SVG');
} finally {
  await server.close();
}
