const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { counts, guards, expression } = require('../activity/guardCases.cjs');

// Both the interactive viewport and the independent SVG page use CSS pixels.
// Transform all four corners, including the 2-unit white text halo on each side.
function measure(root, { edges, before }) {
  const svg = root.ownerSVGElement || root;
  const viewport = svg.getBoundingClientRect();
  function box(el, pad=0) {
    const {x,y,width,height}=el.getBBox();
    const m=el.getScreenCTM();
    const corners=[x-pad,x+width+pad].flatMap(a=>[y-pad,y+height+pad].map(b=>new DOMPoint(a,b).matrixTransform(m)));
    const xs=corners.map(p=>p.x), ys=corners.map(p=>p.y);
    return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  }
  const overlaps=(a,b)=>a[0]<b[2] && b[0]<a[2] && a[1]<b[3] && b[1]<a[3];
  const all=s=>[...root.querySelectorAll(s)];
  const nodes=all('[data-layer="nodes"] > g, [data-pin], [data-layer="notes"] text, [data-layer="regions"] text, [data-layer="partitions"] text').map(n=>box(n,1));
  const paths=all('path[data-edge]').filter(el=>edges.some(e=>e.id===el.dataset.edge));
  const labels=before ? all('[data-layer="labels"] text').filter(t=>t.textContent.startsWith('['))
    : all('[data-guard-edge]');
  const guards=labels.map((el,i)=>{
    // Baseline SVG did not tag labels. Its renderer emits them in edge path order.
    const id=before ? paths[i].dataset.edge : el.dataset.guardEdge;
    const route=paths.find(p=>p.dataset.edge===id);
    return {id,from:route.dataset.source,to:route.dataset.target,label:el.textContent,rect:box(el,2)};
  });
  const other=all('[data-layer="labels"] text').filter(t=>!labels.some(el=>el.contains(t))).map(t=>box(t,2));
  let pairs=0, clipped=0, hits=0, annotations=0;
  for(const [i,g] of guards.entries()) {
    const a=g.rect;
    if(a[0]<viewport.left || a[1]<viewport.top || a[2]>viewport.right || a[3]>viewport.bottom) clipped++;
    pairs+=guards.slice(i+1).filter(o=>overlaps(a,o.rect)).length;
    if(nodes.some(b=>overlaps(a,b))) hits++;
    if(other.some(b=>overlaps(a,b))) annotations++;
  }
  return {guards,pairs,clipped,hits,annotations};
}

module.exports = async function acceptance(p,{ad,action,capture,saveProject,reopen,fresh,clickVisibleEdge}) {
  const before=process.argv.includes('--baseline');
  const stage=before?'before':'after';
  const out=process.env.GHIP_CAPTURE_DIR;
  if(out) fs.mkdirSync(out,{recursive:true});
  const csv=['stage,layout,branches,case,surface,guards,overlapping_pairs,clipped,node_hits,annotation_hits,result'];
  const published=await p.context().browser().newPage();
  await p.getByText('Activity Diagram',{exact:true}).first().click();
  await ad(p).locator('#doc-status[data-projection-path]').waitFor({state:'attached'});
  async function generate(source,mode,context={}) {
    await action(p,'process-algebra');
    await ad(p).locator('#pa-source').fill(source);
    await ad(p).locator('#pa-context').fill(JSON.stringify(context));
    await ad(p).locator('input[name=pa-layout][value="'+mode+'"]').check();
    await ad(p).locator('#pa-load').click();
    assert.equal(await ad(p).locator('#pa-error').textContent(),'',source);
    return capture(p);
  }
  async function inspect(doc,layout,name,shot=false) {
    const edges=doc.edges.filter(e=>e.label?.startsWith('[')).map(({id,from,to,label})=>({id,from,to,label}));
    assert.ok(edges.length);
    const svg=await capture(p,'export-svg');
    assert.doesNotMatch(svg,/NaN|Infinity/);
    await published.setContent('<!doctype html><style>body{margin:0}</style>'+svg);
    await published.evaluate(()=>document.fonts.ready);
    const drawing=ad(p).locator('#canvas .drawing');
    const tag=layout+'-'+edges.length+'-'+name;
    for(const [surface,root] of [['editor',drawing],['svg',published.locator('svg')]]) {
      const {guards:items,pairs,clipped,hits,annotations}=await root.evaluate(measure,{edges,before});
      const sort=(a,b)=>a.id.localeCompare(b.id);
      assert.deepEqual(items.map(({rect,...e})=>e).sort(sort),edges.sort(sort),tag);
      const result=pairs+clipped+hits+annotations?'FAIL':'PASS';
      csv.push([stage,layout,edges.length,name,surface,items.length,pairs,clipped,hits,annotations,result].join(','));
      if(out) fs.writeFileSync(path.join(out,stage+'.csv'),csv.join('\n')+'\n');
      if(name==='short' && edges.length===5) console.log(tag,surface,JSON.stringify(items.map(g=>[g.id,g.rect.map(Math.round)])));
      if(result==='FAIL' && !before) console.log('collision',csv.at(-1),JSON.stringify(items));
    }
    if(out && shot) {
      const file=path.join(out,stage+'-'+tag);
      await drawing.screenshot({path:file+'.png',style:'#toast,.global-banner {visibility:hidden !important}'});
      if(layout==='structured' && (edges.length===5 || name==='long')) fs.writeFileSync(file+'.svg',svg);
    }
  }
  if(!process.argv.includes('--interact')) {
    for(const kind of Object.keys(guards)) for(const layout of ['smart','structured']) {
      for(const n of counts) {
        const doc=await generate(expression(n,kind),layout);
        assert.equal(doc.edges.filter(e=>e.label).length,n);
        const shot=kind==='short' && [4,5,6,8].includes(n) || n===6 && ['long','mixed'].includes(kind);
        await inspect(doc,layout,kind,shot);
      }
      console.log('Measured',kind,layout);
    }
  }
  if (!before) {
    const drag=async (locator,dx,dy)=>{
      const b=await locator.boundingBox();
      const x=b.x+b.width/2, y=b.y+b.height/2;
      await p.mouse.move(x,y);
      await p.mouse.down();
      await p.mouse.move(x+dx,y+dy,{steps:10});
      await p.mouse.up();
    };
    const first=await generate(expression(5),'structured');
    const transform=()=>ad(p).locator('#vp').getAttribute('transform');
    const originalView=await transform();
    await action(p,'zoom-out');
    const zoomedView=await transform();
    assert.notEqual(zoomedView,originalView);
    const canvas=await ad(p).locator('#canvas').boundingBox();
    await p.mouse.move(canvas.x+50,canvas.y+60);
    await p.mouse.down({button:'middle'});
    await p.mouse.move(canvas.x+74,canvas.y+80,{steps:5});
    await p.mouse.up({button:'middle'});
    assert.notEqual(await transform(),zoomedView);
    const panned=await capture(p);
    assert.deepEqual(panned.activityBranches,first.activityBranches);
    await inspect(panned,'structured','pan-zoom');
    await action(p,'fit');
    const branch=first.edges.find(e=>e.label==='[yes]');
    const other=first.edges.find(e=>e.label==='[fifth]');
    const node=d=>d.nodes.find(n=>n.id===branch.to);
    const edge=d=>d.edges.find(e=>e.id===branch.id);
    await drag(ad(p).locator('.node-hit[data-id="'+branch.to+'"]'),20,32);
    const moved=await capture(p);
    assert.notEqual(node(moved).y,node(first).y);
    assert.deepEqual(moved.activityBranches,first.activityBranches);
    assert.equal(moved.meta.sourceStale,first.meta.sourceStale);
    await inspect(moved,'structured','drag');
    await clickVisibleEdge(p,branch.id);
    const h=ad(p).locator('.seg-handle[data-id="'+branch.id+'"]').first();
    const horizontal=await h.evaluate(el=>el.classList.contains('h'));
    await drag(h,horizontal?0:30,horizontal?30:0);
    const routed=await capture(p);
    assert.ok(edge(routed).manual);
    assert.deepEqual(routed.activityBranches,first.activityBranches);
    await inspect(routed,'structured','manual');
    const field=ad(p).locator('input[data-field=label]');
    const longGuard='[customerAccountRequiresVerification]';
    await field.fill(longGuard);
    await field.press('Tab');
    const changed=await capture(p);
    assert.equal(edge(changed).label,longGuard);
    await action(p,'undo');
    assert.deepEqual((await capture(p)).activityBranches,routed.activityBranches);
    await action(p,'redo');
    assert.deepEqual((await capture(p)).activityBranches,changed.activityBranches);
    await clickVisibleEdge(p,branch.id);
    await ad(p).locator('[data-field=branchTarget]').selectOption(other.to);
    const swapped=await capture(p);
    assert.equal(edge(swapped).to,other.to);
    assert.equal(edge(swapped).label,longGuard);
    assert.equal(swapped.edges.find(e=>e.id===other.id).to,branch.to);
    await inspect(swapped,'structured','reconnect');
    await reopen(p,await saveProject(p));
    const opened=await capture(p);
    assert.deepEqual(opened.activityBranches,swapped.activityBranches);
    assert.deepEqual(opened.edges,swapped.edges);
    for (const [round,layout] of ['smart','structured','smart'].entries()) {
      await ad(p).locator('#fresh-layout').selectOption(layout);
      const rebuilt=await fresh(p);
      assert.deepEqual(rebuilt.activityBranches,swapped.activityBranches);
      assert.equal(edge(rebuilt).to,other.to);
      assert.equal(edge(rebuilt).label,longGuard);
      assert.equal(rebuilt.meta.sourceStale,swapped.meta.sourceStale);
      await inspect(rebuilt,layout,'fresh-'+(round+1));
    }
    console.log('PASS drag, manual route, edit, undo, redo, reconnect, save, open and switch');
    const multi='('+expression(5)+')';
    for (const mode of ['smart','structured']) {
      for(const [name,source,context] of [
        ['nested',multi+' alt [outer,skip] (i6 . C)'],
        ['adjacent',multi+' >> '+multi],
        ['loop','(loop(2,4)[again]: '+multi+')'],
        ['interrupt','([interrupt[i8: i9 . C]]: ((i1 . C) alt [yes,else] (i2 . C)))'],
        ['actions',multi,{interactions:{i2:'Inspect and approve the complete customer order before dispatch'}}],
        ['large',Array(5).fill(multi).join(' >> ')],
      ]) {
        console.log(mode,name);
        await inspect(await generate(source,mode,context),mode,name);
      }
      const control = await generate(expression(5),mode);
      const decision = control.nodes.find(n=>n.type==='decision');
      const data = await generate(expression(5),mode,{
        interactions:{i1:{outputs:['order : Order']},i2:{inputs:['order : Order']}},
        options:{dataBindings:{nodes:[{id:'choice',type:'object',label:'Order'}],edges:[
          {id:'supply',from:'choice',to:decision.id,decisionInput:true},
          {id:'delivery',from:'i1',to:'i2',name:'delivery'},
        ]}},
      });
      assert.ok(data.edges.find(e=>e.id==='delivery').sourcePin);
      await ad(p).locator('.node-hit[data-id="'+decision.id+'"]').click();
      const behavior=ad(p).locator('#decision-input-behavior');
      await behavior.fill('classify(order)');
      await behavior.press('Tab');
      const edited=await capture(p);
      assert.ok(edited.edges.find(e=>e.id==='supply').decisionInput);
      assert.equal(edited.nodes.find(n=>n.id===decision.id).decisionInputBehavior,'classify(order)');
      await action(p,'fit');
      await inspect(edited,mode,'decision-input-pins');
    }
    const stats=await p.evaluate(source=>{
      const uml=window.ActivityUML, model=window.ActivityModel;
      const drawing=model.toDrawing(model.prepare(uml.fromProcessAlgebra(source,{},'structured')).doc);
      const times=[], positions=new Set();
      for(let i=0;i<32;i++) {
        const start=performance.now();
        const completed=uml.PrettyAD.renderer.complete(drawing);
        if(i>=2) times.push(performance.now()-start);
        positions.add(JSON.stringify(completed.edges.filter(e=>e.guard).map(e=>e.guardPlacement)));
      }
      times.sort((a,b)=>a-b);
      return {nodes:drawing.nodes.length,edges:drawing.edges.length,distinct:positions.size,
        medianMs:times[15],p95Ms:times[28]};
    },Array(10).fill('('+expression(8)+')').join(' >> '));
    assert.equal(stats.distinct,1);
    console.log('Large graph',JSON.stringify(stats));
    const lane=await ad(p).locator('#sample-select');
    await lane.selectOption({label:'Lanes with decision and parallel work'});
    const lanes=await capture(p);
    const handle=ad(p).locator('.lane-resize').first();
    await drag(handle,38,0);
    await action(p,'fit');
    const resized=await capture(p);
    assert.notDeepEqual(lanes.lanes.map(l=>l.width),resized.lanes.map(l=>l.width));
    assert.deepEqual(lanes.activityPartitions,resized.activityPartitions);
    await inspect(resized,'structured','swimlane-resize');
    console.log('PASS swimlane resize');
  }
  const failures=csv.filter(row=>row.endsWith('FAIL'));
  console.log(stage,csv.length-1,'measured,',failures.length,'with collisions');
  if(!before) assert.deepEqual(failures,[]);
  await published.close();
};
