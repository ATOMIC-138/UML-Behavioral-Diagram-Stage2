const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const weakCases=[
 ['i1 seq i2',['p','p'],['01']],
 ['i1 seq (i2 par i3)',['p,q','p','r'],['01']],
 ['(i1 par i2) seq i3',['p','r','p'],['02']],
 ['(i1 par i2) seq (i3 par i4)',['p','r','p','r'],['02','13']],
 ['i1 seq i2 seq i3',['p','r','p'],['02']],
 ['i1 seq (i2 seq i3)',['p','p','p'],['01','02','12']],
 ['(i1 seq i2) par i3',['p','p','p'],['01']],
 ['i1 seq i1',['A','B'],[]],
];
async function weak(p,helpers) {
  const {ad,action,capture,native,saveProject,reopen,fresh,evidence,clearDiagram}=helpers;
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  const inspector=p.locator('.process-inspector:has(#process-target-select)');
  await inspector.locator('summary').first().click();
  await inspector.locator('details summary').click();
  async function bind(root,values){
    await root.getByText('設定 seq 弱序',{exact:true}).click();
    const inputs=root.locator('[data-weak-site]');
    assert.equal(await inputs.count(),values.length);
    for(const [i,v] of values.entries())await inputs.nth(i).fill(v);
    await root.getByText('確認動作相依',{exact:true}).click();
    assert.equal(await inputs.count(),0);
  }
  for(const [source,participants,want] of weakCases){
    await clearDiagram(p);
    const reason=await native(p,source,{});
    assert.match(reason,/seq/);
    assert.equal((await capture(p)).nodes.length,0);
    await action(p,'process-algebra');
    await bind(ad(p),participants);
    await ad(p).locator('#pa-load').click();
    assert.equal(await ad(p).locator('#pa-error').textContent(),'');
    const before=await capture(p);
    function check(d) {
      const table=d.meta.source.context.weakSequence;
      assert.equal(table.source,source);
      const reach=[];
      for(const [i] of table.sites.entries()){
        const seen=new Set(['a'+i]);
        for(const id of seen)for(const e of d.edges)if(e.from===id)seen.add(e.to);
        for(const [j] of table.sites.entries())if(i!==j&&seen.has('a'+j))reach.push(String(i)+j);
      }
      assert.deepEqual(reach,want);
      assert.deepEqual(table,before.meta.source.context.weakSequence);
    }
    check(before);
    await inspector.locator('textarea').first().fill(source);
    await inspector.locator('textarea').nth(1).fill('');
    await bind(inspector,participants);
    const [popup]=await Promise.all([p.context().waitForEvent('page'),inspector.getByText('Generate preview',{exact:true}).click()]);
    try {
      await ad(popup).locator('#doc-status[data-projection-path=data]').waitFor({state:'attached'});
      check(await capture(popup));
      await reopen(p,await saveProject(p));
      check(await capture(p));
      for(const mode of ['smart','structured']){
        for(const page of [p,popup]){
          await ad(page).locator('#fresh-layout').selectOption(mode);
          check(await fresh(page));
          await evidence(page,'seq-'+weakCases.findIndex(c=>c[0]===source)+'-'+mode+(page===p?'-native':'-common'));
        }
      }
    } finally {await popup.close();}
    console.log('PASS',source,JSON.stringify(want),reason);
    if(!await inspector.locator('textarea').first().isVisible())await inspector.locator('summary').first().click();
    if(!await inspector.locator('textarea').nth(1).isVisible())await inspector.locator('details summary').click();
  }
  for(const source of ['i1 seq (ref Prepare)','i1 seq (i2 alt[x,y] i3)','i1 seq (loop(2,4)[ok]: i2 . C)']){
    const ctx={definitions:{Prepare:{kind:'AD',source:'ref Inner'},Inner:{kind:'AD',source:'i2 . C'}}};
    const before=await capture(p);
    assert.ok(await native(p,source,ctx));
    await action(p,'process-algebra');
    await ad(p).getByText('設定 seq 弱序',{exact:true}).click();
    const reason=await ad(p).locator('[data-weak-order] [role=status]').textContent();
    assert.match(reason,/Weak ordering/);
    await p.keyboard.press('Escape');
    const after=await capture(p);
    assert.deepEqual(after.activityData,before.activityData);
    assert.deepEqual(after.nodes,before.nodes);
    assert.deepEqual(after.edges,before.edges);
    console.log('SAFE',source,reason);
  }
}

module.exports={weak};
