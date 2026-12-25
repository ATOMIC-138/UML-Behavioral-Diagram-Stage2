const assert = require('node:assert/strict');
const {matrix,source,combined} = require('../activity/mixedOptions.cjs');

module.exports = async function mixed(p,{ad,action,capture,saveProject,reopen,fresh,clickVisibleEdge}) {
  p.setDefaultTimeout(8000);
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  async function generate(pa,context,layout) {
    await action(p,'process-algebra');
    await ad(p).locator('#pa-source').fill(pa);
    await ad(p).locator('#pa-context').fill(JSON.stringify(context));
    await ad(p).locator('input[name=pa-layout][value="'+layout+'"]').check();
    await ad(p).locator('#pa-load').click();
    const error = await ad(p).locator('#pa-error').textContent();
    if (error) { console.log('Rejected:',error); await p.keyboard.press('Escape'); }
    return error;
  }
  for (const layout of ['smart','structured']) {
    for (const [name,pa,options] of matrix) {
      console.log('Testing',layout,name);
      assert.equal(await generate(pa,{...combined,options},layout),'');
      const key = options.regionConditions ? 'activityHandlers' : 'activityData';
      const initial = await capture(p);
      assert.ok(initial[key]);
      assert.deepEqual(initial.meta.activity,options.activityDeclaration);
      assert.equal(initial.edges.filter(e=>e.kind==='object').length,options.dataBindings ? 2 : 0);
      if (name==='all') {
        const event=ad(p).locator('input[data-event-edge]').first();
        await event.fill('iUpdated');
        await ad(p).locator('[data-cmd=apply-handlers]').click();
        assert.ok((await capture(p)).edges.some(e=>e.handler?.event==='iUpdated'));
      }
      const original = await capture(p);
      const edge = original.edges.find(e=>e.id==='read') ?? original.edges.find(e=>e.kind==='control');
      await action(p,'fit');
      await clickVisibleEdge(p,edge.id);
      const weight=ad(p).locator('input[data-field=weight]');
      await weight.fill('3');
      await weight.press('Tab');
      const edited=await capture(p);
      assert.equal(edited.edges.find(e=>e.id===edge.id).weight,'3');
      await action(p,'undo');
      assert.deepEqual((await capture(p))[key],original[key]);
      await action(p,'redo');
      assert.deepEqual((await capture(p))[key],edited[key]);
      const project=await saveProject(p);
      assert.ok(JSON.parse(project).diagrams.activity);
      await reopen(p,project);
      assert.deepEqual((await capture(p))[key],edited[key]);
      await ad(p).locator('#fresh-layout').selectOption(layout);
      const rebuilt=await fresh(p);
      assert.deepEqual(rebuilt[key],edited[key]);
      assert.deepEqual(rebuilt.meta.activity,options.activityDeclaration);
      assert.equal(rebuilt.edges.find(e=>e.id===edge.id).weight,'3');
      if(options.dataBindings) {
        const review=rebuilt.nodes.find(n=>n.interaction==='iReview');
        assert.equal(rebuilt.edges.find(e=>e.id==='read').targetPin,review.pins.find(pin=>pin.dir==='in').id);
        assert.equal(rebuilt.edges.find(e=>e.id==='write').sourcePin,review.pins.find(pin=>pin.dir==='out').id);
      }
      if(name==='all') assert.ok(rebuilt.edges.some(e=>e.handler?.event==='iUpdated'));
      const svg=await capture(p,'export-svg');
      assert.match(svg,/weight = 3/);
      assert.doesNotMatch(svg,/NaN|Infinity/);
      if(options.dataBindings) assert.match(svg,/data-edge="write"/);
      if(name==='catch') assert.match(svg,/ReviewError/);
      if (name==='all' && process.env.GHIP_CAPTURE_DIR) {
        const fs = require('node:fs'), dir = process.env.GHIP_CAPTURE_DIR;
        fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(dir+'/mixed-'+layout+'.svg',svg);
        await ad(p).locator('#canvas-wrap').screenshot({path:dir+'/mixed-'+layout+'.png',style:'#toast,.global-banner {visibility:hidden !important}'});
      }
      console.log('PASS',layout,name,rebuilt.meta.layoutState);
    }
    const before=await capture(p);
    const invalid=structuredClone(combined);
    invalid.options.dataBindings.edges[0].targetPin='missing';
    assert.match(await generate(source,invalid,layout),/pin/i);
    const after=await capture(p);
    for (const key of ['nodes','edges','activityHandlers']) assert.deepEqual(after[key],before[key]);
    console.log('PASS rejected mixed binding preserved diagram',layout);
  }
};
