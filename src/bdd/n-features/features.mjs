// Isolated N group adapter prototype; not an authoritative application library.
const kinds=["value","part","reference","boundReference","operation","parameter","reception","constraint","behavior","port","flow"], typed=["value","part","reference","boundReference","parameter","port","flow"];
function assert(ok,msg){if(!ok)throw Error(msg)}

function clone(x){return JSON.parse(JSON.stringify(x))}

function ancestors(s,id,path=[]){assert(!path.includes(id),"Inheritance cycle");return [...new Set((s.definitions.find(d=>d.id===id)?.baseIds??[]).flatMap(b=>[b,...ancestors(s,b,[...path,id])]))]}

function validate(s){
 const ids=new Set(), defs=new Map(s.definitions.map(d=>[d.id,d])), fs=new Map(s.features.map(f=>[f.id,f]));
 for(const r of [...s.definitions,...s.features,...s.uses]){assert(typeof r.id==="string"&&r.id.trim()&&!ids.has(r.id),"Invalid or duplicate ID");ids.add(r.id)}
 const ref=(id,m)=>assert(m.has(id),"Unknown reference "+id);
 const bounds=b=>assert(Number.isInteger(b?.lower)&&b.lower>=0&&(b.upper==="*"||Number.isInteger(b.upper)&&b.upper>=b.lower),"Invalid bounds");
 for(const d of s.definitions){assert(d.name?.trim(),"Missing definition name");if(d.ownerId)ref(d.ownerId,defs);for(const b of d.baseIds??[])ref(b,defs);ancestors(s,d.id)}
 for(const f of s.features){
  assert(kinds.includes(f.kind)&&typeof f.name==="string"&&(f.name.trim()||["part","reference","boundReference"].includes(f.kind)),"Invalid feature");
  assert(["declared","proposed"].includes(f.state??"declared"),"Invalid state");
  if(f.state==="proposed")assert(f.sourceIds?.length,"Proposal needs source");
  if(f.kind==="parameter"){assert(fs.get(f.ownerId)?.kind==="operation","Parameter owner");assert(["in","out","inout","return"].includes(f.direction)&&Number.isInteger(f.order)&&f.order>=0,"Parameter order/direction")}
  else if(["port","flow"].includes(f.kind)&&fs.has(f.ownerId))assert(fs.get(f.ownerId).kind==="port","Nested owner must be port");
  else ref(f.ownerId,defs);
  let p=f.ownerId,seen=new Set([f.id]);while(fs.has(p)){assert(!seen.has(p),"Ownership cycle");seen.add(p);p=fs.get(p).ownerId}
  if(typed.includes(f.kind)){ref(f.typeId,defs);bounds(f.bounds)}
  if(f.kind==="boundReference"){assert(f.path?.length,"Missing bound path");let owner=f.ownerId;for(const id of f.path){const p=fs.get(id);assert(p&&p.id!==f.id&&p.ownerId===owner&&["part","reference"].includes(p.kind),"Invalid path");owner=p.typeId}bounds(f.pathBounds)}
  if(f.localTypeId){ref(f.localTypeId,defs);assert(ancestors(s,f.localTypeId).includes(f.typeId),"Invalid specialization")}
  for(const id of [...(f.subsetIds??[]),...(f.redefinedIds??[])])assert(id!==f.id&&fs.get(id)?.kind===f.kind,"Invalid feature reference");
  if(f.kind==="reception")assert(defs.get(f.signalId)?.kind==="signal","Expected signal");
  if(f.kind==="constraint"){assert(typeof f.expression==="string","Expected expression");if(f.typeId)ref(f.typeId,defs)}
  // Process Library IDs may be unresolved when opening standalone BDD files.
  if(f.kind==="behavior"){assert(typeof f.behaviorId==="string"&&f.behaviorId.trim(),"Expected behavior ID");assert(["classifier","owned"].includes(f.behaviorRole),"Invalid behavior role")}
  if(f.kind==="port"){assert(["ordinary","proxy","full"].includes(f.portKind),"Invalid port kind");if(f.portKind==="proxy")assert(defs.get(f.typeId).kind==="interfaceBlock","Proxy requires interface block")}
  if(f.kind==="flow")assert(["in","out","inout"].includes(f.direction),"Invalid flow direction");
  if(f.featureDirection)assert(["provided","required","combined"].includes(f.featureDirection),"Invalid feature direction");
 }
 for(const o of s.features.filter(f=>f.kind==="operation")){const ps=parameters(s,o.id);assert(new Set(ps.map(p=>p.order)).size===ps.length&&ps.filter(p=>p.direction==="return").length<=1,"Invalid formal parameter order/result")}
 for(const u of s.uses){ref(u.receiverTypeId,defs);const op=fs.get(u.operationId);assert(op?.kind==="operation"&&op.state!=="proposed"&&[u.receiverTypeId,...ancestors(s,u.receiverTypeId)].includes(op.ownerId),"Invalid operation binding");if(u.roleId){const p=fs.get(u.roleId),type=p?.localTypeId??p?.typeId;assert(p&&["part","reference","boundReference"].includes(p.kind)&&[type,...ancestors(s,type)].includes(u.receiverTypeId),"Invalid receiver role")}}
 return s
}

function parameters(s,id){return s.features.filter(f=>f.kind==="parameter"&&f.ownerId===id).sort((a,b)=>a.order-b.order)}

function change(s,a){const n=clone(s),f=n.features.find(f=>f.id===a.id);
 if(a.type==="create")n.features.push(clone(a.record));
 else if(a.type==="update"){assert(f,"Unknown feature");assert(!["id","kind","ownerId"].some(k=>k in a.patch),"Immutable identity");Object.assign(f,clone(a.patch))}
 else if(a.type==="delete"){assert(f,"Unknown feature");n.features=n.features.filter(f=>f.id!==a.id)}
 else if(a.type==="renameDefinition"){const d=n.definitions.find(d=>d.id===a.id);assert(d,"Unknown definition");d.name=a.name}
 else if(a.type==="bindUse"){n.uses=n.uses.filter(u=>u.id!==a.record.id);n.uses.push(clone(a.record))}
 else if(a.type==="reorder"){const ps=parameters(n,a.id);assert(a.ids.length===ps.length&&new Set(a.ids).size===ps.length&&ps.every(p=>a.ids.includes(p.id)),"Invalid permutation");for(const p of ps)p.order=a.ids.indexOf(p.id)}
 else throw Error("Unknown action");return validate(n)}

function effective(s,id,inherited=true){const own=s.features.filter(f=>f.ownerId===id&&f.kind!=="parameter"),others=inherited?s.features.filter(f=>ancestors(s,id).includes(f.ownerId)&&f.state!=="proposed"):[], suppressed=new Set([...own,...others].flatMap(f=>f.redefinedIds??[]));return [...own,...others.filter(f=>!suppressed.has(f.id))].map(f=>({...f,origin:f.ownerId===id?f.state??"declared":"inherited"}))}

function flip(d){return {in:"out",out:"in",provided:"required",required:"provided"}[d]??d}

function label(s,f,conjugated=false){
 const name=id=>s.definitions.find(d=>d.id===id)?.name??id, mult=b=>b?`[${b.lower}..${b.upper}]`:"", dir=d=>conjugated?flip(d):d;
 let t=f.name+(f.typeId?`: ${name(f.localTypeId??f.typeId)}${mult(f.bounds)}`:"")+(f.defaultValue==null?"":` = ${f.defaultValue}`);
 if(f.kind==="operation"){const ps=parameters(s,f.id),r=ps.find(p=>p.direction==="return");t=f.name+"("+ps.filter(p=>p.direction!=="return").map(p=>p.direction+" "+label(s,p)).join(", ")+")"+(r?": "+name(r.typeId)+mult(r.bounds):"")}
 if(f.kind==="port")t=`«${f.portKind}» ${f.name}: ${f.conjugated?"~":""}${name(f.typeId)}${mult(f.bounds)}`;
 if(f.kind==="flow")t=dir(f.direction)+" "+t;
 if(f.kind==="reception")t+=" «signal» "+name(f.signalId);
 if(f.kind==="constraint")t+=" {"+f.expression+"}"+(f.note?" [note: "+f.note+"]":"");
 if(f.kind==="behavior")t+=" («"+f.behaviorRole+"» "+(s.behaviorNames?.get(f.behaviorId)??name(f.behaviorId))+")";
 if(f.kind==="boundReference")t+=" {bound "+f.path.map(id=>s.features.find(p=>p.id===id)?.name).join(".")+mult(f.pathBounds)+"}";
 const mods=[...(f.modifiers??[]),...(f.subsetIds??[]).map(id=>"subsets "+id),...(f.redefinedIds??[]).map(id=>"redefines "+id)];if(f.localTypeId)mods.push("base "+name(f.typeId));
 return [f.visibility,dir(f.featureDirection),t+(mods.length?" {"+mods.join(", ")+"}":"")].filter(Boolean).join(" ")
}

function compartments(s,id,view={}){const group={value:"values",part:"parts",reference:"references",boundReference:"references",operation:"operations",reception:"receptions",constraint:"constraints",behavior:"behaviors",port:"ports",flow:"flow properties"};const rows=effective(s,id,view.inherited!==false).map(f=>({id:f.id,group:group[f.kind],text:label(s,f),origin:f.origin}));for(const d of s.definitions.filter(d=>d.ownerId===id))rows.push({id:d.id,group:"structure",text:d.name,origin:"declared"});return [...new Set([...(view.order??[]),...Object.values(group),"structure"])].filter(g=>!(view.hidden??[]).includes(g)).map(g=>({name:g,rows:rows.filter(r=>r.group===g)})).filter(g=>g.rows.length)}

function portContract(s,id){const p=s.features.find(f=>f.id===id&&f.kind==="port");assert(p,"Unknown port");return [...effective(s,p.typeId),...s.features.filter(f=>f.ownerId===id)].map(f=>({id:f.id,text:label(s,f,!!p.conjugated),direction:p.conjugated?flip(f.direction??f.featureDirection):f.direction??f.featureDirection}))}

function occurrence(s,roleId,portId){const r=s.features.find(f=>f.id===roleId&&f.kind==="part"),p=s.features.find(f=>f.id===portId&&f.kind==="port");assert(r&&p&&effective(s,r.localTypeId??r.typeId).some(f=>f.id===portId),"Invalid occurrence");return {key:JSON.stringify([roleId,portId]),label:r.name+"."+p.name,typeLabel:s.definitions.find(d=>d.id===r.typeId).name}}

function save(s){return JSON.stringify(validate(s),null,2)}

function load(t){return validate(JSON.parse(t))}
export {kinds,typed,validate,parameters,change,effective,label,compartments,portContract,occurrence,save,load};
