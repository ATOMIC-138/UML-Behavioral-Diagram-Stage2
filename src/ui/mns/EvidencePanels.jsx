import React,{useState} from 'react';
import * as B from '../../bdd/integration.mjs';
import {effective,label} from '../../bdd/n-features/features.mjs';
const newId=p=>p+'-'+crypto.randomUUID();
export function LegacyBindingPanel({lib,ownerId,update}){
 const rows=B.unresolvedLegacyLines(lib,ownerId);
 const bindings=(lib.legacyBindings??[]).filter(e=>e.ownerId===ownerId);
 const [line,setLine]=useState(''),[name,setName]=useState(''),[typeId,setType]=useState(''),[error,setError]=useState('');
 if(!rows.length&&!bindings.length)return null;
 const guard=fn=>{try{fn();setError('')}catch(e){setError(e.message)}};
 return <section aria-label="Legacy value binding"><h3>Resolve legacy value text</h3>
 <p>Original text is retained. Select a line and explicitly choose its declaration and type.</p>
 <form onSubmit={e=>{e.preventDefault();guard(()=>{update(p=>B.bindLegacyValue(p,{ownerId,line:Number(line),featureId:newId('legacy-value'),name:name.trim(),typeId}));setLine('');setName('')})}}>
 <label>Legacy line<select required value={line} onChange={e=>{setLine(e.target.value);const row=rows.find(r=>String(r.line)===e.target.value);setName(row?.text.split(':')[0].trim()??'')}}><option value="">Select unresolved line</option>{rows.map(r=><option key={r.line} value={r.line}>{r.text}</option>)}</select></label>
 <label>Value name<input required value={name} onChange={e=>setName(e.target.value)}/></label>
 <label>Value type<select required value={typeId} onChange={e=>setType(e.target.value)}><option value="">Select type</option>{lib.definitions.map(d=><option key={d.id} value={d.id}>{d.name} ({d.id})</option>)}</select></label>
 <button type="submit">Bind legacy value</button></form>
 {bindings.map(e=><div key={e.line}>{e.original} → {lib.features.find(f=>f.id===e.featureId)?.name}<button onClick={()=>guard(()=>update(p=>B.unbindLegacyValue(p,ownerId,e.line)))}>Undo binding</button></div>)}
 {error&&<p role="alert">{error}</p>}</section>
}
export function InteractionBindingPanel({lib,readEvidence,update}){
 const [sources,setSources]=useState([]),[sourceKey,setSource]=useState(''),[receiver,setReceiver]=useState(''),[role,setRole]=useState(''),[op,setOp]=useState(''),[error,setError]=useState('');
 const key=s=>JSON.stringify([s.workspace,s.interactionId]),source=sources.find(s=>key(s)===sourceKey);
 const n=B.projectN(lib),ops=receiver?effective(n,receiver).filter(f=>f.kind==='operation'&&f.state!=='proposed'):[];
 const guard=fn=>{try{fn();setError('')}catch(e){setError(e.message)}};
 return <section aria-label="Interaction bindings"><h3>Interaction evidence and explicit operation binding</h3>
 <button onClick={()=>guard(()=>{setSources(readEvidence?.()??[]);setSource('')})}>Refresh interaction evidence</button>
 <label>Source interaction<select value={sourceKey} onChange={e=>setSource(e.target.value)}><option value="">Select source</option>{sources.map(s=><option key={key(s)} value={key(s)}>{s.workspace}: {s.interactionId} · {s.name}</option>)}</select></label>
 {!sources.length&&<p>No loaded process-algebra interaction context. Load one in an existing diagram, then refresh.</p>}
 {source&&<pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(source,null,2)}</pre>}
 <label>Receiver classifier<select value={receiver} onChange={e=>{setReceiver(e.target.value);setRole('');setOp('')}}><option value="">Select classifier</option>{lib.definitions.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
 <label>Receiver role (optional)<select value={role} onChange={e=>setRole(e.target.value)}><option value="">None</option>{lib.features.filter(f=>['part','reference','boundReference'].includes(f.kind)).map(f=><option key={f.id} value={f.id}>{f.name} ({f.id})</option>)}</select></label>
 <label>Operation overload<select value={op} onChange={e=>setOp(e.target.value)}><option value="">Select operation</option>{ops.map(f=><option key={f.id} value={f.id}>{label(n,f)} ({f.id})</option>)}</select></label>
 <button disabled={!source||!receiver||!op} onClick={()=>guard(()=>update(p=>B.bindInteraction(p,source,{id:newId('use'),receiverTypeId:receiver,roleId:role,operationId:op})))}>Bind selected interaction</button>
 <button disabled={!source?.operation||!receiver} onClick={()=>guard(()=>update(p=>B.proposeOperation(p,source,{id:newId('proposal'),ownerId:receiver,name:source.operation})))}>Propose operation</button>
 {(lib.uses??[]).map(u=><div key={u.id}>{u.source?.interactionId??u.id} → {u.operationId}<button onClick={()=>guard(()=>update(p=>B.removeInteractionBinding(p,u.id)))}>Remove binding</button></div>)}
 {error&&<p role="alert">{error}</p>}</section>
}
