import { engine } from '../../src/bdd/s/relationship-engine.mjs';
import { commands } from '../../src/bdd/s/relationship-commands.mjs';
function testCommands(engine,commands){
  const definitions=[{id:"A",name:"A"},{id:"B",name:"B"}],view=engine.freshView(definitions);
  const blank={definitions,records:[],sets:[],view};
  const results=[];
  const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Expected "+JSON.stringify(b)+" got "+JSON.stringify(a))};
  const test=(name,fn)=>{try{fn();results.push({name,pass:true})}catch(e){results.push({name,pass:false,error:String(e)})}};
  const add={type:"add",record:{id:"R",kind:"association",source:"A",target:"B"}};
  test("direct add/edit/end/reconnect with undo/redo",()=>{const h=commands.makeHistory(blank);h.dispatch(add);h.dispatch({type:"edit",id:"R",patch:{name:"use"}});h.dispatch({type:"end",id:"R",endId:"R:target",patch:{classifierId:"A",role:"peer"}});eq(h.snapshot.records[0].ends[1].classifierId,"A");h.undo();eq(h.snapshot.records[0].ends[1].classifierId,"B");h.redo();eq(h.snapshot.records[0].ends[1].role,"peer");});
  test("view hide/reveal and geometry-only command leave semantic records intact",()=>{const h=commands.makeHistory(blank);h.dispatch(add);const records=h.snapshot.records;h.dispatch({type:"hide",id:"R"});eq(h.snapshot.records,records);h.dispatch({type:"box",id:"A",patch:{x:200,y:300,width:400,height:200}});h.dispatch({type:"link-view",id:"R",patch:{labelOffsets:{name:{x:10,y:40}},bends:[{x:200,y:200}]}});eq(h.snapshot.records,records);h.dispatch({type:"reveal",id:"R"});eq(h.snapshot.view.hidden,[]);h.dispatch({type:"regenerate"});eq(h.snapshot.view.boxes.A.x,200)});
  test("invalid command is atomic; redo cleared by new command",()=>{const h=commands.makeHistory(blank);h.dispatch(add);let threw=false;try{h.dispatch({type:"end",id:"R",endId:"R:target",patch:{lower:5,upper:1}})}catch{threw=true}eq(threw,true);eq(h.snapshot.records[0].ends[1].lower,1);h.undo();eq(h.canRedo,true);h.dispatch(add);eq(h.canRedo,false);});
  test("delete preview, remove relationship and restore via undo",()=>{const h=commands.makeHistory(blank);h.dispatch(add);eq(commands.impact(h.snapshot,"A").relationshipIds,["R"]);h.dispatch({type:"delete-relationship",id:"R"});eq(h.snapshot.records,[]);h.undo();eq(h.snapshot.records[0].id,"R");});
  test("delete removes only its branch membership",()=>{const h=commands.makeHistory(blank);for(let i=0;i<3;i++)h.dispatch({type:"add",record:{id:"C"+i,kind:"composition",source:"A",target:"B"}});h.dispatch({type:"branches",branches:[{id:"g",relationshipIds:["C0","C1","C2"]}]});h.dispatch({type:"delete-relationship",id:"C1"});eq(h.snapshot.view.branches[0].relationshipIds,["C0","C2"]);eq(h.snapshot.records.map(r=>r.id),["C0","C2"]);});
  return results;
}
const results=testCommands(engine,commands);
for(const r of results)console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.error?' '+r.error:''));
console.log(results.filter(r=>r.pass).length+'/'+results.length+' passed');
if(results.some(r=>!r.pass))process.exitCode=1;
