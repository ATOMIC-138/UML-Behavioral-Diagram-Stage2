import React,{useContext,useState,useRef,useLayoutEffect,useEffect,useImperativeHandle,useMemo} from 'react';
import * as M from '../../bdd/structureModel.mjs';
import * as B from '../../bdd/integration.mjs';
import {mountClassifierInspector} from '../../bdd/classifierInspector.mjs';
import {mountRelationshipEditor} from '../../bdd/s/relationship-editor.mjs';
import {FeatureInspector} from '../../bdd/n-features/FeatureInspector.jsx';
import {BlockDefinitionWorkspace} from '../BlockDefinitionWorkspace';
import {InternalBlockWorkspace} from '../InternalBlockWorkspace';
import station from '../../../fixtures/integration/station.json';
import {LegacyBindingPanel,InteractionBindingPanel} from './EvidencePanels.jsx';
import {StructureContext} from './structureContext';
import {SharedIbdEditor} from './SharedIbdEditor';
import {createView} from '../../ibd/canonical';
import {importV1} from '../../ibd/legacyImport';
import './mns.css';
const Context=StructureContext,id=prefix=>prefix+'-'+crypto.randomUUID();
const copy=x=>JSON.parse(JSON.stringify(x));
const byId=(a,id)=>a.find(x=>x.id===id);
function download(name,text,type='application/json'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function empty(){const p=M.newLibrary();p.views.push({id:id('bdd'),name:'Structure BDD',scope:{kind:'all'},geometry:{}});return p}
export function StructureProvider({children,readEvidence,structureRef,onNavigateDiagram}){
 const history=useRef(null),[lib,setLib]=useState(null),[ibdRequest,setIbdRequest]=useState(null);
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
 const state={lib,load,commit,update,readEvidence,navigateToDiagram:onNavigateDiagram,ibdRequest,openIbd:contextId=>{setIbdRequest({contextId});onNavigateDiagram?.('internal-block')},clear:()=>sync(null),current:()=>history.current?.present,undo:()=>sync(M.undo(history.current)),redo:()=>sync(M.redo(history.current)),canUndo:()=>!!history.current?.past.length,canRedo:()=>!!history.current?.future.length};
 return <Context.Provider value={state}>{children}</Context.Provider>
}
function StructuredBDD({onReturnLegacy,processes,onOpenBehavior}){
 const ctx=useContext(Context),lib=ctx.lib;
 const [chosen,setChosen]=useState(''),[chosenView,setChosenView]=useState(''),[notice,setNotice]=useState(''),[packageName,setPackageName]=useState(''),[packageId,setPackageId]=useState(''),[packageRename,setPackageRename]=useState('');
 const view=byId(lib.views,chosenView)??lib.views[0],viewId=view?.id;
 const definition=byId(lib.definitions,chosen)??lib.definitions[0],ownerId=definition?.id;
 const behaviorNames=useMemo(()=>new Map(processes.map(process=>[process.id,process.name])),[processes]);
 const classRoot=useRef(null),drawingRoot=useRef(null),sEditor=useRef(null),lastS=useRef(null),ctxRef=useRef(ctx),viewRef=useRef(viewId),behaviorNamesRef=useRef(behaviorNames);
 ctxRef.current=ctx;viewRef.current=viewId;behaviorNamesRef.current=behaviorNames;
 const guard=fn=>{try{setNotice('');return fn()}catch(e){setNotice(e.message);return undefined}};
 useLayoutEffect(()=>{
  if(!classRoot.current)return;
  return mountClassifierInspector(classRoot.current,{getLibrary:()=>ctxRef.current.current(),onChange:next=>ctxRef.current.commit(next),definitionId:ownerId,onSelect:setChosen,viewId});
 },[lib,ownerId,viewId]);
 useLayoutEffect(()=>{
  if(!viewId||!drawingRoot.current)return;
  const finish=p=>{
   const names=behaviorNamesRef.current;
   const snapshot=B.projectS(p,viewRef.current,names);
   lastS.current={library:p,names};
   return snapshot;
  };
  sEditor.current=mountRelationshipEditor(drawingRoot.current,finish(ctxRef.current.current()),{
   embedded:true,
   selectedBlockId:ownerId,
   onSelectBlock:blockId=>{if(blockId)setChosen(blockId)},
   onCommand:command=>finish(ctxRef.current.update(p=>B.editRelationship(p,viewRef.current,command))),
   onUndo:()=>finish(ctxRef.current.undo()),onRedo:()=>finish(ctxRef.current.redo()),
   canUndo:()=>ctxRef.current.canUndo(),canRedo:()=>ctxRef.current.canRedo(),
   onSerialize:()=>B.write(ctxRef.current.current()),
   onRead:text=>{
    const p=B.read(text);if(!p.views.length)throw Error('A BDD view is required');
    ctxRef.current.load(p);setChosenView(p.views[0].id);
    const names=behaviorNamesRef.current;
    lastS.current={library:p,names};
    return B.projectS(p,p.views[0].id,names);
   },
   onDeleteRole:r=>guard(()=>{const role=r?.ends.find(e=>e.propertyId)?.propertyId;if(!role)throw Error('No linked role');if(window.confirm('Remove declaration '+role+' and its linked composition? References will block deletion.'))ctxRef.current.update(p=>B.editFeature(p,{type:'delete',id:role}))}),
   onDeleteDefinition:impact=>guard(()=>{if(window.confirm('Delete shared definition '+impact.definitionId+'? Related relationships: '+impact.relationshipIds.join(', ')+'; other references will block deletion.'))ctxRef.current.update(p=>B.transact(p,[{op:'delete',collection:'definitions',id:impact.definitionId}]))})
  });
  return ()=>{sEditor.current?.destroy();sEditor.current=null};
 },[viewId]);
 useLayoutEffect(()=>{
  if(!viewId||!sEditor.current||(lastS.current?.library===lib&&lastS.current.names===behaviorNames))return;
  sEditor.current.replaceSnapshot(B.projectS(lib,viewId,behaviorNames),{resetView:false});
  lastS.current={library:lib,names:behaviorNames};
 },[lib,viewId,behaviorNames]);
 useLayoutEffect(()=>{if(sEditor.current&&ownerId)sEditor.current.selectBlock?.(ownerId)},[ownerId]);
 const addView=()=>guard(()=>{const v={id:id('bdd'),name:'New BDD',scope:{kind:'all'},geometry:{}};ctx.update(p=>B.transact(p,[{op:'create',collection:'views',id:v.id,record:v}]));setChosenView(v.id)});
 const settings=view?.compartments?.[ownerId]??{};
 return <section className="mns-editor" aria-label="Library BDD workspace">
  <div className="mns-tools">
   <button onClick={()=>guard(()=>{if(window.confirm('Replace the current shared library with the Station example?')){ctx.load(copy(station));setChosen('B1');setChosenView('view')}})}>Load Station example</button>
   <button onClick={addView}>Add BDD view</button>
   <label>BDD view <select value={viewId??''} onChange={e=>setChosenView(e.target.value)}>{lib.views.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
   <button data-save-json onClick={()=>guard(()=>download('bdd-library.json',B.write(lib)))}>Save Library JSON</button>
   <button onClick={()=>guard(()=>download('bdd-library.svg',B.svg(lib,viewId,behaviorNames),'image/svg+xml'))} disabled={!viewId}>Export Library SVG</button>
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
     {definition.kind==='block'&&<button type="button" onClick={()=>guard(()=>{let target=(lib.ibdContexts??[]).find(c=>c.subjectId===ownerId)?.id;if(!target)ctx.update(p=>{const made=createView(p,ownerId);target=made.id;return made.lib});ctx.openIbd(target)})}>Open internal structure (IBD)</button>}
     <LegacyBindingPanel key={'legacy-'+ownerId} lib={lib} ownerId={ownerId} update={ctx.update}/>
     <FeatureInspector key={ownerId} store={B.projectN(lib)} literalNames={Object.fromEntries(lib.features.filter(f=>f.kind==="literal").map(f=>[f.id,f.name]))} ownerId={ownerId} onChange={next=>ctx.update(p=>B.applyNProjection(p,next))} makeId={()=>id('feature')} onNavigate={setChosen} processes={processes} onOpenBehavior={onOpenBehavior&&((kind,behaviorId)=>guard(()=>onOpenBehavior(kind,behaviorId)))} view={settings} onViewChange={next=>guard(()=>ctx.update(p=>B.updateCompartment(p,viewId,ownerId,next)))}/>
    </div>}
    <InteractionBindingPanel lib={lib} readEvidence={ctx.readEvidence} update={ctx.update}/>
   </aside>
   <div className="mns-s" ref={drawingRoot}/>
  </div>
 </section>
}
const noProcesses=[];
export function SharedBlockDefinitionWorkspace({ref,isActive,processes=noProcesses,onOpenBehavior}){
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
  {ctx.lib&&<StructuredBDD processes={processes} onOpenBehavior={onOpenBehavior} onReturnLegacy={()=>{if(window.confirm('Return to legacy drawing and close the current shared library? Save it first.'))ctx.clear()}}/>}
 </div>
}
export function SharedInternalBlockWorkspace({ref,isActive}){
 const ctx=useContext(Context),legacy=useRef(null),sharedFit=useRef(null),[legacyMode,setLegacyMode]=useState(false);
 const hasModeField=useRef(false);
 const shared=!!ctx.lib&&!legacyMode;
 const v1File=useRef(null),[notice,setNotice]=useState('');
 useEffect(()=>{if(ctx.ibdRequest)setLegacyMode(false)},[ctx.ibdRequest]);
 // A v1 drawing becomes library declarations with unresolved type names; the drawing itself is untouched.
 const adopt=source=>{try{
  const made=importV1(ctx.current()??null,source);
  if(ctx.current())ctx.commit(made.lib);else ctx.load(made.lib);
  setLegacyMode(false);ctx.openIbd(made.contextId);setNotice('Imported into the Structure Library: '+made.unresolved.length+' type names to bind.（已匯入，請綁定名稱）');
 }catch(e){setNotice(e.message)}};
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
  <div className="mns-tools">
   {ctx.lib&&<button onClick={()=>setLegacyMode(!legacyMode)}>{shared?'Use independent legacy IBD':'Open shared IBD'}</button>}
   {!shared&&<button onClick={()=>adopt(legacy.current.exportProjectSnapshot())}>Add this drawing to the library</button>}
   <button onClick={()=>v1File.current.click()}>Import v1 IBD file</button>
   <input ref={v1File} type="file" accept=".json,application/json" hidden aria-label="v1 IBD file" onChange={async e=>{const file=e.target.files[0];e.target.value='';if(file)adopt(await file.text())}}/>
   {notice&&<span role="status">{notice}</span>}
  </div>
  <div hidden={shared} className="mns-legacy"><InternalBlockWorkspace ref={legacy} isActive={isActive&&!shared}/></div>
  {shared&&<SharedIbdEditor isActive={isActive&&shared} fitRef={sharedFit}/>}
 </div>
}
