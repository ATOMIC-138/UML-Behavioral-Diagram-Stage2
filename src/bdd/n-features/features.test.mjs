import {validate,parameters,change,effective,label,compartments,portContract,occurrence,save,load} from "./features.mjs";
import {station} from "./station.mjs";
function assert(ok,msg){if(!ok)throw Error(msg)}
function clone(x){return JSON.parse(JSON.stringify(x))}
function testSuite(){
 const s=station(),b={lower:0,upper:"*"},results=[],eq=(a,b)=>assert(JSON.stringify(a)===JSON.stringify(b),`Expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`),reject=fn=>{let yes=false;try{fn()}catch{yes=true}assert(yes,"Expected rejection")},test=(name,fn)=>{fn();results.push(name)},edit=(id,patch,state=s)=>change(state,{type:"update",id,patch}),add=(kind,fields,state=s)=>change(state,{type:"create",record:{id:"X",name:"x",ownerId:"B2",kind,...fields}});
 test("N01 values / visibility",()=>{eq(compartments(s,"B2")[0].rows[0].id,"V1");eq(compartments(s,"B2",{hidden:["values"]}).some(c=>c.name==="values"),false)});
 test("N02 type bounds default",()=>{const n=edit("V1",{typeId:"T2",bounds:b,defaultValue:"0",visibility:"private"});eq(label(n,n.features[3]),"private sampleRate: Integer[0..*] = 0");reject(()=>edit("V1",{typeId:"missing"}))});
 test("N03/T02 role/type identity",()=>{let n=change(s,{type:"renameDefinition",id:"B2",name:"Probe"});eq(occurrence(n,"R1","P1").typeLabel,"Probe");eq(occurrence(n,"R2","P1").typeLabel,"Probe");n=edit("R1",{name:"primary"},n);eq(occurrence(n,"R1","P1").label,"primary.data");eq(occurrence(n,"R2","P1").label,"right.data")});
 test("N04 noncomposite reference",()=>{const n=add("reference",{ownerId:"B1",typeId:"B2",bounds:b});eq(compartments(n,"B1").find(c=>c.name==="references").rows[0].id,"X")});
 test("N05 bound path",()=>{const n=add("boundReference",{ownerId:"B1",typeId:"B2",bounds:b,path:["R1"],pathBounds:b});eq(label(n,n.features.at(-1)).includes("bound left"),true);reject(()=>edit("X",{path:["R1","R2"]},n))});
 test("N06 specialization preserves inherited use",()=>{const n=edit("R1",{localTypeId:"B4"});eq(n.features[1].typeId,"B2");eq(n.uses[0].operationId,"O1");eq(label(n,n.features[0]).includes("SmartSensor"),true);reject(()=>edit("R1",{localTypeId:"B3"}))});
 test("N07 modifiers and redefinition",()=>{const n=add("value",{ownerId:"B4",typeId:"F",bounds:b,modifiers:["derived","readOnly","ordered","unique","union"],redefinedIds:["V1"]});eq(effective(n,"B4").some(f=>f.id==="V1"),false);eq(effective(n,"B2").some(f=>f.id==="V1"),true)});
 test("N08/T04 overload binding and unused declaration",()=>{const n=edit("O2",{name:"readAlt"});eq(n.uses[0].operationId,"O1");eq(n.uses[0].arguments,["7"]);eq(n.features.some(f=>f.id==="O3"),true);reject(()=>change(n,{type:"delete",id:"O1"}))});
 test("N09 reorder stable formal IDs",()=>{const n=change(s,{type:"reorder",id:"O1",ids:["A2","A1"]});eq(parameters(n,"O1").map(p=>p.id),["A2","A1"]);eq(n.uses[0].arguments,["7"])});
 test("N10 reception",()=>{const n=add("reception",{signalId:"S"});eq(label(n,n.features.at(-1)),"x «signal» Reset")});
 test("N11 constraint note roundtrip",()=>{const n=add("constraint",{expression:"rate > 0",note:"check"});eq(load(save(n)).features.at(-1).note,"check")});
 test("N12 behavior role",()=>{const n=add("behavior",{behaviorId:"B3",behaviorRole:"classifier"});eq(label(n,n.features.at(-1)),"x («classifier» Controller)")});
 test("N13 nested namespace",()=>{const n=clone(s);n.definitions.push({id:"D",name:"Nested",kind:"block",ownerId:"B1"});eq(compartments(validate(n),"B1").find(c=>c.name==="structure").rows[0].id,"D")});
 test("N14 ordinary port",()=>{const n=add("port",{portKind:"ordinary",typeId:"B3",bounds:b});eq(label(n,n.features.at(-1)).includes("«ordinary»"),true)});
 test("N15 proxy contract",()=>{eq(portContract(s,"P1").map(f=>f.id),["F1","F2"]);reject(()=>edit("P1",{typeId:"B3"}))});
 test("N16 full port own flow",()=>{let n=add("port",{portKind:"full",typeId:"B3",bounds:b});n=change(n,{type:"create",record:{id:"F3",ownerId:"X",name:"f",kind:"flow",typeId:"T1",bounds:b,direction:"out"}});eq(portContract(load(save(n)),"X").some(f=>f.id==="F3"),true)});
 test("N17 conjugation",()=>{eq(portContract(s,"P2").map(f=>f.direction),["in","out"]);eq(portContract(s,"P1").map(f=>f.direction),["out","in"])});
 test("N18 nested port",()=>{const n=add("port",{ownerId:"P1",portKind:"proxy",typeId:"I1",bounds:b});eq(portContract(n,"P1").some(f=>f.id==="X"),true)});
 test("N19 flow directions",()=>{reject(()=>edit("F1",{direction:"bad"}));eq(portContract(edit("F1",{direction:"inout"}),"P2")[0].direction,"inout")});
 test("N20 provided/required",()=>{const n=add("operation",{ownerId:"I1",featureDirection:"provided"});eq(portContract(n,"P2").find(f=>f.id==="X").direction,"required")});
 test("T02 port rename stable occurrences",()=>{const n=edit("P1",{name:"samples"});eq(occurrence(n,"R1","P1").label,"left.samples");eq(occurrence(n,"R2","P1").label,"right.samples");eq(occurrence(n,"R2","P1").key,occurrence(s,"R2","P1").key)});
 test("T04 proposed not implicitly bound",()=>{reject(()=>add("operation",{state:"proposed"}));const n=add("operation",{state:"proposed",sourceIds:["interaction-1"]});reject(()=>change(n,{type:"bindUse",record:{id:"U2",receiverTypeId:"B2",operationId:"X"}}))});
 test("roundtrip and immutable transactions",()=>{eq(compartments(load(save(s)),"B1"),compartments(s,"B1"));reject(()=>edit("V1",{id:"X"}));reject(()=>edit("V1",{bounds:{lower:2,upper:1}}));eq(s.features[3].name,"sampleRate")});
 return results
}
console.log(JSON.stringify(testSuite(),null,2));
