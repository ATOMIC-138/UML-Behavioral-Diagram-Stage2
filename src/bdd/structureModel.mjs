// M group: authoritative record model, independent of React and geometry.
const KINDS = ["block","valueType","unit","quantityKind","enumeration","signal","dataType","primitiveType","constraintBlock","associationBlock","instanceSpecification","interfaceBlock","interface","actor"];
// A role may be unnamed (shown as ": Type"); every other feature needs a name.
const UNNAMED_KINDS=["part","reference","boundReference"];
function copy(x){return JSON.parse(JSON.stringify(x))}

function fail(message){throw new Error(message)}

function index(items){const m=new Map();for(const x of items){if(typeof x.id!=="string"||!x.id.trim()||m.has(x.id))fail("Invalid or duplicate ID: "+x.id);m.set(x.id,x)}return m}

function newLibrary(){return {format:"block-definition-diagram",version:2,packages:[],definitions:[],features:[],relationships:[],views:[]}}

function validate(p){
 if(!p||p.format!=="block-definition-diagram"||p.version!==2)fail("Unsupported library");
 for(const k of ["packages","definitions","features","relationships","views"])if(!Array.isArray(p[k]))fail("Missing "+k);
 index([...p.packages,...p.definitions,...p.features,...p.relationships,...p.views]);
 const ns=index(p.packages),ds=index(p.definitions),fs=index(p.features),rs=index(p.relationships);
 const requireRef=(m,id,label)=>{if(id!=null&&!m.has(id))fail("Invalid "+label+": "+id)};
 for(const n of p.packages){if(typeof n.name!=="string"||!n.name.trim())fail("Invalid package name");requireRef(ns,n.ownerId,"package owner");}
 for(const d of p.definitions){
 if(!KINDS.includes(d.kind)||typeof d.name!=="string"||!d.name.trim())fail("Invalid definition "+d.id);
 if(d.ownerId!=null&&!ns.has(d.ownerId)&&!ds.has(d.ownerId))fail("Invalid namespace");
 for(const k of ["baseTypeId","unitId","quantityKindId","classifierId"])requireRef(ds,d[k],k);
 for(const k of ["literalIds","parameterIds","slotIds","participantIds","connectorPropertyIds"])for(const id of d[k]??[]){requireRef(fs,id,k);if(fs.get(id).ownerId!==d.id)fail("Wrong feature owner "+id)}
 if(d.unitId!=null&&ds.get(d.unitId).kind!=="unit")fail("Expected unit");
 if(d.quantityKindId!=null&&ds.get(d.quantityKindId).kind!=="quantityKind")fail("Expected quantity kind");
 if(d.abstract!=null&&typeof d.abstract!=="boolean")fail("Invalid abstract flag");
 if(d.stereotypes!=null&&(!Array.isArray(d.stereotypes)||d.stereotypes.some(s=>typeof s!=="string")))fail("Invalid stereotypes");
 }
 for(const f of p.features){
 if(!ds.has(f.ownerId)){
 const parent=fs.get(f.ownerId);
 if(!(f.kind==="parameter"&&parent?.kind==="operation")&&!((["port","flow","proxyPort","fullPort","ordinaryPort"].includes(f.kind))&&["port","proxyPort","fullPort","ordinaryPort"].includes(parent?.kind)))fail("Missing or invalid feature owner "+f.id);
 const seen=new Set([f.id]);let owner=f.ownerId;while(fs.has(owner)){if(seen.has(owner))fail("Feature ownership cycle");seen.add(owner);owner=fs.get(owner).ownerId}if(!ds.has(owner))fail("Missing root feature owner");
 }
 if(typeof f.name!=="string"||(!f.name.trim()&&!UNNAMED_KINDS.includes(f.kind))||typeof f.kind!=="string")fail("Invalid feature "+f.id);
 requireRef(ds,f.typeId,"feature type");requireRef(fs,f.redefinesId,"redefinition");for(const id of f.redefinedIds??[])requireRef(fs,id,"redefinition");requireRef(fs,f.definingFeatureId,"slot feature");requireRef(fs,f.defaultLiteralId,"default literal");
 if(f.defaultLiteralId!=null&&(fs.get(f.defaultLiteralId).kind!=="literal"||fs.get(f.defaultLiteralId).ownerId!==f.typeId))fail("Default literal does not belong to type");
 }
 for(const r of p.relationships){if(!ds.has(r.sourceId)||!ds.has(r.targetId)||typeof r.kind!=="string")fail("Invalid relationship "+r.id);for(const end of r.ends??[]){requireRef(ds,end.typeId,"end type");requireRef(fs,end.propertyId,"end property");}}
 for(const v of p.views){if(typeof v.name!=="string"||!v.name.trim())fail("Invalid view");scopeIds(p,v.scope);for(const [id,pos] of Object.entries(v.geometry??{})){requireRef(ds,id,"geometry definition");if(!Number.isFinite(pos.x)||!Number.isFinite(pos.y))fail("Invalid geometry");}}
 for(const x of [...p.packages,...p.definitions])qualifiedName(p,x.id);
 for(const d of p.definitions)inheritedFeatures(p,d.id);
 return p;
}

function qualifiedName(p,id){const all=index([...p.packages,...p.definitions]);const names=[],seen=new Set();while(id!=null){if(seen.has(id))fail("Namespace cycle");seen.add(id);const x=all.get(id);if(!x)fail("Missing namespace "+id);names.unshift(x.name);id=x.ownerId}return names.join("::")}

function inheritedFeatures(p,id){
 const ds=index(p.definitions);if(!ds.has(id))fail("Unknown definition "+id);
 const visiting=new Set(),memo=new Map();
 function resolve(current){
 if(visiting.has(current))fail("Generalization cycle");if(memo.has(current))return memo.get(current);
 visiting.add(current);const result=new Map();
 for(const r of p.relationships.filter(r=>r.kind==="generalization"&&r.sourceId===current)){if(!ds.has(r.targetId))fail("Missing parent");for(const f of resolve(r.targetId))result.set(f.id,f)}
 const own=p.features.filter(f=>f.ownerId===current);
 for(const f of own){for(const id of new Set([...(f.redefinedIds??[]),...(f.redefinesId?[f.redefinesId]:[])])){if(!result.has(id))fail("Redefinition must reference an inherited feature");result.delete(id)}}
 for(const f of own)result.set(f.id,f);
 visiting.delete(current);const rows=[...result.values()];memo.set(current,rows);return rows;
 }
 return resolve(id).map(f=>({...copy(f),inherited:f.ownerId!==id}));
}

function scopeIds(p,scope){
 if(!scope||typeof scope.kind!=="string")fail("Missing scope");
 const ds=index(p.definitions),ns=index(p.packages);let ids;
 if(scope.kind==="all")ids=p.definitions.map(d=>d.id);
 else if(scope.kind==="definitions"){if(!Array.isArray(scope.ids))fail("Missing definition selection");ids=scope.ids;}
 else if(scope.kind==="block"){ids=[scope.id];if(ds.get(scope.id)?.kind!=="block")fail("Expected block scope")}
 else if(scope.kind==="package"){if(!ns.has(scope.id))fail("Unknown package");const owners=index([...p.packages,...p.definitions]);ids=p.definitions.filter(d=>{let id=d.ownerId;const seen=new Set();while(id!=null&&!seen.has(id)){if(id===scope.id)return true;seen.add(id);id=owners.get(id)?.ownerId}return false}).map(d=>d.id)}
 else fail("Unknown scope "+scope.kind);
 for(const id of ids)if(!ds.has(id))fail("Unknown scoped definition "+id);return [...new Set(ids)];
}

function featureText(p,f){const t=p.definitions.find(d=>d.id===f.typeId);const literal=p.features.find(x=>x.id===f.defaultLiteralId);const bounds=f.lower!=null||f.upper!=null?" ["+(f.lower??1)+".."+(f.upper??1)+"]":"";return f.name+(t?": "+t.name:"")+bounds+(literal?" = "+literal.name:f.defaultValue!=null?" = "+String(f.defaultValue):"")}

function generateBDD(p,viewId){
 validate(p);const v=p.views.find(x=>x.id===viewId);if(!v)fail("Unknown view");
 const initial=scopeIds(p,v.scope);const chosen=new Set(initial);
 // A block scope includes explicitly related type definitions, not inferred associations.
 if(v.scope.kind==="block"){for(const f of inheritedFeatures(p,v.scope.id))if(f.typeId)chosen.add(f.typeId);for(const r of p.relationships)if(r.sourceId===v.scope.id||r.targetId===v.scope.id){chosen.add(r.sourceId);chosen.add(r.targetId)}}
 const defs=p.definitions.filter(d=>chosen.has(d.id)&&!(v.hiddenIds??[]).includes(d.id));
 const visible=new Set(defs.map(d=>d.id));
 const nodes=defs.map((d,i)=>{const features=inheritedFeatures(p,d.id);const ordered=[...(d.literalIds??[]),...(d.parameterIds??[]),...(d.slotIds??[]),...(d.participantIds??[])];features.sort((a,b)=>(ordered.includes(a.id)?ordered.indexOf(a.id):ordered.length)-(ordered.includes(b.id)?ordered.indexOf(b.id):ordered.length));const pos=v.geometry?.[d.id]??{x:40+(i%3)*300,y:60+Math.floor(i/3)*220};return {id:d.id,definitionId:d.id,name:d.name,kind:d.kind,abstract:!!d.abstract,stereotypes:[d.kind,...(d.stereotypes??[])],tags:copy(d.tags??{}),qualifiedName:qualifiedName(p,d.id),classifier:copy(d),features:features.map(f=>({...f,text:featureText(p,f)})),legacyText:d.legacyText??"",x:pos.x,y:pos.y}});
 const links=p.relationships.filter(r=>visible.has(r.sourceId)&&visible.has(r.targetId)).map(r=>({...copy(r),source:r.sourceId,target:r.targetId,label:r.label??(r.ends??[]).map(e=>{const f=p.features.find(f=>f.id===e.propertyId);return f?featureText(p,f):e.role??""}).filter(Boolean).join(" / ")}));
 const context=v.scope.kind==="all"?"model":v.scope.kind==="definitions"?"selection":v.scope.kind;
 const subject=v.scope.id?qualifiedName(p,v.scope.id):v.name;
 return {viewId:v.id,frame:"bdd ["+context+"] "+subject+" ["+v.name+"]",nodes,links};
}

function transact(p,edits){validate(p);const next=copy(p);for(const e of edits){if(!["packages","definitions","features","relationships","views"].includes(e.collection))fail("Unknown collection");const list=next[e.collection],i=list.findIndex(x=>x.id===e.id);
 if(e.op==="create"){if(i>=0||e.record?.id!==e.id)fail("Invalid create");list.push(copy(e.record))}
 else if(e.op==="update"){if(i<0||("id" in e.patch&&e.patch.id!==e.id))fail("Cannot change identity");list[i]={...list[i],...copy(e.patch),id:e.id}}
 else if(e.op==="delete"){if(i<0)fail("Unknown record");list.splice(i,1)}
 else fail("Unknown operation");
 }validate(next);return next}

function newHistory(p){validate(p);return {present:copy(p),past:[],future:[]}}

function apply(history,edits){return {present:transact(history.present,edits),past:[...history.past,history.present],future:[]}}

function undo(h){return h.past.length?{present:h.past.at(-1),past:h.past.slice(0,-1),future:[h.present,...h.future]}:h}

function redo(h){return h.future.length?{present:h.future[0],past:[...h.past,h.present],future:h.future.slice(1)}:h}

function migrateV1(v){
 if(!v||v.format!=="block-definition-diagram"||v.version!==1||!Array.isArray(v.blocks)||!Array.isArray(v.relationships))fail("Invalid V1");
 const p=newLibrary(),used=new Set([...v.blocks,...v.relationships].map(x=>x.id));let viewId="legacy-view";while(used.has(viewId))viewId+="-1";
 for(const b of v.blocks){if(typeof b.values!=="string"||typeof b.name!=="string"||!Number.isFinite(b.x)||!Number.isFinite(b.y))fail("Invalid legacy block");p.definitions.push({id:b.id,kind:"block",name:b.name.trim()||"Block",legacyText:b.values,legacyRecord:copy(b)})}
 for(const r of v.relationships){if(!["association","composition","generalization","dependency"].includes(r.kind)||typeof r.label!=="string")fail("Invalid legacy relationship");p.relationships.push({id:r.id,kind:r.kind,sourceId:r.source,targetId:r.target,label:r.label,legacyRecord:copy(r)})}
 p.views.push({id:viewId,name:"Imported BDD",scope:{kind:"all"},geometry:Object.fromEntries(v.blocks.map(b=>[b.id,{x:b.x,y:b.y}]))});p.legacyDocument=copy(v);return validate(p)
}

function readLibrary(text){const p=JSON.parse(text);return p?.version===1?migrateV1(p):validate(p)}

function writeLibrary(p){return JSON.stringify(validate(p),null,2)}

function projectLegacyDrawing(p,viewId){const v=generateBDD(p,viewId);const kinds=["association","composition","generalization","dependency"];return {format:"block-definition-diagram",version:1,blocks:v.nodes.map(n=>({id:n.id,name:n.name,values:[n.legacyText,...n.features.map(f=>f.text)].filter(Boolean).join("\n"),x:n.x,y:n.y})),relationships:v.links.filter(r=>kinds.includes(r.kind)).map(r=>({id:r.id,kind:r.kind,source:r.source,target:r.target,label:r.label}))}}
export { KINDS, newLibrary, validate, qualifiedName, inheritedFeatures, scopeIds, featureText, generateBDD, transact, newHistory, apply, undo, redo, migrateV1, readLibrary, writeLibrary, projectLegacyDrawing };
