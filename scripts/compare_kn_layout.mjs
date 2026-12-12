// Run with the original fb863a23 checkout/ZIP directory as the only argument.
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, mkdtempSync, mkdirSync, rmSync, existsSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createContext, runInContext} from 'node:vm';
import * as core from '../src/shared/layout/core.js';
const require = createRequire(import.meta.url);
const after = process.cwd(), before = resolve(process.argv[2] || '.');
assert.notEqual(before, after, 'Supply the original checkout as the argument');
const temp = mkdtempSync(join(tmpdir(), 'kn-layout-'));
const read = f => JSON.parse(readFileSync(f, 'utf8'));
const imp = (dir, f) => import(pathToFileURL(resolve(dir, f)));
const counts = {smd: 0, ad: 0, sd: 0, routes: 0, core: 0, pad: 0, expectedRejections: 0};
function compile(dir, output, consolidated) {
  const compiler = join(after, 'node_modules/typescript/bin/tsc');
  const args = ['--target','es2022','--module','commonjs','--moduleResolution','node','--allowJs','--skipLibCheck','--strict','--typeRoots',join(temp,'empty-types'),'--outDir',output,'src/layout/index.ts','src/model/serialization.ts','src/metrics/metrics.ts'];
  if (consolidated) args.push('src/shared/layout/core.js');
  if (existsSync(compiler)) execFileSync(process.execPath,[compiler,...args],{cwd:dir,stdio:'inherit'});
  else execFileSync('tsc',args,{cwd:dir,stdio:'inherit'});
}
function loadClassic(dir, rel) {
  const mod = {exports:{}};
  new Function('module','exports','require',readFileSync(resolve(dir,'public/activity-lib',rel),'utf8'))(mod,mod.exports,()=>core);
  return mod.exports;
}
function loadPretty(dir) {
  const context = createContext({UMLLayoutCore:core});
  for (const file of ['text','parser','symbols','model','geometry','builder','layout','renderer','api','examples'])
    runInContext(readFileSync(resolve(dir,`public/activity-lib/pad/${file}.js`),'utf8'),context);
  return context.PrettyAD;
}
try {
  mkdirSync(join(temp,'empty-types'));
  const oldJs = join(temp,'old'), newJs = join(temp,'new');
  compile(before,oldJs,false); compile(after,newJs,true);
  const a = require(join(oldJs,'layout/index.js')), b = require(join(newJs,'layout/index.js'));
  for (const f of readdirSync('fixtures').filter(f=>f.endsWith('.json'))) {
    const raw=read('fixtures/'+f);
    const oldDoc=require(join(oldJs,'model/serialization.js')).importExternalGraph(raw);
    const newDoc=require(join(newJs,'model/serialization.js')).importExternalGraph(raw);
    for (const direction of ['LR','TB']) for (const enableCrossingReduction of [true,false]) {
      const opts={direction,enableCrossingReduction};
      assert.deepStrictEqual(b.computeLayout(newDoc,opts),a.computeLayout(oldDoc,opts),f); counts.smd++;
    }
  }
  const ad0=loadClassic(before,'layout-engine.js'), ad1=loadClassic(after,'layout-engine.js'), samples=loadClassic(after,'samples.js');
  const ads=[...samples.list,...Array.from({length:12},(_,i)=>samples.randomDiagram({nodes:18,edges:26,lanes:3+i%4,loops:3,seed:i+1}))];
  for (const input of ads) for (const opt of [{},{laneOrder:'keep',crossingReduction:false}]) {
    const x=ad0.layout(input,opt), y=ad1.layout(input,opt); delete x.layout.timeMs; delete y.layout.timeMs;
    assert.deepStrictEqual(y,x,input.name); assert.deepStrictEqual(ad1.computeMetrics(y),ad0.computeMetrics(x)); counts.ad++;
  }
  for (const [s,t,obs] of [[{x:0,y:0,width:80,height:40},{x:250,y:50,width:80,height:40},[{x:100,y:10,width:90,height:90}]], [{x:0,y:0,width:80,height:40},{x:0,y:0,width:80,height:40},[]]]) {
    assert.deepStrictEqual(ad1.routeEdge(s,t,obs),ad0.routeEdge(s,t,obs)); counts.routes++;
  }
  const sd0=await imp(before,'src/sequence/layout/layoutEngine.js'),sd1=await imp(after,'src/sequence/layout/layoutEngine.js');
  const pretty=await imp(after,'src/sequence/pretty/adapter.js');
  const sds=['sample-raw.json','six-eleven.json'].map(f=>read('src/sequence/shared/'+f));
  for (const f of ['workflow.json','messages.json','fragments.json']) sds.push(pretty.prettyToRaw(read('src/sequence/pretty/'+f)));
  sds.push({lifelines:[],messages:[],fragments:[]},{lifelines:[{id:'a'}],messages:[],fragments:[]});
  for (const d of sds) for (const opts of [{},{exhaustiveLimit:2}]) {
    assert.deepStrictEqual(sd1.computeInitialLayout(d,opts),sd0.computeInitialLayout(d,opts)); counts.sd++;
  }
  if (process.argv.includes('--benchmark')) {
    // Time engine calls only. Alternate execution order to reduce warm-up bias.
    function compare(name, engines, metrics) {
      const times = [[], []];
      const outputs = [];
      for (let round = 0; round < 36; round++) {
        for (const i of round % 2 ? [1, 0] : [0, 1]) {
          const start = performance.now();
          outputs[i] = engines[i]();
          const elapsed = performance.now() - start;
          if (round >= 5) times[i].push(elapsed);
        }
      }
      const medianMs = times.map(t => Number(t.sort((x,y) => x-y)[15].toFixed(4)));
      const values = outputs.map(metrics);
      assert.deepStrictEqual(values[0], values[1], name);
      console.log(JSON.stringify({name, medianMs, values}));
    }
    const raw = read('fixtures/uml-nested-orthogonal.smd.json');
    const smd = [oldJs, newJs].map(dir => {
      const doc = require(join(dir,'model/serialization.js')).importExternalGraph(raw);
      const {computeLayout} = require(join(dir,'layout/index.js'));
      return () => computeLayout(doc, {direction:'LR', enableCrossingReduction:true});
    });
    const {evaluateLayout} = require(join(newJs,'metrics/metrics.js'));
    compare('SMD nested orthogonal LR', smd, output => evaluateLayout(output.document));
    const order = ads.find(d => d.name === 'order-fulfilment');
    compare('AD order fulfilment', [ad0,ad1].map(lib => () => lib.layout(order, {})),
      doc => ad1.computeMetrics(doc));
    compare('SD sample-raw', [sd0,sd1].map(lib => () => lib.computeInitialLayout(sds[0], {})),
      doc => doc.layoutMeta.cost);
  }
  assert.equal(core.countLayerCrossings([[2,0],[1]],3),1); counts.core++;
  assert.equal(core.countLayerCrossings([[2,0]],3),0); counts.core++;
  assert.equal(core.countLayerCrossings([[1],[1]],2),0); counts.core++;
  assert.equal(core.countLayerCrossings([[100000],[0]],100001),1); counts.core++;
  const permutations=[]; core.visitPermutations(['a','b','c'],p=>permutations.push(p.join('')));
  assert.equal(new Set(permutations).size,6); counts.core++;
  assert.deepStrictEqual([...core.findFeedbackEdges(['a','b'],[{id:'e1',source:'a',target:'b'},{id:'e2',source:'b',target:'a'},{id:'e3',source:'a',target:'a'}])],['e2']); counts.core++;
  assert.equal(core.rankDag(['a','b','c'],[{source:'a',target:'b'},{source:'b',target:'c'}]).ranks.get('c'),2); counts.core++;
  assert.throws(()=>core.rankDag(['a','b'],[{source:'a',target:'b'},{source:'b',target:'a'}])); counts.core++;
  assert.equal(core.packedSpan([10,20,30],[5,6]),71); counts.core++;
  assert.deepStrictEqual(core.centeredStarts([10,20],[5],10,55),[20,35]); counts.core++;
  const heap=new core.MinHeap(); heap.push(4,'c'); heap.push(1,'a'); heap.push(2,'b');
  assert.deepStrictEqual([heap.pop(),heap.pop(),heap.pop(),heap.pop()],['a','b','c',undefined]); counts.core++;
  const p0=loadPretty(before),p1=loadPretty(after);
  const run=(lib,ex)=>{try{return {model:lib.renderFromProcessAlgebra(ex.pa,ex.context).model}}catch(e){return {error:e.message,stage:e.stage}}};
  for (const ex of p1.examples) {
    const x=run(p0,ex),y=run(p1,ex); assert.equal(JSON.stringify(y),JSON.stringify(x),ex.name);
    if (x.error) counts.expectedRejections++; else counts.pad++;
  }
  const raw={nodes:['a','b','c'].map(id=>({id,kind:'action',label:id})),edges:[{id:'e1',source:'a',target:'b',kind:'control'},{id:'e2',source:'b',target:'c',kind:'control'}]};
  assert.equal(JSON.stringify(p1.layoutDiagram(raw)),JSON.stringify(p0.layoutDiagram(raw))); counts.pad++;
  raw.edges.push({id:'e3',source:'c',target:'a',kind:'control'});
  const cyclic=p1.layoutDiagram(raw);
  assert.equal(JSON.stringify(cyclic.edges.map(e=>[e.source,e.target])),JSON.stringify(raw.edges.map(e=>[e.source,e.target])));
  assert(cyclic.nodes.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y))); counts.pad++;
  console.log(JSON.stringify({...counts,total:Object.values(counts).reduce((a,b)=>a+b,0)},null,2));
} finally { rmSync(temp,{recursive:true,force:true}); }
