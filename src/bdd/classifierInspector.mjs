// Dependency-free M inspector; mount inside the unified workspace, not a second store.
import { KINDS, qualifiedName, transact, scopeIds } from "./structureModel.mjs";

const listFields = {enumeration:"literalIds", constraintBlock:"parameterIds",
 instanceSpecification:"slotIds", associationBlock:"participantIds"};
const specialKinds = {enumeration:"literal", constraintBlock:"parameter",
 instanceSpecification:"slot", associationBlock:"participant", signal:"payload", dataType:"value"};

function node(tag, text) {
 const e=document.createElement(tag); if(text!=null)e.textContent=text; return e;
}
function button(label,fn) {const b=node("button",label);b.type="button";b.addEventListener("click",fn);return b;}
let fieldSeq=0;
function field(form,label,control){const id="mns-ci-"+(++fieldSeq);control.id=id;const row=node("div");row.className=control.type==="checkbox"?"mns-field-check":"mns-field";row.style.display="block";const lbl=node("label",label);lbl.htmlFor=id;lbl.style.marginRight="6px";row.append(lbl,control);form.append(row);return control;}
function input(form,label,value="",type="text"){const e=node("input");e.type=type;e.value=value??"";return field(form,label,e);}
function area(form,label,value){const e=node("textarea");e.value=value;return field(form,label,e);}
function select(form,label,options,value){const s=node("select");for(const [id,title] of options){const o=node("option",title);o.value=id;s.append(o)}s.value=value??"";return field(form,label,s);}
function check(form,label,value){const c=node("input");c.type="checkbox";c.checked=!!value;return field(form,label,c)}
function submit(form,label,fn){const b=node("button",label);b.type="submit";form.append(b);form.addEventListener("submit",e=>{e.preventDefault();fn()});}
function makeId(p,prefix){const all=new Set(["definitions","packages","features","relationships","views"].flatMap(k=>p[k].map(x=>x.id)));let id;do{id=prefix+"-"+crypto.randomUUID()}while(all.has(id));return id;}

/**
 * Render a controlled inspector. getLibrary must return the authoritative current library.
 * onChange receives a validated next library and transaction description.
 * The caller owns saving, selection, undo/redo and rerendering.
 */
export function mountClassifierInspector(root,{getLibrary,onChange,definitionId,onSelect,viewId}){
 const p=getLibrary();root.replaceChildren();const err=node("p");err.setAttribute("role","alert");root.append(err);
 const run=(fn)=>{try{err.textContent="";fn()}catch(e){err.textContent=e instanceof Error?e.message:String(e)}};
 const edit=(edits)=>onChange(transact(getLibrary(),edits),edits);
 const defs=[["","—"],...p.definitions.map(d=>[d.id,qualifiedName(p,d.id)])];
 const owners=[["","(root)"],...p.packages.map(d=>[d.id,qualifiedName(p,d.id)]),...defs.slice(1)];
 const create=node("form");create.append(node("h3","Create classifier"));
 const kind=select(create,"Kind",KINDS.map(k=>[k,k]),"block");
 const name=input(create,"Name");name.required=true;
 const owner=select(create,"Namespace",owners,"");
 submit(create,"Create",()=>run(()=>{const id=makeId(getLibrary(),"definition");edit([{op:"create",collection:"definitions",id,record:{id,kind:kind.value,name:name.value.trim(),ownerId:owner.value||null}}]);onSelect?.(id)}));root.append(create);
 const picker=node("div");const selected=select(picker,"Selected classifier",defs,definitionId??"");selected.addEventListener("change",()=>onSelect?.(selected.value||null));root.append(picker);
 const d=p.definitions.find(x=>x.id===definitionId);
 if(d){
 const form=node("form");form.append(node("h3","Edit "+d.kind));
 const n=input(form,"Name",d.name);n.required=true;const own=select(form,"Namespace",owners.filter(([id])=>id!==d.id),d.ownerId??"");
 const abs=check(form,"Abstract",d.abstract);const visibility=select(form,"Visibility",["","public","private","protected","package"].map(x=>[x,x||"—"]),d.visibility??"");
 const stereo=input(form,"Stereotypes (comma-separated)",(d.stereotypes??[]).join(", "));
 const tags=area(form,"Tagged values (JSON object)",JSON.stringify(d.tags??{},null,2));
 const refs={};
 const ref=(key,label,filter)=>{refs[key]=select(form,label,defs.filter(([id])=>!id||filter(p.definitions.find(x=>x.id===id))),d[key]??"")};
 if(d.kind==="valueType"){ref("baseTypeId","Base type",x=>["valueType","dataType","primitiveType","enumeration"].includes(x.kind));ref("unitId","Unit",x=>x.kind==="unit")}
 if(["valueType","unit"].includes(d.kind))ref("quantityKindId","Quantity kind",x=>x.kind==="quantityKind");
 if(d.kind==="instanceSpecification")ref("classifierId","Classifier",x=>x.id!==d.id);
 const symbol=d.kind==="unit"?input(form,"Symbol",d.symbol??""):null;
 const expressions=d.kind==="constraintBlock"?area(form,"Expressions (one per line)",(d.expressions??[]).join("\n")):null;
 if(d.legacyText!==undefined){const legacy=area(form,"Original unresolved V1 text",d.legacyText);legacy.readOnly=true}
 submit(form,"Save declaration",()=>run(()=>{const t=JSON.parse(tags.value);if(!t||Array.isArray(t)||typeof t!=="object")throw Error("Tags must be a JSON object");const patch={name:n.value.trim(),ownerId:own.value||null,abstract:abs.checked,visibility:visibility.value||null,stereotypes:stereo.value.split(",").map(s=>s.trim()).filter(Boolean),tags:t};for(const [k,e] of Object.entries(refs))patch[k]=e.value||null;if(symbol)patch.symbol=symbol.value;if(expressions)patch.expressions=expressions.value.split(/\r?\n/).filter(Boolean);edit([{op:"update",collection:"definitions",id:d.id,patch}])}));
 root.append(form);
 const primaryKind=specialKinds[d.kind];
 for(const featureKind of [primaryKind,...(d.kind==="associationBlock"?["connectorProperty"]:[])].filter(Boolean)){
 const orderField=featureKind==="connectorProperty"?"connectorPropertyIds":listFields[d.kind];
 const section=node("section");section.append(node("h3","Owned "+featureKind+" records"));
 let features=p.features.filter(f=>f.ownerId===d.id&&f.kind===featureKind);
 if(orderField){const order=d[orderField]??[];features.sort((a,b)=>(order.indexOf(a.id)<0?Infinity:order.indexOf(a.id))-(order.indexOf(b.id)<0?Infinity:order.indexOf(b.id)))}
 const featureForm=(f)=>{
 const row=node("form"),fn=input(row,"Name",f?.name??"");fn.required=true;
 const type=featureKind==="literal"?null:select(row,"Type",defs,f?.typeId??"");
 const slot=featureKind==="slot"?select(row,"Defining feature",[["","—"],...p.features.filter(x=>x.ownerId===d.classifierId).map(x=>[x.id,x.name])],f?.definingFeatureId??""):null;
 const val=featureKind==="slot"?input(row,"Value",f?.defaultValue??""):null;
 const links=(p.ibdContexts??[]).flatMap(c=>(c.connectors??[]).map(link=>[JSON.stringify([c.id,link.id]),c.id+" / "+link.id]));
 const connector=featureKind==="connectorProperty"?select(row,"Structural connector",[["","—"],...links],f?.connectorId?JSON.stringify([f.ibdContextId,f.connectorId]):""):null;
 submit(row,f?"Save feature":"Add feature",()=>run(()=>{const id=f?.id??makeId(getLibrary(),"feature"),patch={name:fn.value.trim(),...(type?{typeId:type.value||null}:{}),...(slot?{definingFeatureId:slot.value||null}:{}),...(val?{defaultValue:val.value}:{}),...(connector?(()=>{const [ibdContextId,connectorId]=connector.value?JSON.parse(connector.value):[null,null];return {ibdContextId,connectorId}})():{})};const edits=f?[{op:"update",collection:"features",id,patch}]:[{op:"create",collection:"features",id,record:{id,ownerId:d.id,kind:featureKind,...patch}}];if(!f&&orderField)edits.push({op:"update",collection:"definitions",id:d.id,patch:{[orderField]:[...(d[orderField]??[]),id]}});edit(edits)}));
 if(f){row.append(button("Remove",()=>run(()=>{const edits=[{op:"delete",collection:"features",id:f.id}];if(orderField)edits.push({op:"update",collection:"definitions",id:d.id,patch:{[orderField]:(d[orderField]??[]).filter(id=>id!==f.id)}});edit(edits)})));
 if(orderField){for(const delta of [-1,1])row.append(button(delta<0?"Up":"Down",()=>run(()=>{const ids=[...(d[orderField]??[])];const i=ids.indexOf(f.id),j=i+delta;if(i<0||j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];edit([{op:"update",collection:"definitions",id:d.id,patch:{[orderField]:ids}}])})))}}
 return row;
 };
 for(const f of features)section.append(featureForm(f));section.append(featureForm(null));root.append(section);
 }
 }
 const v=p.views.find(x=>x.id===viewId);
 if(v){const form=node("form");form.append(node("h3","Diagram frame / generation scope"));const name=input(form,"View name",v.name);name.required=true;
 const scope=select(form,"Scope",["all","package","block","definitions"].map(x=>[x,x]),v.scope.kind);
 const pkg=select(form,"Package",[["","—"],...p.packages.map(x=>[x.id,qualifiedName(p,x.id)])],v.scope.id??"");
 const block=select(form,"Block",defs.filter(([id])=>!id||p.definitions.find(x=>x.id===id).kind==="block"),v.scope.id??"");
 const ids=node("select");ids.multiple=true;for(const [id,title] of defs.slice(1)){const o=node("option",title);o.value=id;o.selected=(v.scope.ids??[]).includes(id);ids.append(o)}field(form,"Definitions (multiple)",ids);
 submit(form,"Regenerate scope",()=>run(()=>{const s=scope.value==="all"?{kind:"all"}:scope.value==="package"?{kind:"package",id:pkg.value}:scope.value==="block"?{kind:"block",id:block.value}:{kind:"definitions",ids:[...ids.selectedOptions].map(o=>o.value)};scopeIds(getLibrary(),s);edit([{op:"update",collection:"views",id:v.id,patch:{name:name.value.trim(),scope:s}}])}));root.append(form);}
 return ()=>root.replaceChildren();
}
