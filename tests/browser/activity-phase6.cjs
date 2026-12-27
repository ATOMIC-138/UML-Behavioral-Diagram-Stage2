const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {meta} = require('../../fixtures/rs-order-conversion.smd.json');
const url = process.env.GHIP_ACTIVITY_URL || 'http://127.0.0.1:5193/';
const ad = p => p.locator('.activity-workspace');
const upload = (p,file) => p.getByLabel('Open File (Smart)').setInputFiles(file);
const action = (p,key) => ad(p).locator('[data-action="'+key+'"]').first().click();
// Space only the automated export clicks. No retry, timeout or assertion
// changes. --burst-downloads retains the original stress schedule.
const lastExport=new WeakMap();
async function paceExport(p) {
  if (!process.argv.includes('--decision') || process.argv.includes('--burst-downloads')) return;
  const wait=150-(performance.now()-(lastExport.get(p)??-Infinity));
  if(wait>0) await new Promise(resolve=>setTimeout(resolve,wait));
  lastExport.set(p,performance.now());
}
const capture = async (p,key='export-json') => {
  await paceExport(p);
  const [download] = await Promise.all([p.waitForEvent('download'),action(p,key)]);
  const text = fs.readFileSync(await download.path(),'utf8');
  return key==='export-svg' ? text : JSON.parse(text);
};
const expressions = [
  'i1', 'i1 >> i2 >> i3', 'i1 . i2 . C', 'i1 alt[g1,g2] i2',
  'i1 alt[g1,g2] i2 alt[g3] i3', '(loop(2,4)[ok]: i1 . C)', '(["Check"]: i1 . C)',
  '([expansion[parallel]]: i1 . C)', '([interrupt[i2:i3 . C]]: i1 . C)', 'ref Prepare',
];
const context = source => source==='ref Prepare'
  ? {...meta.context,definitions:{Prepare:{kind:'AD',source:'i1 . C'}}} : meta.context;
async function native(p,source,ctx=context(source)) {
  await action(p,'process-algebra');
  await ad(p).locator('#pa-source').fill(source);
  await ad(p).locator('#pa-context').fill(JSON.stringify(ctx));
  await ad(p).locator('#pa-load').click();
  const error = await ad(p).locator('#pa-error').textContent();
  if (error) await p.keyboard.press('Escape');
  return error;
}
async function clearDiagram(p) {
  // The default workspace opens a sample. Clear it without supplying a saved drawing.
  await ad(p).locator('#file-input').setInputFiles({
    name:'empty.json',mimeType:'application/json',buffer:Buffer.from('{"nodes":[],"edges":[]}')
  });
  await ad(p).locator('#doc-status[data-projection-path=none]').waitFor({state:'attached'});
  await ad(p).locator('.node-hit').first().waitFor({state:'detached'});
  const blank=await capture(p);
  assert.deepEqual(blank.nodes,[]);
  assert.deepEqual(blank.edges,[]);
}
function semantics(doc) {
  const index=id=>doc.nodes.findIndex(node=>node.id===id);
  return {
    nodes:doc.nodes.map(n=>[n.type,n.interaction,n.label,n.ref]),
    edges:doc.edges.map(e=>[index(e.from),index(e.to),e.kind,e.label,e.constraint,e.loopBounds,e.handler?.event]),
    regions:doc.regions?.map(r=>[r.kind,r.mode,r.label,r.members.map(index)]),
  };
}
async function matrix(p) {
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  const inspector = p.locator('.process-inspector:has(#process-target-select)');
  await inspector.locator('summary').first().click();
  await inspector.locator('details summary').click();
  const failures=[];
  for (const source of expressions) {
    await clearDiagram(p);
    const reason=await native(p,source);
    const path=reason || await ad(p).locator('#doc-status').getAttribute('data-projection-path');
    assert.equal(reason,'');
    const original=semantics(await capture(p));
    assert.deepEqual(semantics(await fresh(p)),original);
    await clearDiagram(p);
    await inspector.locator('textarea').first().fill(source);
    await inspector.locator('textarea').nth(1).fill(JSON.stringify(context(source)));
    const [popup]=await Promise.all([p.context().waitForEvent('page'),inspector.getByText('Generate preview',{exact:true}).click()]);
    try {
      await ad(popup).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
      const preview=await capture(popup);
      const route=await ad(popup).locator('#doc-status').getAttribute('data-projection-path');
      console.log(source, 'native',path,'preview',route,preview.nodes.map(n=>n.label).join('/'));
      assert.equal(path,route);
      assert.ok(['branches','data','semantic','handlers'].includes(path));
      assert.deepEqual(semantics(preview),original);
      assert.deepEqual(semantics(await fresh(popup)),original);
    } catch(e) { failures.push([source,e.message]); }
    finally { await popup.close(); }
  }
  assert.deepEqual(failures,[]);
}
async function saveProject(p) {
  await paceExport(p);
  const [download]=await Promise.all([p.waitForEvent('download'),p.getByText('Save Project',{exact:true}).click()]);
  return fs.readFileSync(await download.path());
}
const projectFile=buffer=>({name:'phase6.project.json',mimeType:'application/json',buffer});
async function reopen(p,buffer) {
  await p.reload({waitUntil:'domcontentloaded'});
  await upload(p,projectFile(buffer));
  await p.getByText(/Opened project "phase6.project.json"/).waitFor();
  await ad(p).locator('#doc-status[data-semantic-status=synced]').waitFor();
}
async function fresh(p) {
  await action(p,'fresh-projection');
  await ad(p).locator('#toast').filter({hasText:'已從語意模型重新投影'}).waitFor();
  return capture(p);
}
async function evidence(p,name) {
  const svg=await capture(p,'export-svg');
  assert.match(svg,/<svg/);
  assert.doesNotMatch(svg,/NaN|Infinity/);
  if (process.env.GHIP_CAPTURE) {
    const out=process.env.GHIP_CAPTURE_DIR || require('node:os').tmpdir();
    fs.writeFileSync(require('node:path').join(out,name+'.svg'),svg);
    await ad(p).locator('#canvas-wrap').screenshot({style:'#toast,.global-banner {visibility:hidden !important}',path:require('node:path').join(out,name+'.png')});
  }
  return svg;
}
async function editAndReject(p) {
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  const source=expressions[4];
  assert.equal(await native(p,source),'');
  const doc=await capture(p);
  const node=doc.nodes.find(n=>n.interaction==='i2');
  const edge=doc.edges.find(e=>e.to===node.id);
  const hit=ad(p).locator('.node-hit[data-id="'+node.id+'"]');
  await hit.click();
  const label=ad(p).locator('textarea[data-field=label]');
  await label.fill('Pack amended order');
  await label.press('Tab');
  // Blur redraws the SVG. Let Playwright wait for the new path to be stable
  // and receive pointer events, then verify the edited edge by ID.
  await ad(p).locator('.edge-hit[data-id="'+edge.id+'"]').click();
  const guard=ad(p).locator('input[data-field=label]');
  await guard.fill('[ready]');
  await guard.press('Tab');
  const edited=await capture(p);
  assert.equal(edited.edges.find(e=>e.id===edge.id).label,'[ready]');
  assert.equal(edited.nodes.find(n=>n.id===node.id).label,'Pack amended order');
  const handle=ad(p).locator('.seg-handle[data-id="'+edge.id+'"]').first();
  await handle.waitFor();
  const box=await handle.boundingBox();
  const horizontal=await handle.evaluate(el=>el.classList.contains('h'));
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x+(horizontal?0:32),y+(horizontal?32:0),{steps:8});
  await p.mouse.up();
  const before=await capture(p);
  assert.ok(before.edges.some(e=>e.manual));
  assert.deepEqual(before.activityBranches,edited.activityBranches);
  // Group C migrates legacy snapshots once. Check migration and idempotence
  // before testing that invalid input never changes the shared library.
  let saved=await saveProject(p);
  if (JSON.parse(saved).sharedLibraries?.exchange === undefined) {
    await reopen(p,saved);
    const migrated=await saveProject(p);
    const lib=JSON.parse(migrated).sharedLibraries.exchange;
    const sites=lib.usages.flatMap(u=>u.sites);
    assert.ok(sites.some(s=>s.legacy && s.diagram==='SD'));
    assert.equal(new Set(sites.map(s=>s.id)).size,sites.length);
    assert.deepEqual((await capture(p)).activityBranches,before.activityBranches);
    assert.deepEqual((await capture(p)).edges,before.edges);
    saved=migrated;
  }
  await reopen(p,saved);
  const reopened=await capture(p);
  assert.deepEqual(JSON.parse(await saveProject(p)).sharedLibraries,JSON.parse(saved).sharedLibraries);
  assert.deepEqual(reopened.activityBranches,before.activityBranches);
  assert.deepEqual(reopened.edges,before.edges);
  const original=reopened;
  const initialLibraries=JSON.parse(saved).sharedLibraries;
  const draft=initialLibraries.processWorkspace.draft;
  const inspector=p.locator('.process-inspector:has(#process-target-select)');
  await inspector.locator('summary').first().click();
  await inspector.locator('details summary').click();
  const invalid={...meta.context,objectFlows:[{from:'i1',fromPin:'bad',to:'i2',toPin:'bad'}]};
  for (const bad of ['i1 seq i2','i1 seq (i2 par i3)','(opt[ok]: i1 . C)','(ignore[i1]: i2 . C)','i1 alt i2 >> i3','ref Missing','i1 . i2 . C']) {
    const ctx=bad==='i1 . i2 . C'?invalid:meta.context;
    const reason=await native(p,bad,ctx);
    console.log('Rejected',bad,reason);
    assert.ok(reason.length>10);
    await inspector.locator('textarea').first().fill(bad);
    await inspector.locator('textarea').nth(1).fill(JSON.stringify(ctx));
    await inspector.getByText('Generate preview',{exact:true}).click();
    const diagnostic=inspector.locator('li button,[role=status]').first();
    await diagnostic.waitFor();
    assert.ok((await diagnostic.innerText()).trim().length>10);
    console.log('Inspector rejected',bad,await diagnostic.innerText());
    assert.equal(p.context().pages().length,1);
    const unchanged=await capture(p);
    for(const key of ['nodes','edges','regions','lanes','activityBranches','notes']) assert.deepEqual(unchanged[key],original[key]);
    assert.deepEqual(unchanged.meta.source,original.meta.source);
    const expected=structuredClone(initialLibraries);
    Object.assign(expected.processWorkspace.draft,{source:bad,contextText:JSON.stringify(ctx)});
    assert.deepEqual(JSON.parse(await saveProject(p)).sharedLibraries,expected);
  }
  await inspector.locator('textarea').first().fill(draft.source);
  await inspector.locator('textarea').nth(1).fill(draft.contextText);
  await inspector.locator('summary').first().click();
  const rebuilt=await fresh(p);
  assert.deepEqual(rebuilt.activityBranches,before.activityBranches);
  assert.deepEqual(semantics(rebuilt),semantics(before));
  assert.deepEqual(rebuilt.nodes.map(n=>[n.id,n.usageId,n.interaction,n.pins]),
    before.nodes.map(n=>[n.id,n.usageId,n.interaction,n.pins]));
  assert.deepEqual(rebuilt.edges.map(e=>[e.id,e.from,e.to,e.sourcePin,e.targetPin]),
    before.edges.map(e=>[e.id,e.from,e.to,e.sourcePin,e.targetPin]));
  assert.equal(rebuilt.nodes.find(n=>n.id===node.id).label,'Pack amended order');
  assert.equal(rebuilt.edges.find(e=>e.id===edge.id).label,'[ready]');
  assert.equal(rebuilt.meta.source.processAlgebra,source);
  assert.deepEqual(rebuilt.meta.source.context,doc.meta.source.context);
  if(process.env.GHIP_CAPTURE_DIR) {
    fs.mkdirSync(process.env.GHIP_CAPTURE_DIR,{recursive:true});
    fs.writeFileSync(require('node:path').join(process.env.GHIP_CAPTURE_DIR,'branch-regeneration.json'),
      JSON.stringify({doc,edited,before,reopened,rebuilt},null,2));
  }
  assert.ok(!rebuilt.edges.some(e=>e.manual));
  assert.equal(rebuilt.meta.sourceStale,true);
  await action(p,'fit');
  const svg=await evidence(p,'guarded');
  assert.match(svg,/Pack amended order/);
  assert.match(svg,/ready/);
  assert.deepEqual(JSON.parse(await saveProject(p)).sharedLibraries,JSON.parse(saved).sharedLibraries);
  console.log('PASS branch edits, route, project, fresh and rejected inputs');
}
async function retargetAndRegenerate(p) {
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  const source=expressions[4];
  assert.equal(await native(p,source),'');
  const original=await capture(p);
  const id=token=>original.nodes.find(n=>n.interaction===token).id;
  const incoming=token=>original.edges.find(e=>e.to===id(token)).id;
  const selected=incoming('i2'), other=incoming('i1');
  // Compare by stable identity. The renderer may enumerate target paths in a different order.
  const ends=d=>d.edges.map(e=>[e.id,e.from,e.to,e.label]).sort((a,b)=>a[0].localeCompare(b[0]));
  const node=d=>d.nodes.find(n=>n.id===id('i2'));
  const point=await ad(p).locator('.node-hit[data-id="'+id('i2')+'"]').boundingBox();
  const x=point.x+point.width/2,y=point.y+point.height/2;
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x+24,y+32,{steps:8});
  await p.mouse.up();
  const moved=await capture(p);
  assert.notEqual(node(moved).y,node(original).y);
  assert.deepEqual(moved.activityBranches,original.activityBranches);
  assert.equal(moved.meta.sourceStale,original.meta.sourceStale);
  await reopen(p,await saveProject(p));
  assert.equal(node(await capture(p)).y,node(moved).y);
  const reset=await fresh(p);
  assert.deepEqual(reset.activityBranches,original.activityBranches);
  assert.notEqual(node(reset).y,node(moved).y);
  await ad(p).locator('.edge-hit[data-id="'+selected+'"]').click();
  await ad(p).locator('select[data-field=branchTarget]').selectOption(id('i1'));
  const edited=await capture(p);
  assert.equal(edited.edges.find(e=>e.id===selected).to,id('i1'));
  assert.equal(edited.edges.find(e=>e.id===other).to,id('i2'));
  assert.notDeepEqual(ends(edited),ends(original));
  await reopen(p,await saveProject(p));
  const reopened=await capture(p);
  assert.deepEqual(ends(reopened),ends(edited));
  for(const mode of ['smart','structured']){
    await ad(p).locator('#fresh-layout').selectOption(mode);
    const regenerated=await fresh(p);
    assert.deepEqual(regenerated.activityBranches,edited.activityBranches);
    assert.deepEqual(ends(regenerated),ends(edited));
    assert.deepEqual(regenerated.meta.source.context,original.meta.source.context);
    assert.equal(regenerated.meta.sourceStale,true);
    assert.match(await capture(p,'export-svg'),/Pack order/);
    console.log('PASS target',mode,JSON.stringify({from:ends(original),to:ends(regenerated),
      participants:regenerated.meta.source.context.participants,actions:regenerated.activityBranches.graph.nodes}));
  }
  // Independent negative control. An empty workspace cannot reuse the prior semantic graph.
  await clearDiagram(p);
  assert.equal(await native(p,source),'');
  assert.deepEqual(ends(await capture(p)),ends(original));
  console.log('PASS diagram position restored then discarded, stale PA negative control');
  // Change the source in the native PA dialog. Do not confuse this with reverse compilation.
  for (const pa of [expressions[3],source,expressions[3]]) {
    assert.equal(await native(p,pa),'');
    const authored=await capture(p);
    const count=pa===source?3:2;
    assert.equal(authored.nodes.filter(n=>n.interaction).length,count);
    await reopen(p,await saveProject(p));
    const reloaded=await capture(p);
    assert.equal(reloaded.meta.source.processAlgebra,pa);
    assert.deepEqual(ends(await fresh(p)),ends(authored));
    await clearDiagram(p);
    assert.equal(await native(p,reloaded.meta.source.processAlgebra,reloaded.meta.source.context),'');
    assert.deepEqual(ends(await capture(p)),ends(authored));
    console.log('PASS branch count from updated PA',count);
  }
  assert.equal(await native(p,'i1 . i2 . i3 . C'),'');
  const linear=await capture(p);
  const actionId=token=>linear.nodes.find(n=>n.interaction===token).id;
  const edge=linear.edges.find(e=>e.from===actionId('i1') && e.to===actionId('i2'));
  await clickVisibleEdge(p,edge.id);
  await ad(p).locator('select[data-field=to]').selectOption(actionId('i3'));
  const redirected=await capture(p);
  assert.equal(redirected.edges.find(e=>e.id===edge.id).to,actionId('i3'));
  await reopen(p,await saveProject(p));
  const current=await capture(p);
  assert.deepEqual(ends(current),ends(redirected));
  const rebuilt=await fresh(p);
  assert.deepEqual(ends(rebuilt),ends(redirected));
  assert.deepEqual(rebuilt.activitySemantic.document,redirected.activitySemantic.document);
  assert.equal(rebuilt.meta.sourceStale,true);
  console.log('PASS reconnect control flow',JSON.stringify(ends(rebuilt)));
}
async function advanced(p) {
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  assert.equal(await native(p,expressions[8]),'');
  const original=await capture(p);
  const first=original.edges.find(e=>e.kind==='interrupt');
  const region=original.regions.find(r=>r.id===first.interruptRegionId);
  const second=original.edges.find(e=>e.kind==='control' && region.members.includes(e.from) && !region.members.includes(e.to));
  const verifyExit=async (id,d)=>{
    assert.deepEqual(d.edges.map(e=>[e.id,e.from,e.to]),original.edges.map(e=>[e.id,e.from,e.to]));
    assert.deepEqual(d.edges.filter(e=>e.kind==='interrupt').map(e=>e.id),[id]);
    assert.equal(d.edges.find(e=>e.id===id).handler.triggerNodeId,first.from);
    const zigzags=await ad(p).locator('#canvas').evaluate((canvas,ids)=>ids.map(id=>{
      const count=selector=>canvas.querySelector(selector).getAttribute('d').split('L').length;
      return count('[data-layer=edges] [data-edge="'+id+'"]')-count('.edge-hit[data-id="'+id+'"]');
    }),[first.id,second.id]);
    assert.deepEqual(zigzags,id===first.id?[4,0]:[0,4]);
  };
  await verifyExit(first.id,original);
  await ad(p).locator('[data-handler-exit]').selectOption(second.id);
  await ad(p).locator('[data-cmd=apply-handlers]').click();
  await verifyExit(second.id,await capture(p));
  await action(p,'undo');
  await verifyExit(first.id,await capture(p));
  await action(p,'redo');
  await reopen(p,await saveProject(p));
  await verifyExit(second.id,await fresh(p));
  await action(p,'fit');
  assert.match(await evidence(p,'interrupt'),/data-kind="interrupt"/);
  console.log('PASS reassigned exit, bolt geometry, undo/redo, project and fresh');

  const inspector=p.locator('.process-inspector:has(#process-target-select)');
  const toggle=()=>inspector.locator('summary').first().click();
  await toggle();
  const save=async source=>{
    await inspector.locator('textarea').first().fill(source);
    await inspector.getByText('Save to Process Library',{exact:true}).click();
    await inspector.getByText('Saved Prepare to the Process Library.').waitFor();
  };
  await inspector.getByLabel('Process name',{exact:true}).fill('Prepare');
  await save('i1 . C');
  await toggle();
  assert.equal(await native(p,'ref Prepare >> ref Prepare',meta.context),'');
  const calls=(await capture(p)).nodes.filter(n=>n.ref);
  assert.equal(calls.length,2);
  assert.ok(calls[0].targetProcessId);
  await toggle();
  await save('i2 . C');
  await toggle();
  await reopen(p,await saveProject(p));
  const updated=await fresh(p);
  const ctx=updated.meta.source.context;
  assert.equal(ctx.definitions.Prepare.source,'i2 . C');
  assert.equal(ctx.library.processes.length,1);
  assert.deepEqual(updated.nodes.filter(n=>n.ref).map(n=>n.targetProcessId),calls.map(n=>n.targetProcessId));
  for (const call of calls) {
    await ad(p).locator('.node-hit[data-id="'+call.id+'"]').click();
    await ad(p).locator('[data-cmd=open-process]').click();
    const img=p.locator('dialog[open] img');
    await img.waitFor();
    assert.match(decodeURIComponent(await img.getAttribute('src')),/i2|Pack order/);
    await p.keyboard.press('Escape');
  }
  console.log('PASS shared definition change, two call sites and navigation');
}
async function nestedReferences(p) {
  p.setDefaultTimeout(8000);
  const workspace = ad(p);
  await p.getByRole('tab',{name:/^Activity Diagram/}).click();
  await workspace.locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  await clearDiagram(p);
  const inspector = p.locator('.process-inspector:has(#process-target-select)');
  const toggle = () => inspector.locator('summary').first().click();
  const list = inspector.locator('label').filter({hasText:/^Process Library/}).locator('select');
  async function save(id, name, expression) {
    await list.selectOption(id);
    await inspector.getByLabel('Process name', {exact:true}).fill(name);
    await inspector.getByLabel('Process expression').fill(expression);
    await inspector.getByText('Save to Process Library', {exact:true}).click();
    await inspector.getByText('Saved '+name+' to the Process Library.', {exact:true}).waitFor();
    return list.inputValue();
  }
  await toggle();
  const prepare = await save('', 'Prepare', 'i1 . C');
  await toggle();
  assert.equal(await native(p,'ref Prepare >> ref Prepare',meta.context),'');
  const calls = doc => doc.nodes.filter(n => n.ref);
  const original = calls(await capture(p));
  assert.ok(prepare);
  assert.deepEqual(original.map(n=>n.targetProcessId), [prepare,prepare]);
  const hit = id => '.node-hit[data-id="'+id+'"]';
  await workspace.locator(hit(original[0].id)).click();
  const label = workspace.locator('#props textarea[data-field=label]');
  await label.fill('Prepare express order');
  await label.press('Tab');
  const edited = await capture(p);
  assert.deepEqual(calls(edited).map(n=>n.label), ['Prepare express order','Prepare']);
  await toggle();
  const check = await save('', 'Check', 'i2 . C');
  assert.ok(check && check!==prepare);
  assert.equal(await save(prepare,'Prepare','ref Check'),prepare);
  await toggle();

  function verify(doc) {
    assert.deepEqual(doc.activityData.graph, edited.activityData.graph);
    assert.deepEqual(calls(doc).map(n=>[n.id,n.targetProcessId,n.label]),
      calls(edited).map(n=>[n.id,prepare,n.label]));
    const {definitions,library} = doc.meta.source.context;
    assert.deepEqual(definitions, {
      Prepare:{kind:'AD', origin:prepare, source:'ref Check'},
      Check:{kind:'AD', origin:check, source:'i2 . C'},
    });
    assert.equal(library.processes.length,2);
    const bindings = library.processes.find(row=>row.id===prepare).references;
    assert.deepEqual(bindings.map(b=>[b.token,b.targetProcessId]),[['Check',check]]);
  }
  verify(await fresh(p));
  const project = await saveProject(p);
  console.log('PASS refreshed two calls with a new nested dependency and a local edit');
  const browser = p.context().browser();
  await p.close();
  const page = await browser.newPage({viewport:{width:1580,height:1050}});
  const errors = [];
  page.context().on('weberror',e=>errors.push(e.error().message));
  page.on('dialog',d=>d.accept());
  try {
    await page.goto(url);
    await upload(page,projectFile(project));
    await page.getByText(/Opened project "phase6.project.json"/).waitFor();
    verify(await capture(page));
    const reopened = await fresh(page);
    verify(reopened);
    if (process.env.GHIP_CAPTURE) {
      const out = process.env.GHIP_CAPTURE_DIR || require('node:os').tmpdir();
      fs.writeFileSync(require('node:path').join(out,'nested-calls.json'),JSON.stringify(reopened,null,2)+'\n');
    }
    await action(page,'fit');
    const svg = await evidence(page,'nested-calls');
    assert.match(svg,/Prepare express order/);
    for (const call of original) {
      await ad(page).locator(hit(call.id)).click();
      await ad(page).locator('[data-cmd=open-process]').click();
      const dialog = page.locator('dialog[open]:has(img)');
      await dialog.locator('img[alt=Prepare]').waitFor();
      assert.ok((await dialog.innerText()).includes(prepare));
      const nested = dialog.getByRole('button',{name:'Check ('+check+')',exact:true});
      assert.equal(await nested.count(),1);
      await nested.click();
      const child = dialog.locator('img[alt=Check]');
      await child.waitFor();
      assert.match(decodeURIComponent(await child.getAttribute('src')), /i2|Pack order/);
      if (process.env.GHIP_CAPTURE && call===original[0]) {
        await dialog.screenshot({path:require('node:path').join(process.env.GHIP_CAPTURE_DIR || require('node:os').tmpdir(),'nested-check.png')});
      }
      await dialog.getByRole('button',{name:'返回'}).click();
      await dialog.locator('img[alt=Prepare]').waitFor();
      await page.keyboard.press('Escape');
    }
    verify(await capture(page));
    console.log('PASS new browser context, Smart Open, Fresh, both Prepare -> Check navigations, JSON and SVG');

    // Simulate a project from an external producer. Only the shared record is
    // invalid. The saved AD and its last validated snapshot are untouched.
    for (const [expression, expected] of [['ref Missing',/Missing/], ['ref Check',/Recursive reference/]]) {
      const broken = JSON.parse(project);
      const row = broken.sharedLibraries.exchange.processes.find(r=>r.id===check);
      row.expression = expression;
      row.references = expression==='ref Check'
        ? [{id:'self-site',token:'Check',start:4,end:9,targetProcessId:check}] : [];
      await reopen(page,Buffer.from(JSON.stringify(broken)));
      const before = await capture(page);
      await action(page,'fresh-projection');
      const toast = ad(page).locator('#toast').filter({hasText:expected});
      await toast.waitFor();
      console.log('Rejected',expression,await toast.textContent());
      const after = await capture(page);
      for (const key of ['nodes','edges','regions','notes','lanes','activityData']) assert.deepEqual(after[key],before[key]);
      assert.deepEqual(after.meta.source,before.meta.source);
      verify(after);
    }
    await reopen(page,project);
    verify(await fresh(page));
    assert.deepEqual(errors,[]);
    console.log('PASS invalid dependencies preserved diagram and valid recovery');

    // A local wrapper has no library id, but its child still has a formal target.
    const local = { ...meta.context, definitions: { Wrapper: { kind:'AD', source:'ref Prepare' } } };
    assert.equal(await native(page, 'ref Wrapper >> ref Prepare', local), '');
    const [wrapper, direct] = calls(await capture(page));
    assert.equal(wrapper.targetProcessId, undefined);
    assert.equal(direct.targetProcessId, prepare);
    await ad(page).locator(hit(direct.id)).click();
    await ad(page).locator('[data-field=processRef]').selectOption('Wrapper');
    const rebound = calls(await capture(page));
    await ad(page).locator(hit(wrapper.id)).click();
    await ad(page).locator('[data-cmd=open-process]').click();
    const nestedDialog = page.locator('dialog[open]:has(img)');
    await nestedDialog.locator('img[alt=Wrapper]').waitFor();
    const prepareButton = nestedDialog.getByRole('button',{name:'Prepare ('+prepare+')',exact:true});
    assert.deepEqual(rebound.map(n=>[n.ref,n.targetProcessId]), [['Wrapper',undefined],['Wrapper',undefined]]);
    assert.equal(await prepareButton.count(),1);
    await prepareButton.click();
    await nestedDialog.getByRole('button',{name:'Check ('+check+')',exact:true}).click();
    await nestedDialog.locator('img[alt=Check]').waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(calls(await fresh(page)).map(n=>n.ref),['Wrapper','Wrapper']);
    assert.deepEqual(errors,[]);
    console.log('PASS local rebinding and Wrapper -> Prepare -> Check navigation');
  } finally {
    await page.context().close();
  }
}

async function special(p) {
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  const context=structuredClone(meta.context);
  context.interactions.i1.outputs=['order : Order','other : Order'];
  context.interactions.i2.inputs=['item : Order'];
  context.objectFlows=[{from:'i1',fromPin:'order',to:'i2',toPin:'item',name:'delivery'}];
  assert.equal(await native(p,'i1 . i2 . C',context),'');
  const doc=await capture(p);
  const node=doc.nodes.find(n=>n.interaction==='i1');
  const flow=doc.edges.find(e=>e.kind==='object');
  const select=()=>ad(p).locator('.node-hit[data-id="'+node.id+'"]').click();
  await select();
  const panel=ad(p).locator('details[data-special]');
  assert.equal(await panel.count(),1);
  const bind=async (kind,pin)=>{
    if(!await panel.evaluate(d=>d.open)) await panel.locator('summary').click();
    await panel.locator('[data-special-kind]').selectOption(kind);
    await panel.locator('[data-special-target]').fill('Order');
    await panel.locator('[data-special-pin]').selectOption(pin);
    await panel.locator('button').click();
  };
  const read=d=>d.nodes.find(n=>n.id===node.id)?.specialAction;
  await bind('destroyObject',node.pins[0].id);
  assert.equal(read(await capture(p)),undefined);
  await bind('createObject',node.pins[0].id);
  const initial=read(await capture(p));
  assert.equal(initial.pinId,flow.sourcePin);
  await bind('readVariable',node.pins[1].id);
  const modified=read(await capture(p));
  assert.equal(modified.kind,'readVariable');
  assert.equal(modified.pinId,node.pins[1].id);
  await action(p,'undo');
  assert.deepEqual(read(await capture(p)),initial);
  await action(p,'redo');
  await reopen(p,await saveProject(p));
  const rebuilt=await fresh(p);
  assert.deepEqual(read(rebuilt),modified);
  assert.equal(rebuilt.edges.find(e=>e.id===flow.id).sourcePin,flow.sourcePin);
  assert.match(await capture(p,'export-svg'),/readVariable/);
  await select();
  await p.keyboard.press('Delete');
  assert.ok(!(await capture(p)).nodes.some(n=>n.id===node.id));
  await action(p,'undo');
  assert.deepEqual(read(await capture(p)),modified);
  console.log('PASS specialized action creation, invalid direction, rebind, delete, history and Fresh');
}
async function expansion(p) {
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  assert.equal(await native(p,expressions[7]),'');
  const doc=await capture(p);
  const region=doc.regions.find(r=>r.kind==='expansion');
  assert.equal(region.mode,'parallel');
  assert.deepEqual(region.members,[doc.nodes.find(n=>n.interaction==='i1').id]);
  const selectRegion=async ()=>{
    const point=await ad(p).locator('.region-hit[data-id="'+region.id+'"]').evaluate(el=>{
      const b=el.getBoundingClientRect();
      return [b.left,b.top+b.height/2];
    });
    await p.mouse.click(...point);
  };
  for (const mode of ['iterative','stream','parallel']) {
    await selectRegion();
    await ad(p).locator('select[data-field=mode]').selectOption(mode);
    const verify=d=>{
      const r=d.regions.find(r=>r.id===region.id);
      assert.equal(r.mode,mode);
      assert.deepEqual(r.members,region.members);
    };
    verify(await capture(p));
    await reopen(p,await saveProject(p));
    verify(await fresh(p));
    assert.ok((await capture(p,'export-svg')).includes(mode));
  }
  await selectRegion();
  await ad(p).locator('[data-cmd=add-expansion-pair]').click();
  const ports=d=>d.nodes.filter(n=>n.boundary?.regionId===region.id).map(n=>n.boundary.dir).sort();
  assert.deepEqual(ports(await capture(p)),['in','out']);
  await action(p,'undo');
  assert.deepEqual(ports(await capture(p)),[]);
  await action(p,'redo');
  await reopen(p,await saveProject(p));
  assert.deepEqual(ports(await fresh(p)),['in','out']);
  console.log('PASS unbound expansion mode editing, project, members, Fresh and SVG');
}
async function clickVisibleEdge(p,id) {
  const pt=await ad(p).locator('.edge-hit[data-id="'+id+'"]').evaluate(path=>{
    for(let i=1;i<99;i++) {
      const {x,y}=path.getPointAtLength(path.getTotalLength()*i/100).matrixTransform(path.getScreenCTM());
      if(document.elementFromPoint(x,y)===path) return [x,y];
    }
  });
  assert.ok(pt,'visible edge '+id);
  await p.mouse.click(...pt);
}

async function decisionFlow(p) {
  p.setDefaultTimeout(5000);
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  const source='((i1 . C) alt [yes,else] (i2 . C)) >> ((i3 . C) alt [ok,else] (i4 . C))';
  assert.equal(await native(p,source,{}),'');
  const [first,second]=(await capture(p)).nodes.filter(n=>n.type==='decision').map(n=>n.id);
  const dataBindings={
    nodes:['left','right','supply'].map(id=>({id,type:'object',label:id})),
    edges:[{id:'extra',from:'left',to:first,decisionInput:true},{id:'ordinary',from:'supply',to:first}],
  };
  assert.equal(await native(p,source,{interactions:{
    i1:{label:'Check order',outputs:['first : Order','second : Order']},
    i2:{label:'Check stock',outputs:['stock : Order']},
  },options:{dataBindings}}),'');
  const initial=await capture(p);
  const owner=initial.nodes.find(n=>n.interaction==='i1'), other=initial.nodes.find(n=>n.interaction==='i2');
  const [one,two]=owner.pins.map(pin=>pin.id);
  const field=name=>ad(p).locator('[data-field="'+name+'"]');
  const select=async id=>{
    await clickVisibleEdge(p,id);
    await field('decisionInput').waitFor();
  };
  await ad(p).locator('.node-hit[data-id="'+second+'"]').click();
  await field('decisionInputBehavior').fill('classify(order)');
  await field('decisionInputBehavior').press('Tab');
  const base=await capture(p);
  const edge=(d,id='extra')=>d.edges.find(e=>e.id===id);
  const graph=d=>d.activityData.graph;
  function verify(d,from,to,sourcePin,role=true) {
    const e=edge(d);
    assert.deepEqual([e.id,e.from,e.to,e.sourcePin,e.kind,!!e.decisionInput],['extra',from,to,sourcePin,'object',role]);
    assert.equal(d.nodes.find(n=>n.id===second).decisionInputBehavior,'classify(order)');
    assert.deepEqual(graph(d).nodes,graph(base).nodes);
    assert.deepEqual(graph(d).edges.filter(e=>e.id!=='extra'),graph(base).edges.filter(e=>e.id!=='extra'));
    assert.equal(d.edges.length,initial.edges.length);
    assert.deepEqual(d.edges.filter(e=>e.kind==='control').map(e=>[e.id,e.from,e.to,e.label]),
      initial.edges.filter(e=>e.kind==='control').map(e=>[e.id,e.from,e.to,e.label]));
    assert.deepEqual(d.edges.filter(e=>e.label).map(e=>e.label).sort(),['[else]','[else]','[ok]','[yes]']);
  }
  async function change(name,value,...expected) {
    await field(name).selectOption(value);
    const doc=await capture(p);
    verify(doc,...expected);
    return doc;
  }
  async function history(a,b) {
    for(let i=0;i<2;i++) for(const [cmd,expected] of [['undo',a],['redo',b]]) {
      await action(p,cmd);
      assert.deepEqual(graph(await capture(p)),graph(expected));
    }
    if(!await field('decisionInput').count()) await select('extra');
  }
  async function reject(name,value,reason) {
    const prev=await capture(p);
    const paths=()=>ad(p).locator('.edge-hit').evaluateAll(all=>all.map(e=>[e.dataset.id,e.getAttribute('d')]));
    const before=await paths();
    await field(name).selectOption(value);
    assert.match(await ad(p).locator('#toast').textContent(),reason);
    const next=await capture(p);
    for(const key of ['nodes','edges','activityData']) assert.deepEqual(next[key],prev[key]);
    assert.deepEqual(await paths(),before);
    assert.equal(await field(name).inputValue(),String(edge(prev,name==='decisionInput'?'ordinary':'extra')[name]??false));
  }
  verify(base,'left',first);
  await select('ordinary');
  await reject('decisionInput','true',/unique additional/);
  await select('extra');
  await reject('to','right',/unique additional/);
  const moved=await change('from','right','right',first);
  await history(base,moved);
  await change('to',second,'right',second);
  console.log('PASS duplicate/invalid rollback, source and destination, undo/redo');
  const pinned=await change('from',owner.id,owner.id,second,one);
  const switched=await change('sourcePin',two,owner.id,second,two);
  await history(pinned,switched);
  await reject('sourcePin','',/pin/i);
  await change('from',other.id,other.id,second,other.pins[0].id);
  await change('decisionInput','false',other.id,second,other.pins[0].id,false);
  await change('from','left','left',second,undefined,false);
  await change('decisionInput','true','left',second);
  await change('from',owner.id,owner.id,second,one);
  const saved=await change('sourcePin',two,owner.id,second,two);
  console.log('PASS action and pin switches, clear, reconnect, reassign and history');
  const handle=ad(p).locator('.seg-handle[data-id="extra"]').first();
  const box=await handle.boundingBox();
  const horizontal=await handle.evaluate(el=>el.classList.contains('h'));
  const x=box.x+box.width/2, y=box.y+box.height/2;
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x+(horizontal?0:24),y+(horizontal?24:0),{steps:6});
  await p.mouse.up();
  const routed=await capture(p);
  assert.ok(edge(routed).manual);
  assert.deepEqual(graph(routed),graph(saved));
  const project=await saveProject(p);
  const browser=p.context().browser();
  await p.close();
  const page=await browser.newPage({viewport:{width:1580,height:1050}});
  const errors=[];
  page.context().on('weberror',e=>errors.push(e.error().message));
  page.on('dialog',d=>d.accept());
  await page.goto(url);
  await upload(page,projectFile(project));
  await page.getByText(/Opened project "phase6.project.json"/).waitFor();
  verify(await capture(page),owner.id,second,two);
  assert.ok(edge(await capture(page)).manual);
  for(const layout of ['smart','structured']) {
    await ad(page).locator('#fresh-layout').selectOption(layout);
    const d=await fresh(page);
    verify(d,owner.id,second,two);
    assert.ok(!edge(d).manual);
    assert.deepEqual(graph(d),graph(saved));
    assert.equal(d.meta.layoutState,layout==='smart'?'auto':layout);
    const boxes=await ad(page).locator('.drawing text').evaluateAll(labels=>labels
      .filter(n=>['[yes]','[else]','[ok]','classify(order)'].includes(n.textContent))
      .map(n=>n.getBoundingClientRect().toJSON()));
    assert.equal(boxes.length,5);
    for(const [i,a] of boxes.entries()) for(const b of boxes.slice(i+1))
      assert.ok(a.right<=b.left || a.left>=b.right || a.bottom<=b.top || a.top>=b.bottom,
        'guards and decision computation must be independently readable in '+layout);
    const svg=await evidence(page,'decision-'+layout);
    assert.match(svg,/decisionInputFlow/);
    assert.ok(svg.includes('classify(order)'));
    if(process.env.GHIP_CAPTURE && layout==='structured')
      fs.writeFileSync(require('node:path').join(process.env.GHIP_CAPTURE_DIR || require('node:os').tmpdir(),'decision-flow.json'),JSON.stringify(d,null,2)+'\n');
    console.log('PASS reopen, Fresh, pin, guards, computation, additional flow and SVG',layout);
  }
  assert.deepEqual(errors,[]);
}

async function upgradedSamples(p) {
  const browser=p.context().browser();
  const errors=[];
  for (const [name,record] of [
    ['T11 Process reference','activityData'],
    ['Accept, send, call, time event','activityData'],
    ['Exception handlers (two exceptions)','activityHandlers'],
    ['Interrupt around a loop','activityHandlers'],
    ['Notes attached to actions','activityData'],
  ]) {
    await p.getByText('Activity Diagram',{exact:true}).first().click();
    await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
    await ad(p).locator('#sample-select').selectOption({label:name});
    const original=await capture(p);
    assert.ok(original[record],name);
    const loop=original.edges.find(e=>e.loopBounds);
    const edge=loop || original.edges.find(e=>e.kind==='control');
    await clickVisibleEdge(p,edge.id);
    if(loop) {
      await ad(p).locator('[data-bound=min]').fill('2');
      await ad(p).locator('[data-bound=max]').fill('4');
      await ad(p).locator('[data-cmd=apply-bounds]').click();
    }
    const weight=ad(p).locator('input[data-field=weight]');
    await weight.fill('3');
    await weight.press('Tab');
    const edited=await capture(p);
    assert.equal(edited.edges.find(e=>e.id===edge.id).weight,'3');
    if(loop) assert.deepEqual(edited.edges.find(e=>e.id===edge.id).loopBounds,{min:2,max:4});
    const saved=await saveProject(p);
    await p.close();
    p=await browser.newPage({viewport:{width:1580,height:1050}});
    p.setDefaultTimeout(8000);
    p.context().on('weberror',e=>errors.push(e.error().message));
    p.on('dialog',d=>d.accept());
    await p.goto(url);
    await upload(p,projectFile(saved));
    await p.getByText(/Opened project "phase6.project.json"/).waitFor();
    assert.deepEqual((await capture(p))[record],edited[record]);
    for(const layout of ['smart','structured']) {
      await ad(p).locator('#fresh-layout').selectOption(layout);
      const result=await fresh(p);
      assert.deepEqual(result[record],edited[record]);
      assert.equal(result.meta.layoutState,layout==='smart'?'auto':layout);
      assert.equal(result.edges.find(e=>e.id===edge.id).weight,'3');
      if(loop) assert.deepEqual(result.edges.find(e=>e.id===edge.id).loopBounds,{min:2,max:4});
      const svg=await capture(p,'export-svg');
      assert.match(svg,/weight = 3/);
      assert.doesNotMatch(svg,/NaN|Infinity/);
      if(loop) assert.match(svg,/max = 4/);
    }
    console.log('PASS',name,record,'edit, isolated reopen, Smart + Structured Fresh, SVG');
    assert.deepEqual(errors,[]);
    await p.goto(url);
  }
  assert.deepEqual(errors,[]);
}

async function startup(p) {
  let release;
  const hold=new Promise(resolve=>release=resolve);
  await p.route('**/activity-lib/editor.js',async route=>{await hold; await route.continue();});
  await p.goto(url,{waitUntil:'domcontentloaded'});
  await upload(p,'examples/named-views/Presentation.project.json');
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await upload(p,'examples/named-views/Orders.project.json');
  const notice=p.getByText(/still loading|Waiting for Activity/).first();
  await notice.waitFor({timeout:5000});
  console.log('startup',await notice.textContent());
  release();
  await p.getByText(/Opened project "Orders.project.json"/).waitFor({timeout:12000});
  await p.unroute('**/activity-lib/editor.js');
  await p.route('**/activity-lib/editor.js',route=>route.abort(),{times:1});
  await p.reload({waitUntil:'domcontentloaded'});
  await upload(p,'examples/named-views/Presentation.project.json');
  await p.getByText(/Failed to load Activity script/).filter({visible:true}).first().waitFor();
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await p.getByRole('button',{name:'Retry Activity'}).click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  await upload(p,'examples/named-views/Presentation.project.json');
  await p.getByText(/Opened project "Presentation.project.json"/).waitFor();
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  try {
    const p=await browser.newPage({viewport:{width:1580,height:1050}});
    p.context().on('dialog',d=>d.accept(process.argv.includes('--decision') && d.type()==='prompt'?'1':undefined));
    const errors=[];
    p.context().on('weberror',e=>errors.push(e.error().message));
    if(process.argv.includes('--startup')) await startup(p);
    else {
      await p.goto(url);
      if(process.argv.includes('--phase72')){
        const suite=require('./activity-phase72.cjs');
        await suite[process.argv[process.argv.indexOf('--phase72')+1]](p,{
          ad,action,capture,native,clearDiagram,semantics,saveProject,reopen,fresh,evidence,clickVisibleEdge
        });
      } else if(process.argv.includes('--phase71')){
        const test=process.argv[process.argv.indexOf('--phase71')+1];
        await require('./activity-phase71.cjs')[test](p,{
          ad,action,capture,native,clearDiagram,semantics,saveProject,reopen,fresh,evidence,clickVisibleEdge
        });
      } else if(process.argv.includes('--compare7') || process.argv.includes('--phase7')) {
        const suite=require('./activity-phase7.cjs');
        await (process.argv.includes('--compare7')?suite.compare7:suite.phase7)(p,{
          ad,action,capture,native,clearDiagram,semantics,saveProject,reopen,fresh,evidence,clickVisibleEdge
        });
      }
      else if(process.argv.includes('--mixed')) await require('./activity-mixed.cjs')(p,{ad,action,capture,saveProject,reopen,fresh,clickVisibleEdge});
      else if(process.argv.includes('--guards')) await require('./activity-guards.cjs')(p,{ad,action,capture,saveProject,reopen,fresh,clickVisibleEdge});
      else if(process.argv.includes('--upgraded')) await upgradedSamples(p);
      else if(process.argv.includes('--decision')) await decisionFlow(p);
      else if(process.argv.includes('--references')) await nestedReferences(p);
      else if(process.argv.includes('--regeneration')) await retargetAndRegenerate(p);
      else if(process.argv.includes('--edit')) await editAndReject(p);
      else if(process.argv.includes('--advanced')) await advanced(p);
      else if(process.argv.includes('--special')) await special(p);
      else if(process.argv.includes('--expansion')) await expansion(p);
      else await matrix(p);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',browser.version());
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
