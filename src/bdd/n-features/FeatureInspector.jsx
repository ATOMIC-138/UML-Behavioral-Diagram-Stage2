import React,{useId,useState} from "react";
import {kinds,typed,change,effective,parameters,compartments,portContract} from "./features.mjs";
// Controlled component: parent supplies snapshot and persists valid changes through shared adapter.
export function FeatureInspector({store,ownerId,onChange,makeId,onNavigate,onOpenBehavior,processes=[],view={},onViewChange,literalNames={}}){
 const uid=useId();
 const [kind,setKind]=useState("value"),[id,setId]=useState(""),[error,setError]=useState(""),[newName,setNewName]=useState(""),[newType,setNewType]=useState(""),[newPortKind,setNewPortKind]=useState("ordinary");
 const rows=effective(store,ownerId,view.inherited!==false),f=store.features.find(f=>f.id===id);
 const owned=f&&(()=>{let p=f.ownerId;const seen=new Set();while(!seen.has(p)){if(p===ownerId)return true;seen.add(p);const next=store.features.find(x=>x.id===p);if(!next)return false;p=next.ownerId}return false})();
 const commit=a=>{try{onChange(change(store,a));setError("");return true}catch(e){setError(e.message);return false}};
 const edit=patch=>commit({type:"update",id,patch});
 const typeOptions=(k,parent=ownerId,pk="ordinary")=>k==="behavior"?processes:store.definitions.filter(d=>k==="reception"?d.kind==="signal":k==="part"?["block","actor"].includes(d.kind):k==="port"&&pk==="proxy"?d.kind==="interfaceBlock":true);
 const rootTypes=typeOptions(kind,ownerId,newPortKind);
 const typeChoice=rootTypes.some(d=>d.id===newType)?newType:rootTypes[0]?.id??"";
 const needsType=k=>typed.includes(k)||["reception","behavior"].includes(k);
 const add=(k,parent=ownerId)=>{const root=parent===ownerId&&k===kind,pk=root?newPortKind:"ordinary",options=typeOptions(k,parent,pk),d=options.find(d=>root&&d.id===typeChoice)??options[0],r={id:makeId(),name:(root?newName.trim():"")||k,kind:k,ownerId:parent,bounds:{lower:1,upper:1}};
 if(needsType(k)&&!d){setError(k==="behavior"?"Add a definition to the Process Library first.":"Create a compatible classifier before adding this declaration");return}
 if(typed.includes(k))r.typeId=d?.id;
 if(k==="parameter"){r.direction="in";r.order=Math.max(-1,...parameters(store,parent).map(p=>p.order))+1}
 if(k==="port")r.portKind=pk;
 if(k==="flow")r.direction="in";
 if(k==="reception")r.signalId=d?.id;
 if(k==="constraint")r.expression="";
 if(k==="behavior"){r.behaviorId=d?.id;r.behaviorRole="owned"}
 if(k==="boundReference"){const p=store.features.find(p=>p.ownerId===parent&&["part","reference"].includes(p.kind));r.path=p?[p.id]:[];r.typeId=p?.typeId;r.pathBounds={lower:1,upper:1}}
 if(commit({type:"create",record:r})){setId(r.id);if(root)setNewName("")}};
 const tree=(parent)=>store.features.filter(p=>p.ownerId===parent).map(p=><div key={p.id} style={{paddingLeft:12}}><button type="button" onClick={()=>setId(p.id)}>{p.name} · {p.kind}</button>{tree(p.id)}</div>);
 const listField=(title,key)=><label>{title}<select multiple value={f[key]??[]} onChange={e=>edit({[key]:Array.from(e.target.selectedOptions,o=>o.value)})}>{store.features.filter(p=>p.id!==f.id&&p.kind===f.kind).map(p=><option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}</select></label>;
 const field=(title,v,fn)=><label>{title}<input value={v??""} onChange={e=>fn(e.target.value)}/></label>;
 const select=(title,v,opts,fn)=>{const fid=`${uid}-${title.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`;return <div className="mns-field"><label htmlFor={fid}>{title}</label><select id={fid} value={v??""} onChange={e=>fn(e.target.value)}>{opts.map(o=><option key={o}>{o}</option>)}</select></div>;};
 const type=(title,key)=><label>{title}<select value={f[key]??""} onChange={e=>edit({[key]:e.target.value||null,...(key==="typeId"&&f.defaultLiteralId?{defaultLiteralId:null}:{})})}><option value="">—</option>{store.definitions.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select><button type="button" disabled={!f[key]} onClick={()=>onNavigate?.(f[key])}>Go to definition</button></label>;
 const processLabel=process=>`${process.name} (${process.scope || "global"}, ${process.id})`;
 return <section aria-label="Structured feature inspector">
 {select("New declaration",kind,kinds.filter(k=>k!=="parameter"),v=>{setKind(v);setNewType("");setNewName("")})}
 <label>New declaration name<input value={newName} onChange={e=>setNewName(e.target.value)} placeholder={kind}/></label>
 {kind==="port"&&select("New port kind",newPortKind,["ordinary","proxy","full"],v=>{setNewPortKind(v);setNewType("")})}
 {needsType(kind)&&kind!=="boundReference"&&<label>{kind==="behavior"?"New behavior process":"New declaration type"}<select value={typeChoice} onChange={e=>setNewType(e.target.value)}>{rootTypes.map(d=><option key={d.id} value={d.id}>{kind==="behavior"?processLabel(d):d.name}</option>)}</select></label>}
 <button type="button" disabled={needsType(kind)&&!rootTypes.length} onClick={()=>add(kind)}>Add</button>
 {onViewChange&&<div className="mns-compartment-toggles"><label className="mns-check"><input type="checkbox" checked={view.inherited!==false} onChange={e=>onViewChange({...view,inherited:e.target.checked})}/><span>Inherited</span></label>{compartments(store,ownerId,{...view,hidden:[]}).map(c=><label className="mns-check" key={c.name}><input type="checkbox" checked={!(view.hidden??[]).includes(c.name)} onChange={e=>onViewChange({...view,hidden:e.target.checked?(view.hidden??[]).filter(x=>x!==c.name):[...(view.hidden??[]),c.name]})}/><span>{c.name}</span><span className="mns-check-actions">{[-1,1].map(delta=><button type="button" key={delta} aria-label={`${c.name} ${delta<0?"up":"down"}`} onClick={()=>{const order=compartments(store,ownerId,{...view,hidden:[]}).map(x=>x.name),i=order.indexOf(c.name),j=i+delta;if(j>=0&&j<order.length){[order[i],order[j]]=[order[j],order[i]];onViewChange({...view,order})}}}>{delta<0?"↑":"↓"}</button>)}</span></label>)}</div>}
 {rows.map(r=><div key={r.id}><button type="button" onClick={()=>setId(r.id)}>{r.name} · {r.origin} · {r.kind}</button>{tree(r.id)}{r.origin==="inherited"&&["value","reference"].includes(r.kind)&&<button type="button" onClick={()=>{const {origin,...base}=r;const next={...base,id:makeId(),ownerId,redefinedIds:[r.id]};delete next.redefinesId;if(commit({type:"create",record:next}))setId(next.id)}}>Redefine locally</button>}</div>)}
 {f&&<fieldset disabled={!owned}><legend>{f.kind} / {f.id}</legend>
 {field("Name",f.name,name=>edit({name}))}{select("Visibility",f.visibility,["","public","private","protected","package"],visibility=>edit({visibility}))}
 {typed.includes(f.kind)&&<>{type("Type","typeId")}{field("Lower",f.bounds.lower,v=>edit({bounds:{...f.bounds,lower:Number(v)}}))}{field("Upper",f.bounds.upper,v=>edit({bounds:{...f.bounds,upper:v==="*"?v:Number(v)}}))}{field("Default",f.defaultValue,defaultValue=>edit({defaultValue,defaultLiteralId:null}))}{f.kind==="value"&&store.definitions.some(d=>d.id===f.typeId&&d.kind==="enumeration")&&<label>Default literal<select value={f.defaultLiteralId??""} onChange={e=>edit({defaultLiteralId:e.target.value||null,defaultValue:null})}><option value="">—</option>{(store.definitions.find(d=>d.id===f.typeId)?.literalIds??[]).map(id=><option key={id} value={id}>{literalNames[id]??id}</option>)}</select></label>}</>}
 {select("Feature direction",f.featureDirection,["","provided","required","combined"],v=>edit({featureDirection:v||null}))}
 {["part","reference","boundReference","value"].includes(f.kind)&&<>{type("Local specialization","localTypeId")}{["derived","readOnly","ordered","unique","union"].map(m=><label className="mns-check" key={m}><input type="checkbox" checked={(f.modifiers??[]).includes(m)} onChange={e=>edit({modifiers:e.target.checked?[...(f.modifiers??[]),m]:(f.modifiers??[]).filter(x=>x!==m)})}/><span>{m}</span></label>)}</>}
 {["part","reference","boundReference","value"].includes(f.kind)&&<>{listField("Subset properties","subsetIds")}{listField("Redefined properties","redefinedIds")}</>}
 {f.kind==="boundReference"&&<><label>Binding path (role IDs separated by commas)<input key={f.id+":"+f.path.join(",")} defaultValue={f.path.join(",")} onBlur={e=>edit({path:e.target.value.split(",").map(v=>v.trim()).filter(Boolean)})}/></label>{field("Path lower",f.pathBounds.lower,v=>edit({pathBounds:{...f.pathBounds,lower:Number(v)}}))}{field("Path upper",f.pathBounds.upper,v=>edit({pathBounds:{...f.pathBounds,upper:v==="*"?v:Number(v)}}))}</>}
 {f.kind==="operation"&&<button type="button" onClick={()=>add("parameter",f.id)}>Add parameter</button>}
 {["parameter","flow"].includes(f.kind)&&select("Direction",f.direction,f.kind==="parameter"?["in","out","inout","return"]:["in","out","inout"],direction=>edit({direction}))}
 {f.kind==="parameter"&&[-1,1].map(delta=><button type="button" key={delta} onClick={()=>{const ids=parameters(store,f.ownerId).map(p=>p.id),i=ids.indexOf(f.id),j=i+delta;if(j>=0&&j<ids.length){[ids[i],ids[j]]=[ids[j],ids[i]];commit({type:"reorder",id:f.ownerId,ids})}}}>{delta<0?"Move up":"Move down"}</button>)}
 {f.kind==="reception"&&type("Signal","signalId")}
 {f.kind==="constraint"&&<>{field("Expression",f.expression,expression=>edit({expression}))}{field("Note",f.note,note=>edit({note}))}{type("Constraint type","typeId")}</>}
 {f.kind==="behavior"&&<>
   <label htmlFor={`${uid}-behavior-process`}>Behavior process</label>
   <select id={`${uid}-behavior-process`} value={f.behaviorId} onChange={e=>edit({behaviorId:e.target.value})}>
     {!processes.some(process=>process.id===f.behaviorId)&&<option value={f.behaviorId}>{f.behaviorId} (unresolved)</option>}
     {processes.map(process=><option key={process.id} value={process.id}>{processLabel(process)}</option>)}
   </select>
   {select("Role",f.behaviorRole,["classifier","owned"],behaviorRole=>edit({behaviorRole}))}
 </>}
 {f.kind==="port"&&<>{select("Port kind",f.portKind,["ordinary","proxy","full"],portKind=>edit({portKind}))}<label className="mns-check"><input type="checkbox" checked={!!f.conjugated} onChange={e=>edit({conjugated:e.target.checked})}/><span>Conjugated</span></label><button type="button" onClick={()=>add("port",f.id)}>Add subport</button><button type="button" onClick={()=>add("flow",f.id)}>Add flow</button><ul>{portContract(store,f.id).map(r=><li key={r.id}>{r.text}</li>)}</ul></>}
 {f.state==="proposed"&&<button type="button" onClick={()=>edit({state:"declared"})}>Confirm proposal</button>}
 <button type="button" onClick={()=>{if(commit({type:"delete",id}))setId("")}}>Delete declaration</button></fieldset>}
 {f?.kind==="behavior"&&onOpenBehavior&&<div style={{display:"flex",gap:6,marginTop:4,flexWrap:"wrap"}}>
   {[["state-machine","SMD"],["sequence","SD"],["activity","AD"]].map(([target,label])=>
     <button key={target} type="button" onClick={()=>onOpenBehavior(target,f.behaviorId)}>Open {label}</button>)}
 </div>}
 {error&&<p role="alert">{error}</p>}</section>
}
