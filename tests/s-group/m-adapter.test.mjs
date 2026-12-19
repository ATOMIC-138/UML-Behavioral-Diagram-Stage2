import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { engine } from '../../src/bdd/s/relationship-engine.mjs';
import { mAdapter } from '../../src/bdd/s/m-model-adapter.mjs';
function testMAdapter(model,adapter,engine,fixture){
  const tests=[];
  const test=(name,fn)=>{try{fn();tests.push({name,pass:true})}catch(e){tests.push({name,pass:false,error:String(e)})}};
  const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Expected "+JSON.stringify(b)+" got "+JSON.stringify(a))};
  const ok=a=>{if(!a)throw Error("Assertion failed")};
  const throws=f=>{let thrown=false;try{f()}catch{thrown=true}ok(thrown)};
  const lib=model.readLibrary(fixture),view="view";
  test("M/S actual Station model: three relationships, two Sensor role references, existing end IDs",()=>{const s=adapter.projectM(model,lib,view);eq(s.records.length,3);eq(s.records.slice(0,2).map(r=>r.ends[1].classifierId),["B2","B2"]);eq(s.records.slice(0,2).map(r=>r.ends[1].propertyId),["R1","R2"]);eq(s.records.slice(0,2).map(r=>r.ends[1].id),["E1","E2"]);eq(s.records.map(r=>r.ends[1].role),["left","right","control"]);const svg=engine.exportSvg(s.records,s.definitions,s.view);ok(svg.includes("left"));ok(svg.includes("right"));eq((svg.match(/data-bdd-block="B2"/g)??[]).length,1)});
  test("M/S edit end writes authoritative role, leaves second role untouched and survives M save/reopen",()=>{const next=adapter.applyM(model,lib,view,{type:"end",id:"C1",endId:"E1",patch:{role:"primary",classifierId:"B3",lower:0,upper:"*"}});eq(next.features.find(f=>f.id==="R1").name,"primary");eq(next.features.find(f=>f.id==="R1").typeId,"B3");eq(next.relationships.find(r=>r.id==="C1").targetId,"B3");eq(next.features.find(f=>f.id==="R2"),lib.features.find(f=>f.id==="R2"));const opened=model.readLibrary(model.writeLibrary(next));eq(adapter.projectM(model,opened,view).records[0].ends[1].id,"E1");eq(adapter.projectM(model,opened,view).records[0].ends[1].role,"primary");eq(lib.features.find(f=>f.id==="R1").name,"left")});
  test("M/S rename shared classifier in M refreshes labels without duplicating role/type",()=>{const next=model.transact(lib,[{op:"update",collection:"definitions",id:"B2",patch:{name:"Probe"}}]);const s=adapter.projectM(model,next,view);eq(s.records.slice(0,2).map(r=>r.ends[1].classifierId),["B2","B2"]);ok(s.definitions.find(d=>d.id==="B1").lines.some(t=>t.includes("left: Probe")));ok(s.definitions.find(d=>d.id==="B1").lines.some(t=>t.includes("right: Probe")));ok(engine.exportSvg(s.records,s.definitions,s.view).includes("Probe"))});
  test("M/S composition direct creation creates authoritative role and relation atomically",()=>{const next=adapter.applyM(model,lib,view,{type:"add",record:{id:"C4",kind:"composition",source:"B1",target:"B2",targetEnd:{role:"aux"}}});eq(next.features.find(f=>f.id==="C4:part").name,"aux");eq(next.relationships.find(r=>r.id==="C4").ends[1].propertyId,"C4:part");eq(lib.features.length+1,next.features.length);throws(()=>adapter.applyM(model,lib,view,{type:"add",record:{id:"C4",kind:"composition",source:"B1",target:"B2"}}))});
  test("M/S view edits persist without semantic mutation and hide/reveal preserves role records",()=>{let next=adapter.applyM(model,lib,view,{type:"box",id:"B2",patch:{x:820,y:72}});next=adapter.applyM(model,next,view,{type:"hide",id:"C1"});eq(next.relationships,lib.relationships);eq(next.features,lib.features);let s=adapter.projectM(model,model.readLibrary(model.writeLibrary(next)),view);eq(s.view.boxes.B2.x,820);ok(s.view.hidden.includes("C1"));next=adapter.applyM(model,next,view,{type:"reveal",id:"C1"});s=adapter.projectM(model,next,view);ok(!s.view.hidden.includes("C1"));eq(s.records.length,3)});
  test("M/S separate delete policy rejects linked role removal without authority",()=>{throws(()=>adapter.applyM(model,lib,view,{type:"delete-relationship",id:"C1"}));eq(lib.relationships.length,3)});
  test("M/S legacy migration preserves text and layout through actual M reader",()=>{const v1={format:"block-definition-diagram",version:1,blocks:[{id:"A",name:"A",values:" unresolved ? ",x:21,y:32},{id:"B",name:"B",values:"",x:430,y:55}],relationships:[{id:"L",kind:"dependency",source:"A",target:"B",label:"use"}]};const migrated=model.readLibrary(JSON.stringify(v1));const s=adapter.projectM(model,migrated,migrated.views[0].id);eq(s.view.boxes.A.x,21);eq(s.records[0].id,"L");ok(engine.exportSvg(s.records,s.definitions,s.view).includes("unresolved ?"));eq(migrated.definitions[0].legacyText,v1.blocks[0].values)});
  return tests;
}
const model=await import(pathToFileURL(resolve(process.argv[2]??'src/bdd/structureModel.mjs')).href);
const fixture=readFileSync(process.argv[3]??'fixtures/m/station.json','utf8');
const results=testMAdapter(model,mAdapter,engine,fixture);
for(const r of results)console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.error?' '+r.error:''));
console.log(results.filter(r=>r.pass).length+'/'+results.length+' passed');
if(results.some(r=>!r.pass))process.exitCode=1;
