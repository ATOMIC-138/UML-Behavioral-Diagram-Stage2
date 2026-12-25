// Run after npm.cmd run build with playwright-core on NODE_PATH.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const sample = require('../../../fixtures/rs-order-conversion.smd.json');
(async () => {
  const server = await (await import('vite')).preview({preview:{host:'127.0.0.1',port:0}});
  let browser;
  try {
    browser = await chromium.launch({channel:'msedge',headless:true});
    const context = await browser.newContext({viewport:{width:1680,height:1120}});
    const errors = [];
    context.on('page', p => p.on('pageerror', e => errors.push(e.message)));
    const page = await context.newPage();
    await page.goto(server.resolvedUrls.local[0]);
    await page.getByRole('tab',{name:/^Sequence Diagram/}).click();
    const inspector = page.locator('.process-inspector');
    await inspector.locator('summary').first().click();
    await inspector.locator('details summary').click();
    await inspector.locator('textarea').nth(1).fill(JSON.stringify(sample.meta.context));
    async function generate(source) {
      await inspector.locator('textarea').first().fill(source);
      const [child] = await Promise.all([context.waitForEvent('page'),
        inspector.getByRole('button',{name:'Generate preview'}).click()]);
      const root = child.locator('.workspace-slot:not([hidden]) .sequence-workspace');
      await root.locator('.dsd-fragment-handle').first().waitFor();
      return {child,root};
    }
    const save = async ({child,root}) => {
      const [download] = await Promise.all([child.waitForEvent('download'),
        root.getByRole('button',{name:'Save JSON',exact:true}).click()]);
      return JSON.parse(await fs.readFile(await download.path(),'utf8'));
    };
    const first = await generate('i1 alt[g1,g2] i2 alt[g3] i3');
    await first.root.locator('.dsd-fragment-handle').first().click();
    await first.child.getByLabel('Operand 3 guard (optional)',{exact:true}).fill('retry');
    await first.child.getByRole('button',{name:'Update Fragment'}).click();
    const edited = await save(first);
    assert.equal(edited.meta.source,'i1 alt[g1,g2] i2 alt[retry] i3');
    assert.ok(!edited.meta.sourceStale);
    const fresh = await generate(edited.meta.source);
    const model = await save(fresh);
    assert.deepEqual(model.fragments[0].operands.map(op=>op.guard),['g1','g2','retry']);
    await fresh.child.screenshot({path:'fixtures/afo/review/guards.png'});
    await fs.writeFile('fixtures/afo/review/edited.json',JSON.stringify(edited,null,2)+'\n');
    // A real extension must not disconnect the child definition from its operand.
    const definition = {kind:'SD',source:'i1 . C'};
    const invariant = {kind:'stateInvariant',id:'ready',position:'before',condition:'ready',
      targets:[{kind:'lifeline',id:'OrderService'}]};
    const input = {...sample.meta.context,definitions:{Prepare:definition},
      messageUsages:[],coregions:[],afo:{records:[invariant]}};
    await inspector.locator('textarea').nth(1).fill(JSON.stringify(input));
    const preview = await generate('(ref Prepare) alt (i2 . C)');
    const ref = preview.root.locator('.dsd-reference').first();
    await preview.root.getByRole('button',{name:'Fit to View',exact:true}).click();
    for (const [name,mode] of [['Collapse','collapsed'],['Expand','expanded']]) {
      const box = await ref.locator('[data-frame-key]').first().boundingBox();
      assert.ok(box);
      await preview.child.mouse.click(box.x+box.width/2,box.y+1,{button:'right'});
      await preview.child.getByRole('button',{name,exact:true}).click();
      assert.equal(await ref.getAttribute('data-display-mode'),mode);
    }
    const saved = await save(preview);
    assert.equal(saved.references[0].parentOperandIndex,0);
    assert.equal(saved.interactionDefinitions.Prepare.messages[0].interaction,'i1');
    assert.ok(saved.meta.afo.records.some(r=>r.id==='ready'));
    const rebuilt = await save(await generate(saved.meta.source));
    assert.equal(rebuilt.interactionDefinitions.Prepare.messages[0].interaction,'i1');
    console.log(browser.version(),'PASS extended reference preview, collapse, expand, save and fresh generation');
    assert.deepEqual(errors,[]);
    console.log(browser.version(),'PASS ProcessInspector -> SD preview -> guard edit -> JSON -> fresh generation');
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
