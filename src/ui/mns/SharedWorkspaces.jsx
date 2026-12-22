import React,{useContext,useState,useRef,useLayoutEffect,useEffect,useCallback,useImperativeHandle} from 'react';
import * as M from '../../bdd/structureModel.mjs';
import * as B from '../../bdd/integration.mjs';
import {mountClassifierInspector} from '../../bdd/classifierInspector.mjs';
import {mountRelationshipEditor} from '../../bdd/s/relationship-editor.mjs';
import {FeatureInspector} from '../../bdd/n-features/FeatureInspector.jsx';
import {BlockDefinitionWorkspace} from '../BlockDefinitionWorkspace';
import {InternalBlockWorkspace} from '../InternalBlockWorkspace';
import {IbdDrawing,internalBlockLayout} from '../../ibd/IbdDrawing';
import {fitViewport,screenToWorld,zoomAt} from '../../editor/geometry';
import station from '../../../fixtures/integration/station.json';
import {LegacyBindingPanel,InteractionBindingPanel} from './EvidencePanels.jsx';
import {StructureContext} from './structureContext';
import './mns.css';
const Context=StructureContext,id=prefix=>prefix+'-'+crypto.randomUUID();
const copy=x=>JSON.parse(JSON.stringify(x));
const byId=(a,id)=>a.find(x=>x.id===id);
function download(name,text,type='application/json'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function empty(){const p=M.newLibrary();p.views.push({id:id('bdd'),name:'Structure BDD',scope:{kind:'all'},geometry:{}});return p}
export function StructureProvider({children,readEvidence,structureRef,onNavigateDiagram}){
 const history=useRef(null),[lib,setLib]=useState(null);
 const sync=h=>{history.current=h;setLib(h?.present??null);return h?.present??null};
 const load=p=>sync(M.newHistory(B.validateIntegrated(p)));
 const commit=next=>{B.validateIntegrated(next);const h=history.current;return sync(h?{present:next,past:[...h.past,h.present],future:[]}:M.newHistory(next))};
 const update=fn=>commit(fn(history.current.present));
 useImperativeHandle(structureRef,()=>({
  exportStructureSnapshot(){return history.current?.present?JSON.parse(B.write(history.current.present)):null},
  prepareStructureSnapshot(snapshot){
   if(!snapshot)return ()=>sync(null);
   const next=B.read(JSON.stringify(snapshot));
   return ()=>load(next);
  }
 }));
 const state={lib,load,commit,update,readEvidence,navigateToDiagram:onNavigateDiagram,clear:()=>sync(null),current:()=>history.current?.present,undo:()=>sync(M.undo(history.current)),redo:()=>sync(M.redo(history.current)),canUndo:()=>!!history.current?.past.length,canRedo:()=>!!history.current?.future.length};
 return <Context.Provider value={state}>{children}</Context.Provider>
}
function StructuredBDD({onReturnLegacy}){
 const ctx=useContext(Context),lib=ctx.lib;
 const [chosen,setChosen]=useState(''),[chosenView,setChosenView]=useState(''),[notice,setNotice]=useState(''),[packageName,setPackageName]=useState(''),[packageId,setPackageId]=useState(''),[packageRename,setPackageRename]=useState('');
 const view=byId(lib.views,chosenView)??lib.views[0],viewId=view?.id;
 const definition=byId(lib.definitions,chosen)??lib.definitions[0],ownerId=definition?.id;
 const classRoot=useRef(null),drawingRoot=useRef(null),sEditor=useRef(null),lastS=useRef(null),ctxRef=useRef(ctx),viewRef=useRef(viewId);
 ctxRef.current=ctx;viewRef.current=viewId;
 const guard=fn=>{try{setNotice('');return fn()}catch(e){setNotice(e.message);return undefined}};
 useLayoutEffect(()=>{
  if(!classRoot.current)return;
  return mountClassifierInspector(classRoot.current,{getLibrary:()=>ctxRef.current.current(),onChange:next=>ctxRef.current.commit(next),definitionId:ownerId,onSelect:setChosen,viewId});
 },[lib,ownerId,viewId]);
 useLayoutEffect(()=>{
  if(!viewId||!drawingRoot.current)return;
  const snap=p=>B.projectS(p,viewRef.current);
  lastS.current=ctxRef.current.current();
  const finish=p=>{lastS.current=p;return snap(p)};
  sEditor.current=mountRelationshipEditor(drawingRoot.current,snap(lastS.current),{
   embedded:true,
   selectedBlockId:ownerId,
   onSelectBlock:blockId=>{if(blockId)setChosen(blockId)},
   onCommand:command=>finish(ctxRef.current.update(p=>B.editRelationship(p,viewRef.current,command))),
   onUndo:()=>finish(ctxRef.current.undo()),onRedo:()=>finish(ctxRef.current.redo()),
   canUndo:()=>ctxRef.current.canUndo(),canRedo:()=>ctxRef.current.canRedo(),
   onSerialize:()=>B.write(ctxRef.current.current()),
   onRead:text=>{const p=B.read(text);if(!p.views.length)throw Error('A BDD view is required');ctxRef.current.load(p);setChosenView(p.views[0].id);lastS.current=p;return B.projectS(p,p.views[0].id)},
   onDeleteRole:r=>guard(()=>{const role=r?.ends.find(e=>e.propertyId)?.propertyId;if(!role)throw Error('No linked role');if(window.confirm('Remove declaration '+role+' and its linked composition? References will block deletion.'))ctxRef.current.update(p=>B.editFeature(p,{type:'delete',id:role}))}),
   onDeleteDefinition:impact=>guard(()=>{if(window.confirm('Delete shared definition '+impact.definitionId+'? Related relationships: '+impact.relationshipIds.join(', ')+'; other references will block deletion.'))ctxRef.current.update(p=>B.transact(p,[{op:'delete',collection:'definitions',id:impact.definitionId}]))})
  });
  return ()=>{sEditor.current?.destroy();sEditor.current=null};
 },[viewId]);
 useLayoutEffect(()=>{if(viewId&&sEditor.current&&lastS.current!==lib){lastS.current=lib;sEditor.current.replaceSnapshot(B.projectS(lib,viewId),{resetView:false})}},[lib,viewId]);
 useLayoutEffect(()=>{if(sEditor.current&&ownerId)sEditor.current.selectBlock?.(ownerId)},[ownerId]);
 const addView=()=>guard(()=>{const v={id:id('bdd'),name:'New BDD',scope:{kind:'all'},geometry:{}};ctx.update(p=>B.transact(p,[{op:'create',collection:'views',id:v.id,record:v}]));setChosenView(v.id)});
 const settings=view?.compartments?.[ownerId]??{};
 return <section className="mns-editor" aria-label="Library BDD workspace">
  <div className="mns-tools">
   <button onClick={()=>guard(()=>{if(window.confirm('Replace the current shared library with the Station example?')){ctx.load(copy(station));setChosen('B1');setChosenView('view')}})}>Load Station example</button>
   <button onClick={addView}>Add BDD view</button>
   <label>BDD view <select value={viewId??''} onChange={e=>setChosenView(e.target.value)}>{lib.views.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
   <button data-save-json onClick={()=>guard(()=>download('bdd-library.json',B.write(lib)))}>Save Library JSON</button>
   <button onClick={()=>guard(()=>download('bdd-library.svg',B.svg(lib,viewId),'image/svg+xml'))} disabled={!viewId}>Export Library SVG</button>
   <button onClick={()=>guard(()=>ctx.undo())} disabled={!ctx.canUndo()}>Undo library</button><button onClick={()=>guard(()=>ctx.redo())} disabled={!ctx.canRedo()}>Redo library</button>
   {onReturnLegacy&&<button onClick={onReturnLegacy}>Return to legacy BDD</button>}
   {view&&<span className="mns-frame">{M.generateBDD(lib,viewId).frame}</span>}
  </div>
  {notice&&<p role="alert">{notice}</p>}
  <div className="mns-main">
   <aside className="mns-declarations">
    <h2>Structure Library</h2>
    <form onSubmit={e=>{e.preventDefault();guard(()=>{const record={id:id('pkg'),name:packageName.trim()};ctx.update(p=>B.transact(p,[{op:'create',collection:'packages',id:record.id,record}]));setPackageName('')})}}><label>Package name <input required value={packageName} onChange={e=>setPackageName(e.target.value)}/></label><button>Create package</button></form>
    {lib.packages.length>0&&<form onSubmit={e=>{e.preventDefault();guard(()=>ctx.update(p=>B.transact(p,[{op:'update',collection:'packages',id:packageId,patch:{name:packageRename.trim()}}])))}}>
      <label>Existing package<select required value={packageId} onChange={e=>{setPackageId(e.target.value);setPackageRename(byId(lib.packages,e.target.value)?.name??'')}}><option value="">Select package</option>{lib.packages.map(p=><option key={p.id} value={p.id}>{M.qualifiedName(lib,p.id)}</option>)}</select></label>
      <label>Rename package<input required value={packageRename} onChange={e=>setPackageRename(e.target.value)}/></label><button>Save package name</button>
    </form>}
    <div ref={classRoot} className="mns-classifiers"/>
    {definition&&<div className="mns-features"><h2>Declarations · {definition.name}</h2>
     <LegacyBindingPanel key={'legacy-'+ownerId} lib={lib} ownerId={ownerId} update={ctx.update}/>
     <FeatureInspector key={ownerId} store={B.projectN(lib)} literalNames={Object.fromEntries(lib.features.filter(f=>f.kind==="literal").map(f=>[f.id,f.name]))} ownerId={ownerId} onChange={next=>ctx.update(p=>B.applyNProjection(p,next))} makeId={()=>id('feature')} onNavigate={setChosen} onOpenBehavior={(targetKind)=>ctx.navigateToDiagram?.(targetKind)} view={settings} onViewChange={next=>guard(()=>ctx.update(p=>B.updateCompartment(p,viewId,ownerId,next)))}/>
    </div>}
    <InteractionBindingPanel lib={lib} readEvidence={ctx.readEvidence} update={ctx.update}/>
   </aside>
   <div className="mns-s" ref={drawingRoot}/>
  </div>
 </section>
}
export function SharedBlockDefinitionWorkspace({ref,isActive}){
 const ctx=useContext(Context),legacy=useRef(null),root=useRef(null),[notice,setNotice]=useState('');
 const activate=p=>ctx.load(p.views.length?p:{...p,views:[{id:id('bdd'),name:'Structure BDD',scope:{kind:'all'},geometry:{}}]});
 const importJsonText=(text,name)=>{const raw=JSON.parse(text.replace(/^\uFEFF/,''));if(raw.version===2){activate(B.read(text.replace(/^\uFEFF/,'')));setNotice('Opened shared library '+name)}else{legacy.current.importJsonText(text,name);ctx.clear()}};
 useImperativeHandle(ref,()=>({
  importJsonText,
  fitToView(){if(ctx.current())root.current?.querySelector('[data-action="fit"]')?.click();else legacy.current?.fitToView()},
  exportProjectSnapshot(){return ctx.current()?JSON.parse(B.write(ctx.current())):legacy.current.exportProjectSnapshot()},
  prepareProjectSnapshot(snapshot){if(snapshot.version===2){const p=B.read(JSON.stringify(snapshot));return ()=>activate(p)}const restore=legacy.current.prepareProjectSnapshot(snapshot);return ()=>{restore();ctx.clear()}},
 }));
 return <div ref={root} className="mns-wrapper">
  {(!ctx.lib||notice)&&<div className="mns-tools" aria-label="BDD model mode">
   {!ctx.lib&&<><button onClick={()=>activate(empty())}>Open Library BDD</button><button onClick={()=>activate(B.read(JSON.stringify(legacy.current.exportProjectSnapshot())))}>Migrate current V1 BDD</button></>}
   {notice&&<span role="status">{notice}</span>}
  </div>}
  <div className="mns-legacy" hidden={!!ctx.lib}><BlockDefinitionWorkspace ref={legacy} isActive={isActive&&!ctx.lib}/></div>
  {ctx.lib&&<StructuredBDD onReturnLegacy={()=>{if(window.confirm('Return to legacy drawing and close the current shared library? Save it first.'))ctx.clear()}}/>}
 </div>
}
function SharedIBD({isActive,fitRef}){
 const ctx=useContext(Context),lib=ctx.lib;
 const [chosen,setChosen]=useState(''),[subject,setSubject]=useState(''),[selected,setSelected]=useState(''),[source,setSource]=useState(''),[target,setTarget]=useState(''),[notice,setNotice]=useState('');
 const [view,setView]=useState({x:24,y:24,scale:1});
 const [dragPreview,setDragPreview]=useState(null);
 const canvasRef=useRef(null),gestureRef=useRef(null),fitPending=useRef(true);
 const context=byId(lib.ibdContexts??[],chosen)??lib.ibdContexts?.[0];
 const baseDoc=context?B.projectIBD(lib,context.id):null;
 const doc=baseDoc&&dragPreview&&dragPreview.contextId===context.id?{...baseDoc,parts:baseDoc.parts.map(p=>p.id===dragPreview.id?{...p,x:dragPreview.x,y:dragPreview.y}:p)}:baseDoc;
 const layout=doc?internalBlockLayout(doc):null;
 const guard=fn=>{try{setNotice('');fn()}catch(e){setNotice(e.message)}};
 const block=byId(lib.definitions,subject)??lib.definitions.find(d=>d.kind==='block');
 const port=doc?.ports.find(p=>p.id===selected),part=doc?.parts.find(p=>p.id===selected),connector=doc?.connectors.find(p=>p.id===selected);
 const endpoints=doc?[...doc.parts.map(p=>({id:p.id,label:p.name,roleId:p.id})),...doc.ports.map(p=>({id:p.id,label:(doc.parts.find(q=>q.id===p.partId)?.name??'context')+'.'+p.name,roleId:p.roleId,portPath:p.portPath}))]:[];
 const endpoint=key=>{const e=endpoints.find(p=>p.id===key);if(!e)throw Error('Select a connector endpoint');return {roleId:e.roleId,...(e.portPath?{portPath:e.portPath}:{})}};
 const patch=p=>ctx.update(l=>B.editIBDContext(l,context.id,p));
 const fitToView=useCallback(()=>{
  const el=canvasRef.current;
  if(!el||!layout||!isActive)return false;
  const {width,height}=el.getBoundingClientRect();
  if(!width||!height)return false;
  setView(fitViewport([layout.frame],width,height,30));
  return true;
 },[isActive,layout]);
 if(fitRef)fitRef.current=fitToView;
 useEffect(()=>{if(fitPending.current&&fitToView())fitPending.current=false;},[fitToView]);
 useEffect(()=>{fitPending.current=true;},[context?.id,isActive]);
 useEffect(()=>{
  const el=canvasRef.current;
  if(!el||!isActive)return;
  const onWheel=event=>{
   event.preventDefault();
   if(gestureRef.current)return;
   const rect=el.getBoundingClientRect();
   setView(cur=>zoomAt(cur,{x:event.clientX-rect.left,y:event.clientY-rect.top},event.deltaY<0?1.12:1/1.12));
  };
  el.addEventListener('wheel',onWheel,{passive:false});
  return ()=>el.removeEventListener('wheel',onWheel);
 },[isActive]);
 const localPoint=(el,event)=>{const r=el.getBoundingClientRect();return {x:event.clientX-r.left,y:event.clientY-r.top}};
 const onCanvasDown=event=>{
  if(event.button!==0||gestureRef.current||!canvasRef.current)return;
  setSelected('');
  gestureRef.current={kind:'pan',pointerId:event.pointerId,start:localPoint(canvasRef.current,event),view};
  canvasRef.current.setPointerCapture?.(event.pointerId);
 };
 const onElement=(elId,event)=>{
  if(event&&event.button!==0)return;
  event?.stopPropagation();
  setSelected(elId);
  const clickedPart=doc?.parts.find(p=>p.id===elId);
  if(event&&clickedPart&&canvasRef.current&&context){
   const startWorld=screenToWorld(view,localPoint(canvasRef.current,event));
   gestureRef.current={kind:'part',pointerId:event.pointerId,id:clickedPart.id,contextId:context.id,origX:clickedPart.x,origY:clickedPart.y,nextX:clickedPart.x,nextY:clickedPart.y,startWorld,moved:false};
   canvasRef.current.setPointerCapture?.(event.pointerId);
  }
 };
 const onMove=event=>{
  const g=gestureRef.current;
  if(!g||g.pointerId!==event.pointerId||!canvasRef.current)return;
  const pt=localPoint(canvasRef.current,event);
  if(g.kind==='pan'){
   setView({...g.view,x:g.view.x+(pt.x-g.start.x),y:g.view.y+(pt.y-g.start.y)});
  }else if(g.kind==='part'){
   const wPt=screenToWorld(view,pt);
   const dx=wPt.x-g.startWorld.x,dy=wPt.y-g.startWorld.y;
   if(Math.hypot(dx,dy)>2)g.moved=true;
   g.nextX=Math.round(g.origX+dx);
   g.nextY=Math.round(g.origY+dy);
   setDragPreview({contextId:g.contextId,id:g.id,x:g.nextX,y:g.nextY});
  }
 };
 const endGesture=event=>{
  const g=gestureRef.current;
  if(!g||g.pointerId!==event.pointerId)return;
  gestureRef.current=null;
  setDragPreview(null);
  if(g.kind==='part'&&g.moved&&context&&g.contextId===context.id){
   guard(()=>patch({partGeometry:{...(context.partGeometry??{}),[g.id]:{x:g.nextX,y:g.nextY}}}));
  }
 };
 return <section className="mns-editor" aria-label="Shared IBD workspace">
  <div className="mns-tools">
   <label>Context block <select value={block?.id??''} onChange={e=>setSubject(e.target.value)}>{lib.definitions.filter(d=>d.kind==='block').map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
   <button disabled={!block} onClick={()=>guard(()=>{const key=id('ibd');ctx.update(l=>B.createIBDContext(l,key,block.id));setChosen(key)})}>Generate shared IBD</button>
   <label>IBD view <select value={context?.id??''} onChange={e=>{setChosen(e.target.value);setSelected('')}}>{(lib.ibdContexts??[]).map(c=><option key={c.id} value={c.id}>{byId(lib.definitions,c.subjectId)?.name}</option>)}</select></label>
   <button type="button" onClick={fitToView} disabled={!doc}>Fit to View</button>
   <button data-save-json disabled={!doc} onClick={()=>download('derived-ibd.json',JSON.stringify(doc,null,2))}>Save derived IBD JSON</button>
   <button disabled={!ctx.canUndo()} onClick={()=>ctx.undo()}>Undo shared edit</button>
  </div>
  <p>Drag parts directly, click connectors or ports to inspect, scroll to zoom, drag background to pan.</p>
  {notice&&<p role="alert">{notice}</p>}
  {doc&&<div className="mns-ibd"><svg ref={canvasRef} className="ibd-canvas mode-select" aria-label="Shared IBD canvas" onPointerDown={onCanvasDown} onPointerMove={onMove} onPointerUp={endGesture} onPointerCancel={endGesture}><IbdDrawing doc={doc} layout={layout} view={view} selected={selected} source={null} onElement={onElement}/></svg>
  <aside>
   <h3>Context geometry</h3>
   {port&&<label>Port side <select value={port.side} onChange={e=>guard(()=>ctx.update(l=>B.editPortSide(l,context.id,port.id,e.target.value)))}>{['left','right','top','bottom'].map(s=><option key={s}>{s}</option>)}</select></label>}
   {part&&<div key={`${part.id}-${Math.round(part.x)}-${Math.round(part.y)}`}>{['x','y'].map(k=><label key={k}>{k}<input type="number" defaultValue={Math.round(part[k])} onBlur={e=>guard(()=>patch({partGeometry:{...context.partGeometry,[part.id]:{x:part.x,y:part.y,[k]:Number(e.target.value)}}}))}/></label>)}</div>}
   {connector&&<p>Selected connector: <strong>{connector.name||connector.id}</strong></p>}
   <h3>Connectors</h3>
   <label>Source <select value={source} onChange={e=>setSource(e.target.value)}><option value="">Select</option>{endpoints.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
   <label>Target <select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Select</option>{endpoints.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
   <button disabled={!source||!target||source===target} onClick={()=>guard(()=>patch({connectors:[...(context.connectors??[]),{id:id('wire'),source:endpoint(source),target:endpoint(target)}]}))}>Add connector</button>
   {connector&&<button onClick={()=>guard(()=>patch({connectors:context.connectors.filter(c=>c.id!==connector.id)}))}>Remove selected connector</button>}
  </aside></div>}
 </section>
}
export function SharedInternalBlockWorkspace({ref,isActive}){
 const ctx=useContext(Context),legacy=useRef(null),sharedFit=useRef(null),[legacyMode,setLegacyMode]=useState(false);
 const hasModeField=useRef(false);
 const shared=!!ctx.lib&&!legacyMode;
 useImperativeHandle(ref,()=>({
  importJsonText(text,name){hasModeField.current=false;setLegacyMode(true);return legacy.current.importJsonText(text,name)},
  fitToView(){if(shared)sharedFit.current?.();else legacy.current.fitToView()},
  exportProjectSnapshot(){
   const snapshot=legacy.current.exportProjectSnapshot();
   return ctx.lib||hasModeField.current?{...snapshot,mnsUseLegacy:legacyMode}:snapshot;
  },
  prepareProjectSnapshot(snapshot){
   const restore=legacy.current.prepareProjectSnapshot(snapshot);
   return ()=>{restore();hasModeField.current=Object.hasOwn(snapshot,'mnsUseLegacy');setLegacyMode(snapshot.mnsUseLegacy===true)};
  }
 }));
 return <div className="mns-wrapper">
  {ctx.lib&&<div className="mns-tools"><button onClick={()=>setLegacyMode(!legacyMode)}>{shared?'Use independent legacy IBD':'Open shared IBD'}</button></div>}
  <div hidden={shared} className="mns-legacy"><InternalBlockWorkspace ref={legacy} isActive={isActive&&!shared}/></div>
  {shared&&<SharedIBD isActive={isActive&&shared} fitRef={sharedFit}/>}
 </div>
}
