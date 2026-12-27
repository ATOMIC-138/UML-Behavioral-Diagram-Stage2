// Single persisted authority: M V2 library. N and S projections are disposable.
import * as M from './structureModel.mjs';
import * as N from './n-features/features.mjs';
import { mAdapter } from './s/m-model-adapter.mjs';
import { engine } from './s/relationship-engine.mjs';
import { commands } from './s/relationship-commands.mjs';
const copy=x=>JSON.parse(JSON.stringify(x));
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const portKinds={proxyPort:"proxy",fullPort:"full",ordinaryPort:"ordinary"};
const byId=(a,id)=>a.find(x=>x.id===id);
const bounds=f=>({lower:f.lower??f.bounds?.lower??1,upper:f.upper??f.bounds?.upper??1});
function nFeature(lib,f){
 const portKind=portKinds[f.kind],kind=portKind?"port":f.kind;
 if(!N.kinds.includes(kind)||(kind==="parameter"&&byId(lib.features,f.ownerId)?.kind!=="operation"))return null;
 const out={...copy(f),kind};
 if(N.typed.includes(kind))out.bounds=bounds(f);
 if(kind==="port")out.portKind=portKind??f.portKind??"ordinary";
 if(kind==="constraint")out.expression=f.expression??"";
 if(f.redefinesId)out.redefinedIds=[...new Set([...(f.redefinedIds??[]),f.redefinesId])];
 return out;
}
export function projectN(lib){
 const definitions=lib.definitions.map(d=>({...copy(d),ownerId:byId(lib.definitions,d.ownerId)?d.ownerId:undefined,baseIds:lib.relationships.filter(r=>r.kind==="generalization"&&r.sourceId===d.id).map(r=>r.targetId)}));
 return {definitions,features:lib.features.map(f=>nFeature(lib,f)).filter(Boolean),uses:copy(lib.uses??[])};
}
function canonicalFeature(f,old={}){
 const next={...old,...copy(f)};
 if(f.bounds){next.lower=f.bounds.lower;next.upper=f.bounds.upper;delete next.bounds}
 if(f.redefinedIds){delete next.redefinesId;if(f.redefinedIds.length===1)next.redefinesId=f.redefinedIds[0]}
 return next;
}
export function featureLines(lib,id,viewId,behaviorNames=new Map()){
 const n={...projectN(lib),behaviorNames},v=byId(lib.views,viewId),d=byId(lib.definitions,id);
 const groups=N.compartments(n,id,v?.compartments?.[id]??{});
 for(const group of groups)for(const row of group.rows){const feature=byId(lib.features,row.id);if(feature?.defaultLiteralId){const literal=byId(lib.features,feature.defaultLiteralId);if(literal)row.text+=" = "+literal.name;}}
 const settings=v?.compartments?.[id]??{};
 const order=[...(d.literalIds??[]),...(d.parameterIds??[]),...(d.participantIds??[]),...(d.connectorPropertyIds??[]),...(d.slotIds??[])];
 const extra=M.inheritedFeatures(lib,id).filter(f=>!nFeature(lib,f)&&(settings.inherited!==false||!f.inherited)).sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):order.length)-(order.includes(b.id)?order.indexOf(b.id):order.length)).map(f=>{
  const kind={literal:"literals",payload:"payload",parameter:"parameters",participant:"participants",connectorProperty:"connector properties",slot:"slots"}[f.kind];
  const linked=f.definingFeatureId?byId(lib.features,f.definingFeatureId)?.name:null;
  return (kind?"["+kind+"] ":"")+M.featureText(lib,f)+(linked?" {slot of "+linked+"}":"");
 });
 const ports=groups.find(g=>g.name==="ports");if(ports){for(const row of [...ports.rows]){const children=(id,depth)=>n.features.filter(f=>f.ownerId===id&&["port","flow"].includes(f.kind)).flatMap(f=>[{id:f.id,text:"  ".repeat(depth)+N.label(n,f)},...children(f.id,depth+1)]);const i=ports.rows.indexOf(row);ports.rows.splice(i+1,0,...children(row.id,1));}}
 const special=[d.ownerId?"qualified: "+M.qualifiedName(lib,d.id):null,d.symbol?"symbol: "+d.symbol:null,d.baseTypeId?"base: "+byId(lib.definitions,d.baseTypeId)?.name:null,d.classifierId?"classifier: "+byId(lib.definitions,d.classifierId)?.name:null,d.abstract?"{abstract}":null,...(d.stereotypes??[]).map(x=>"«"+x+"»"),...Object.entries(d.tags??{}).map(([k,v])=>k+" = "+(typeof v==="object"?JSON.stringify(v):String(v))),d.unitId?"unit: "+byId(lib.definitions,d.unitId)?.name:null,d.quantityKindId?"quantity: "+byId(lib.definitions,d.quantityKindId)?.name:null,...(d.expressions??[])];
 return [...special.filter(Boolean),...unresolvedLegacyLines(lib,id).map(row=>row.text),...extra,...groups.flatMap(g=>["— "+g.name+" —",...g.rows.map(row=>row.text)])].flatMap(x=>String(x).split(/\r?\n/));
}
export function projectS(lib,viewId,behaviorNames=new Map()){
 const s=mAdapter.projectM(M,lib,viewId,{featureLines:(p,id)=>featureLines(p,id,viewId,behaviorNames)});
 const portKindMap={proxyPort:"proxy",fullPort:"full",ordinaryPort:"ordinary"};
 const portsByOwner=new Map();
 for(const f of lib.features){
  const pk=portKindMap[f.kind]??(f.kind==="port"?f.portKind??"ordinary":null);
  if(!pk||f.state==="proposed")continue;
  const typeDef=byId(lib.definitions,f.typeId);
  const list=portsByOwner.get(f.ownerId)??[];
  list.push({id:f.id,name:f.name,portKind:pk,typeName:typeDef?.name??"",conjugated:!!f.conjugated});
  portsByOwner.set(f.ownerId,list);
 }
 return {...s,frame:M.generateBDD(lib,viewId).frame,definitions:s.definitions.map(d=>({...d,abstract:!!byId(lib.definitions,d.id)?.abstract,ports:portsByOwner.get(d.id)??[]}))};
}
export function occurrenceId(roleId,path){return "port:"+JSON.stringify([roleId,path])}
export function projectIBD(lib,contextId){
 const context=byId(lib.ibdContexts??[],contextId);check(context,"Unknown IBD context");
 const n=projectN(lib),subject=byId(lib.definitions,context.subjectId);check(subject?.kind==="block","Invalid IBD subject");
 const name=id=>byId(lib.definitions,id)?.name??"";
 const estLabel=s=>Math.max(40,String(s??"").length*7.4);
 let cursorX=70,cursorY=100,rowHeight=0;
 const parts=N.effective(n,subject.id).filter(f=>f.kind==="part"&&f.state!=="proposed").map((f,i)=>{
  const typeId=f.localTypeId??f.typeId,typeName=name(typeId);
  const partTitle=typeName?`${f.name} : ${typeName}`:f.name;
  const ownPorts=N.effective(n,typeId).filter(p=>p.kind==="port"&&p.state!=="proposed");
  const allPortLabels=[];
  const walkPort=(list,prefix=[])=>{for(const p of list){const path=[...prefix,p.name];allPortLabels.push(`${path.join(".")} : ${p.conjugated?"~":""}${name(p.typeId)}`);walkPort(n.features.filter(c=>c.ownerId===p.id&&c.kind==="port"),path);}};
  walkPort(ownPorts);
  const maxPortText=allPortLabels.reduce((m,t)=>Math.max(m,estLabel(t)),0);
  const estW=Math.max(150,estLabel(partTitle)+44);
  const estH=Math.max(82,(allPortLabels.length+1)*28);
  const sideMargin=Math.max(48,maxPortText+36);
  if(i>0&&i%3===0){cursorX=70;cursorY+=rowHeight+Math.max(96,maxPortText?72:48);rowHeight=0;}
  const defaultX=cursorX+sideMargin+estW/2;
  const defaultY=cursorY+estH/2;
  cursorX=defaultX+estW/2+sideMargin+56;
  rowHeight=Math.max(rowHeight,estH);
  return {id:f.id,name:f.name,type:typeName,x:defaultX,y:defaultY,...(context.partGeometry?.[f.id]??{})};
 });
 const ports=[];
 const addPorts=(roleId,typeId)=>{
  const walk=(list,path=[])=>{for(const p of list.filter(f=>f.kind==="port"&&f.state!=="proposed")){
   const next=[...path,p.id],id=occurrenceId(roleId,next);
   const side=context.portSides?.[id]??"right";check(["left","right","top","bottom"].includes(side),"Invalid port side");
   ports.push({id,partId:roleId,name:next.map(id=>byId(n.features,id)?.name).join("."),type:(p.conjugated?"~":"")+name(p.typeId),side,roleId,portPath:next});
   walk(n.features.filter(f=>f.ownerId===p.id),next);
  }};walk(N.effective(n,typeId));
 };
 addPorts(null,subject.id);
 for(const p of parts){const role=byId(n.features,p.id);addPorts(p.id,role.localTypeId??role.typeId)}
 const endpoints=new Set([...parts,...ports].map(p=>p.id));
 const key=r=>r.portPath.length?occurrenceId(r.roles[0]??null,r.portPath):r.roles[0];
 const resolvedEnds=new Map();
 for(const c of context.connectors??[]){
  const a=resolveIBDEndpoint(lib,n,subject.id,c.source),b=resolveIBDEndpoint(lib,n,subject.id,c.target);
  check(a.path!==b.path,"Dangling IBD connector "+c.id);
  resolvedEnds.set(c.id,[a,b]);
  const flowIds=new Set();
  for(const f of c.itemFlows??[]){check(typeof f.id==="string"&&f.id&&!flowIds.has(f.id),"Duplicate item flow on "+c.id);flowIds.add(f.id);check(f.sourceEnd===0||f.sourceEnd===1,"Invalid item flow direction "+f.id);for(const t of f.conveyedIds??[])check(byId(lib.definitions,t),"Unknown conveyed type "+t)}
 }
 const noteIds=new Set();
 for(const note of context.notes??[]){check(typeof note.id==="string"&&note.id&&!noteIds.has(note.id),"Duplicate IBD note");noteIds.add(note.id);check(typeof note.body==="string"&&Array.isArray(note.annotated)&&note.annotated.every(a=>typeof a==="string"),"Invalid IBD note "+note.id)}
 const connectors=(context.connectors??[]).flatMap(c=>{
  const [a,b]=resolvedEnds.get(c.id);
  if(a.roles.length>1||b.roles.length>1)return [];
  const source=key(a),target=key(b);
  return endpoints.has(source)&&endpoints.has(target)?[{id:c.id,name:c.name??"",source,target}]:[];
 });
 return {format:"internal-block-diagram",version:1,blockName:subject.name,parts,ports,connectors};
}
export function validateIntegrated(lib){
 M.validate(lib);N.validate(projectN(lib));
 const ids=new Set([...lib.packages,...lib.definitions,...lib.features,...lib.relationships,...lib.views].map(x=>x.id));
 for(const r of [...(lib.uses??[]),...(lib.generalizationSets??[]),...(lib.ibdContexts??[]),...lib.relationships.flatMap(r=>r.ends??[])]){check(typeof r.id==="string"&&r.id&&!ids.has(r.id),"Duplicate or missing global ID "+r.id);ids.add(r.id)}
 for(const c of lib.ibdContexts??[]){const seen=new Set();for(const link of c.connectors??[]){check(typeof link.id==="string"&&link.id&&!seen.has(link.id),"Duplicate connector");seen.add(link.id)}projectIBD(lib,c.id)}
 for(const entry of lib.legacyBindings??[]){
  const d=byId(lib.definitions,entry.ownerId),feature=byId(lib.features,entry.featureId);
  check(d&&typeof d.legacyText==="string"&&Number.isInteger(entry.line)&&d.legacyText.split(/\r?\n/)[entry.line]===entry.original,"Invalid legacy line identity");
  check(feature?.ownerId===entry.ownerId&&feature.kind==="value","Invalid legacy feature binding");
 }
 const lineKeys=(lib.legacyBindings??[]).map(e=>JSON.stringify([e.ownerId,e.line]));
 check(new Set(lineKeys).size===lineKeys.length,"Duplicate legacy binding");
 for(const u of lib.uses??[])if(u.source){check(typeof u.source.workspace==="string"&&typeof u.source.interactionId==="string","Invalid interaction source");check(Array.isArray(u.arguments)&&u.arguments.every(a=>typeof a==="string"),"Invalid actual arguments");}
 for(const r of lib.relationships){
  if(r.associationBlockId)check(byId(lib.definitions,r.associationBlockId)?.kind==="associationBlock","Expected association block");
  for(const id of r.participantPropertyIds??[]){const f=byId(lib.features,id);check(f?.kind==="participant"&&(!r.associationBlockId||f.ownerId===r.associationBlockId),"Invalid participant property "+id);}
  for(const id of r.connectorPropertyIds??[]){const f=byId(lib.features,id);check(f?.kind==="connectorProperty"&&(!r.associationBlockId||f.ownerId===r.associationBlockId),"Invalid connector property "+id);}
 }
 for(const f of lib.features.filter(f=>f.kind==="connectorProperty"&&f.connectorId)){const c=byId(lib.ibdContexts??[],f.ibdContextId);check(byId(c?.connectors??[],f.connectorId),"Missing structural connector "+f.connectorId);}
 for(const v of lib.views)projectS(lib,v.id);
 return lib;
}
export function transact(lib,edits){return validateIntegrated(M.transact(lib,edits))}
export function applyNProjection(lib,next){
 N.validate(next);const old=projectN(lib),nextIds=new Set(next.features.map(f=>f.id)),managed=new Set(old.features.map(f=>f.id));
 check(next.definitions.length===old.definitions.length&&old.definitions.every(d=>byId(next.definitions,d.id)),"N cannot replace classifier authority");
 const out=copy(lib);out.features=out.features.filter(f=>!managed.has(f.id)||nextIds.has(f.id));
 for(const f of next.features){const prev=byId(out.features,f.id),canonical=canonicalFeature(f,prev);if(prev)out.features[out.features.indexOf(prev)]=canonical;else out.features.push(canonical)}
 for(const d of out.definitions)d.name=byId(next.definitions,d.id).name;
 out.uses=copy(next.uses);
 out.legacyBindings=(out.legacyBindings??[]).filter(e=>out.features.some(f=>f.id===e.featureId));
 const removed=new Set(old.features.filter(f=>!nextIds.has(f.id)).map(f=>f.id));
 out.relationships=out.relationships.filter(r=>!r.ends?.some(e=>removed.has(e.propertyId)));
 for(const r of out.relationships){
  const ends=r.ends??[];for(let i=0;i<ends.length;i++){const e=ends[i];if(!e.propertyId)continue;
   const f=byId(out.features,e.propertyId);check(f,"Missing linked property");
   const wasSource=ends.length===2?i===0:r.sourceId!==r.targetId&&e.typeId===r.sourceId;
   e.typeId=f.typeId;e.role=f.name;e.ownerId=f.ownerId;Object.assign(e,bounds(f));
   if(wasSource)r.sourceId=f.typeId;else r.targetId=f.typeId;
  }
 }
 for(const f of out.features.filter(f=>f.kind==="part"&&f.state!=="proposed")){
  if(out.relationships.some(r=>r.kind==="composition"&&r.ends?.some(e=>e.propertyId===f.id)))continue;
  const id="composition:"+f.id;check(!byId(out.relationships,id),"Composition ID collision");
  out.relationships.push({id,kind:"composition",sourceId:f.ownerId,targetId:f.typeId,ends:[{id:id+":whole",typeId:f.ownerId},{id:id+":part",typeId:f.typeId,propertyId:f.id,role:f.name,ownerId:f.ownerId,...bounds(f)}]});
 }
 const live=new Set(out.relationships.map(r=>r.id));
 out.generalizationSets=(out.generalizationSets??[]).map(g=>({...g,relationshipIds:g.relationshipIds.filter(id=>live.has(id))})).filter(g=>g.relationshipIds.length>=2);
 for(const v of out.views){const sv=v.sRelationshipView;if(sv){sv.branches=(sv.branches??[]).map(g=>({...g,relationshipIds:g.relationshipIds.filter(id=>live.has(id))})).filter(g=>g.relationshipIds.length>=2);for(const id of Object.keys(sv.links??{}))if(!live.has(id))delete sv.links[id]}}
 return validateIntegrated(out);
}
export function editFeature(lib,action){return applyNProjection(lib,N.change(projectN(lib),action))}
export function editRelationship(lib,viewId,command){
 if(command.type==="sets"){const s=commands.apply(projectS(lib,viewId),command);return validateIntegrated({...copy(lib),generalizationSets:s.sets})}
 return validateIntegrated(mAdapter.applyM(M,lib,viewId,command));
}
export function updateCompartment(lib,viewId,definitionId,settings){
 const v=byId(lib.views,viewId);check(v&&byId(lib.definitions,definitionId),"Unknown view/definition");
 return transact(lib,[{op:"update",collection:"views",id:viewId,patch:{compartments:{...v.compartments,[definitionId]:copy(settings)}}}]);
}
export function editPortSide(lib,contextId,portId,side){
 const out=copy(lib),c=byId(out.ibdContexts??[],contextId);check(projectIBD(lib,contextId).ports.some(p=>p.id===portId),"Unknown port occurrence");
 c.portSides={...c.portSides,[portId]:side};return validateIntegrated(out);
}
export function read(text){return validateIntegrated(M.readLibrary(text))}
export function write(lib){return M.writeLibrary(validateIntegrated(lib))}
export function svg(lib,viewId,behaviorNames=new Map()){const p=projectS(lib,viewId,behaviorNames);return engine.exportSvg(p.records,p.definitions,p.view,{sets:p.sets,frame:p.frame})}

// Editable ibdContexts fields: connectors and view state (IBD task Q/T/L adds the view-state keys).
const IBD_CONTEXT_KEYS=["partGeometry","portSides","connectors","portGeometry","name","hidden","expanded","compartments","bends","labels","notes"];
/** Resolves a connector endpoint inside `subjectId` (nested role path, then port path); throws when dangling. */
// A stored endpoint keeps the general feature's ID; in a specialization it resolves to the
// effective feature that redefines it (directly or through a chain of redefinitions).
const redefinedIds=f=>[...(f.redefinesId?[f.redefinesId]:[]),...(f.redefinedIds??[])];
function effectiveOrRedefiner(n,list,id,ok){
 const replaced=new Set([id]);
 for(let grew=true;grew;){
  const hit=list.find(x=>replaced.has(x.id)&&ok(x));if(hit)return hit;
  grew=false;for(const f of n.features)if(!replaced.has(f.id)&&redefinedIds(f).some(r=>replaced.has(r))){replaced.add(f.id);grew=true}
 }
}
function resolveIBDEndpoint(lib,n,subjectId,e){
 check(e&&typeof e==="object","Dangling IBD endpoint");
 const roles=e.rolePath?.length?e.rolePath:e.roleId?[e.roleId]:[];
 check(!e.rolePath?.length||e.rolePath[0]===e.roleId,"Endpoint roleId must start its rolePath");
 let typeId=subjectId;
 const resolvedRoles=[];
 for(const r of roles){const f=effectiveOrRedefiner(n,N.effective(n,typeId),r,x=>["part","reference","boundReference"].includes(x.kind)&&x.state!=="proposed");check(f,"Dangling IBD endpoint role "+r);resolvedRoles.push(f.id);typeId=f.localTypeId??f.typeId}
 let ports=N.effective(n,typeId);
 const resolvedPorts=[];
 for(const id of e.portPath??[]){const p=effectiveOrRedefiner(n,ports,id,x=>x.kind==="port"&&x.state!=="proposed");check(p,"Dangling IBD endpoint port "+id);resolvedPorts.push(p.id);ports=[...n.features.filter(f=>f.ownerId===p.id),...N.effective(n,p.typeId)]}
 check(resolvedRoles.length||resolvedPorts.length,"Empty IBD endpoint");
 return {path:[...resolvedRoles,...resolvedPorts].join("/"),roles:resolvedRoles,portPath:resolvedPorts};
}
export function createIBDContext(lib,id,subjectId){
 const out=copy(lib);out.ibdContexts=[...(out.ibdContexts??[]),{id,subjectId,connectors:[],portSides:{},partGeometry:{}}];return validateIntegrated(out);
}
export function editIBDContext(lib,contextId,patch){
 const out=copy(lib),c=byId(out.ibdContexts??[],contextId);check(c,"Unknown context");
 check(Object.keys(patch).every(k=>IBD_CONTEXT_KEYS.includes(k)),"Immutable context identity");
 Object.assign(c,copy(patch));
 const p=projectIBD(out,contextId);
 for(const a of Object.values(c.partGeometry??{}))check(Number.isFinite(a.x)&&Number.isFinite(a.y),"Invalid IBD geometry");
 const connectorIds=new Set([...p.parts,...p.ports].map(a=>a.id));
 for(const link of p.connectors){check(!connectorIds.has(link.id),"Duplicate IBD identity");connectorIds.add(link.id)}
 return validateIntegrated(out);
}

export function unresolvedLegacyLines(lib,ownerId){
 const d=byId(lib.definitions,ownerId);
 if(!d?.legacyText)return [];
 const used=new Set((lib.legacyBindings??[]).filter(e=>e.ownerId===ownerId).map(e=>e.line));
 return d.legacyText.split(/\r?\n/).map((text,line)=>({text,line})).filter(r=>!used.has(r.line)&&r.text.trim());
}
export function bindLegacyValue(lib,{ownerId,line,featureId,name,typeId,lower=1,upper=1,defaultValue}){
 const row=unresolvedLegacyLines(lib,ownerId).find(r=>r.line===line);check(row,"Unknown or already bound legacy line");
 const next=editFeature(lib,{type:"create",record:{id:featureId,ownerId,kind:"value",name,typeId,bounds:{lower,upper},...(defaultValue!==undefined?{defaultValue}:{})}});
 return validateIntegrated({...next,legacyBindings:[...(next.legacyBindings??[]),{ownerId,line,original:row.text,featureId}]});
}
export function unbindLegacyValue(lib,ownerId,line){
 const binding=(lib.legacyBindings??[]).find(e=>e.ownerId===ownerId&&e.line===line);check(binding,"Unknown legacy binding");
 return editFeature(lib,{type:"delete",id:binding.featureId});
}
// Interaction evidence is explicitly selected by the designer, never inferred from a guard.
export function bindInteraction(lib,source,{id,receiverTypeId,roleId,operationId}){
 check(source&&typeof source.workspace==="string"&&typeof source.interactionId==="string","Select a source interaction");
 const record={id,receiverTypeId,operationId,...(roleId?{roleId}:{}),arguments:copy(source.arguments??[]),...(source.returnValue!==undefined?{returnValue:source.returnValue}:{}),source:copy(source)};
 return editFeature(lib,{type:"bindUse",record});
}
export function removeInteractionBinding(lib,id){
 const out=copy(lib);check((out.uses??[]).some(u=>u.id===id),"Unknown interaction binding");out.uses=out.uses.filter(u=>u.id!==id);return validateIntegrated(out);
}
export function proposeOperation(lib,source,{id,ownerId,name}){
 check(source?.workspace&&source?.interactionId,"Missing interaction source");
 return editFeature(lib,{type:"create",record:{id,ownerId,name,kind:"operation",state:"proposed",sourceIds:[JSON.stringify([source.workspace,source.interactionId])],source:copy(source)}});
}
