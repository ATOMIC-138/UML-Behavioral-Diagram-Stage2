import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createServer} from 'vite';

// Run after --phase71 firm, fields and handlers with PHASE71 set to an
// evidence directory. No drawing, saved layout or browser state is supplied
// to the generator. Only read the GUI snapshots after regeneration.
const dirs=process.argv.slice(2);
assert.ok(dirs.length,'Pass one or more finding5 directories.');
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null}});
try {
  const {loadActivityLib}=await server.ssrLoadModule('/tests/activity/loadActivityLib.js');
  const {freshActivity,readActivityPayload,saveActivity}=await server.ssrLoadModule('/src/activity/semanticPersistence.ts');
  const {contextIdentity,verifyActivityPreview}=await server.ssrLoadModule('/src/activity/semanticIntegration.ts');
  const model=loadActivityLib('model.js'),uml=loadActivityLib('uml-bridge.js');
  const paths={activityBranches:'branches',activityHandlers:'handlers',activityPartitions:'partitions',activityData:'data',activitySemantic:'semantic'};
  const json=v=>JSON.parse(JSON.stringify(v));
  const identity=d=>json([d.nodes.map(n=>[n.id,n.label,n.type,n.interaction,n.usageId,n.libraryBinding,n.invocation,n.joinSpec,n.pins?.map(p=>[p.id,p.type,p.name,p.dir])]).sort(),
    d.edges.map(e=>[e.id,e.from,e.to,e.kind,e.sourcePin,e.targetPin,e.handler,e.name,e.label,e.weight,e.triggerUsageId,e.triggerEdgeId,e.interruptRegionId]).sort(),
    (d.notes||[]).map(n=>[n.id,n.text,n.attachTo]),(d.regions||[]).map(r=>[r.id,r.kind,r.members,r.mode]).sort()]);
  let count=0;
  for(const dir of dirs)for(const entry of fs.readdirSync(dir)){
    const file=f=>path.join(dir,entry,f+'.json');
    const read=f=>JSON.parse(fs.readFileSync(file(f),'utf8'));
    const m=read('D-model-only');
    const key=Object.keys(paths).find(k=>k in m);
    assert.ok(key);
    assert.deepEqual(Object.keys(m).sort(),[key,'source'].sort());
    assert.doesNotMatch(JSON.stringify(m),/"(?:x|y|width|height|waypoints|guardPosition|sourcePort|targetPort)":/);
    const {version,...payload}=m[key];
    assert.equal(version,1);
    const projection=key==='activitySemantic'?readActivityPayload(m[key],m.source):
      {path:paths[key],source:m.source.processAlgebra,contextKey:contextIdentity(m.source.context),...payload};
    for(const layout of ['smart','structured']){
      const fresh=model.prepare(freshActivity(structuredClone(projection),layout,uml)).doc;
      verifyActivityPreview(fresh,projection);
      const data=json(saveActivity(model.serialize(fresh),projection));
      fs.writeFileSync(file('D-rebuilt-'+layout),JSON.stringify(data,null,2));
      assert.deepEqual(data[key],m[key]);
      for(const stage of ['B-edited','C-open',layout==='smart'?'E-smart':'F-structured']){
        const chrome=read(stage);
        assert.deepEqual(data[key],chrome[key]);
        assert.deepEqual(identity(data),identity(chrome));
      }
    }
    console.log('PASS',entry,key);
    count++;
  }
  assert.ok(count>0);
  console.log('PASS',count,'models without old coordinates, both layouts');
} finally {await server.close();}
