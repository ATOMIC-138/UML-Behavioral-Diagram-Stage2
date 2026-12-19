import { engine } from './relationship-engine.mjs';
import { commands } from './relationship-commands.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const field=(label,name,value,type='text')=>'<label>'+esc(label)+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'"></label>';
let selectSeq=0;
const select=(label,name,value,options)=>{const id='s-sel-'+(++selectSeq);return '<div class="s-field"><label for="'+id+'">'+esc(label)+'</label><select id="'+id+'" name="'+esc(name)+'">'+options.map(([v,t])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></div>';};
const area=(label,name,value)=>'<label>'+esc(label)+'<textarea name="'+esc(name)+'" rows="3">'+esc(value)+'</textarea></label>';
const json=v=>JSON.stringify(v,null,2);
const button=(name,label)=>'<button type="button" data-action="'+name+'">'+label+'</button>';
const form=(type,body,label='Apply')=>'<form data-form="'+type+'">'+body+'<button type="submit">'+label+'</button></form>';
const nav=['unspecified','navigable','non-navigable'].map(x=>[x,x]);
const options=s=>s.definitions.map(d=>[d.id,d.name+' ('+d.id+')']);
const fields=(s,e)=>select('Classifier','classifierId',e.classifierId,options(s))+field('Role','role',e.role)+field('Lower','lower',e.lower,'number')+field('Upper (* allowed)','upper',e.upper)+select('Owner classifier','ownerId',e.ownerId??'',[['','Unspecified'],...options(s)])+field('Linked property ID','propertyId',e.propertyId??'')+select('Navigability','navigability',e.navigability,nav);
const parseList=v=>String(v??'').split(',').map(x=>x.trim()).filter(Boolean);
const dataOf=form=>Object.fromEntries(new FormData(form).entries());
function download(name,content,type){
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function mountRelationshipEditor(root,initial,{onChange=()=>{},onDeleteRole,onDeleteDefinition,onCommand,onUndo,onRedo,canUndo,canRedo,onSerialize,onRead,onSelectBlock,selectedBlockId=null,embedded=false}={}){
  const history=commands.makeHistory(initial);
  let selected=null,selectedBlock=selectedBlockId,compact=true,viewport=null,baseBox=null,drag=null;
  let live=true;
  root.innerHTML=(embedded?'':'<div class="s-toolbar"><strong>BDD · relationships and layout</strong> <span data-status aria-live="polite"></span></div>')+'<div class="s-toolbar"><div class="s-toolbar-actions" data-toolbar></div>'+(embedded?'<span data-status aria-live="polite"></span>':'')+'</div><div class="s-workspace"><div class="s-canvas" data-canvas></div><aside class="s-inspector" data-inspector></aside></div>';
  const canvas=root.querySelector('[data-canvas]'),inspector=root.querySelector('[data-inspector]'),toolbar=root.querySelector('[data-toolbar]'),status=root.querySelector('[data-status]');
  const state=()=>history.snapshot;
  const message=m=>{status.textContent=m};
  function commit(cmd){if(onCommand)history.replace(onCommand(cmd));else history.dispatch(cmd);onChange(state());render();message('Updated · '+cmd.type)}
  function replace(next,{resetView=false}={}){history.replace(next);const snap=state();if(selected&&!snap.records.some(r=>r.id===selected))selected=null;if(selectedBlock&&!snap.definitions.some(d=>d.id===selectedBlock))selectedBlock=null;if(resetView)viewport=null;onChange(snap);render()}
  function renderCanvas(s){
    canvas.innerHTML=engine.renderSvg(s.records,s.definitions,s.view,{sets:s.sets,frame:s.frame,compactInterfaces:compact,interactive:true});
    const svg=canvas.querySelector('svg');svg.removeAttribute('width');svg.removeAttribute('height');svg.setAttribute('width','100%');svg.setAttribute('height','100%');
    baseBox=svg.getAttribute('viewBox').split(/\s+/).map(Number);
    if(viewport)svg.setAttribute('viewBox',viewport.join(' '));else viewport=[...baseBox];
    for(const g of svg.querySelectorAll('[data-bdd-block]')){g.setAttribute('tabindex','0');g.setAttribute('role','button');g.setAttribute('aria-label',s.definitions.find(d=>d.id===g.dataset.bddBlock)?.name??g.dataset.bddBlock)}
    for(const g of svg.querySelectorAll('[data-bdd-relationship]'))if(g.dataset.bddRelationship===selected)g.classList.add('selected');
    for(const g of svg.querySelectorAll('[data-bdd-block]'))if(g.dataset.bddBlock===selectedBlock)g.classList.add('selected');
  }
  function renderInspector(s){
    const r=s.records.find(x=>x.id===selected),b=s.definitions.find(x=>x.id===selectedBlock);
    let html='<h2>Relationships</h2>'+form('select',select('Select relationship','id',selected??'',[['','Select…'],...s.records.map(r=>[r.id,r.name||r.kind+' '+r.id])]),'Select');
    html+='<details><summary>Create relationship</summary>'+form('add',field('Stable ID','id','')+select('Kind','kind','association',engine.kinds.map(x=>[x,x]))+select('Source classifier','source',s.definitions[0]?.id,options(s))+select('Target classifier','target',s.definitions[1]?.id??s.definitions[0]?.id,options(s))+field('Name','name','')+field('Source role','sourceRole','')+field('Target role','targetRole',''),'Create')+'</details>';
    if(r){
      const lv=s.view.links?.[r.id]??{};
      html+='<h3>'+esc(r.id)+'</h3>'+form('edit',select('Kind','kind',r.kind,engine.kinds.map(x=>[x,x]))+field('Name','name',r.name)+field('Stereotype','stereotype',r.stereotype)+select('Association block','associationBlockId',r.associationBlockId??'',[['','None'],...options(s)])+field('Participant property IDs (comma-separated)','participantPropertyIds',(r.participantPropertyIds??[]).join(','))+field('Connector property IDs (comma-separated)','connectorPropertyIds',(r.connectorPropertyIds??[]).join(','))+area('Item flows (JSON)','itemFlows',json(r.itemFlows??[])));
      for(const [i,e] of r.ends.entries())html+='<details open><summary>'+['Source','Target'][i]+' end · '+esc(e.id)+'</summary>'+form('end'+i,fields(s,e))+'</details>';
      html+='<details><summary>View geometry</summary>'+form('link-view',area('Bend points [{x,y}]','bends',json(lv.bends??[]))+area('Label offsets keyed by end ID + :role / :multiplicity or name','labelOffsets',json(lv.labelOffsets??{})))+'</details>';
      html+=button(s.view.hidden.includes(r.id)?'reveal':'hide',s.view.hidden.includes(r.id)?'Reveal relationship':'Hide relationship')+button('delete','Delete relationship');
      if(onDeleteRole)html+=button('remove-role','Remove linked property (delegated)');
    }
    if(b){
      const box=s.view.boxes[b.id];
      html+='<h3>Block view · '+esc(b.name)+'</h3>'+form('box',field('X','x',box.x,'number')+field('Y','y',box.y,'number')+field('Width','width',box.width,'number')+field('Height','height',box.height,'number'));
      html+=button('impact','Preview deletion impact');
      if(onDeleteDefinition)html+=button('delete-definition','Delete definition (delegated)');
    }
    html+='<details><summary>Generalization sets</summary>'+form('sets',area('Set records (JSON)','sets',json(s.sets)))+'</details><details><summary>Shared trunks</summary>'+form('branches',area('Branch groups (JSON)','branches',json(s.view.branches??[])))+'</details>';
    inspector.innerHTML=html;
  }
  function render(){
    if(!live)return;const s=state();
    const standalone=embedded?'':button('undo','Undo')+button('redo','Redo');
    const ioButtons=embedded?'':button('save','Save JSON')+button('export','Export SVG')+'<label class="s-upload">Open JSON<input data-open type="file" accept=".json,application/json"></label>';
    toolbar.innerHTML=standalone+button('fit','Fit')+button('zoom-in','Zoom +')+button('zoom-out','Zoom −')+button('compact',compact?'Expanded interfaces':'Compact interfaces')+button('regenerate','Regenerate')+button('fresh','Discard view geometry')+ioButtons;
    const undoBtn=toolbar.querySelector('[data-action="undo"]'),redoBtn=toolbar.querySelector('[data-action="redo"]');
    if(undoBtn)undoBtn.disabled=!(canUndo?canUndo():history.canUndo);
    if(redoBtn)redoBtn.disabled=!(canRedo?canRedo():history.canRedo);
    renderCanvas(s);renderInspector(s);
  }
  function zoom(factor){
    const [x,y,w,h]=viewport,nw=w*factor,nh=h*factor;viewport=[x+(w-nw)/2,y+(h-nh)/2,nw,nh];renderCanvas(state());
  }
  function onSubmit(event){
    const f=event.target.closest('form[data-form]');if(!f)return;event.preventDefault();
    try{
      const v=dataOf(f),s=state(),r=s.records.find(r=>r.id===selected);
      switch(f.dataset.form){
        case 'select':selected=v.id||null;selectedBlock=null;render();break;
        case 'add':{const id=v.id.trim()||globalThis.crypto.randomUUID();selected=id;selectedBlock=null;commit({type:'add',record:{id,kind:v.kind,source:v.source,target:v.target,name:v.name,sourceEnd:{role:v.sourceRole},targetEnd:{role:v.targetRole}}});break;}
        case 'edit':commit({type:'edit',id:r.id,patch:{kind:v.kind,name:v.name,stereotype:v.stereotype,associationBlockId:v.associationBlockId||null,participantPropertyIds:parseList(v.participantPropertyIds),connectorPropertyIds:parseList(v.connectorPropertyIds),itemFlows:JSON.parse(v.itemFlows)}});break;
        case 'end0':case 'end1':{const e=r.ends[Number(f.dataset.form.at(-1))];if(!v.lower.trim()||!v.upper.trim())throw Error('Both multiplicity bounds are required');commit({type:'end',id:r.id,endId:e.id,patch:{classifierId:v.classifierId,role:v.role,lower:Number(v.lower),upper:v.upper==='*'?'*':Number(v.upper),ownerId:v.ownerId||null,propertyId:v.propertyId||null,navigability:v.navigability}});break;}
        case 'link-view':commit({type:'link-view',id:r.id,patch:{bends:JSON.parse(v.bends),labelOffsets:JSON.parse(v.labelOffsets)}});break;
        case 'box':commit({type:'box',id:selectedBlock,patch:{x:Number(v.x),y:Number(v.y),width:Number(v.width),height:Number(v.height)}});break;
        case 'sets':commit({type:'sets',sets:JSON.parse(v.sets)});break;
        case 'branches':commit({type:'branches',branches:JSON.parse(v.branches)});break;
      }
    }catch(error){message(error.message)}
  }
  function onClick(event){
    const btn=event.target.closest('[data-action]');if(!btn)return;
    try{
      const s=state();
      switch(btn.dataset.action){
        case 'undo':if(onUndo)history.replace(onUndo());else history.undo();onChange(state());render();break;
        case 'redo':if(onRedo)history.replace(onRedo());else history.redo();onChange(state());render();break;
        case 'fit':viewport=null;renderCanvas(s);break;
        case 'zoom-in':zoom(.8);break;
        case 'zoom-out':zoom(1.25);break;
        case 'compact':compact=!compact;render();break;
        case 'regenerate':viewport=null;commit({type:'regenerate'});break;
        case 'fresh':if(confirm('Discard manual geometry, keeping all declarations?')){viewport=null;commit({type:'regenerate',discardGeometry:true})}break;
        case 'save':download(onSerialize?'bdd-library.json':'bdd-s-projection.json',onSerialize?onSerialize():json(s),'application/json');break;
        case 'export':download('bdd.svg',engine.exportSvg(s.records,s.definitions,s.view,{sets:s.sets,frame:s.frame,compactInterfaces:compact}),'image/svg+xml');break;
        case 'hide':case 'reveal':commit({type:btn.dataset.action,id:selected});break;
        case 'delete':if(confirm('Delete relationship '+selected+'? This is not a hide operation.')){const id=selected;selected=null;commit({type:'delete-relationship',id})}break;
        case 'impact':message(json(commands.impact(s,selectedBlock)));break;
        case 'remove-role':onDeleteRole(s.records.find(r=>r.id===selected),s);break;
        case 'delete-definition':onDeleteDefinition(commands.impact(s,selectedBlock),s);break;
      }
    }catch(error){message(error.message)}
  }
  async function onOpen(event){
    if(!event.target.matches('[data-open]'))return;
    try{const file=event.target.files?.[0];if(!file)return;const contents=await file.text();if(onRead)replace(onRead(contents),{resetView:true});else{const parsed=JSON.parse(contents);replace(parsed.version===1&&parsed.blocks?engine.migrateV1(parsed):parsed,{resetView:true});}message('Opened '+file.name)}catch(error){message(error.message)}
  }
  function selectGraph(target){
    const r=target.closest('[data-bdd-relationship]'),b=target.closest('[data-bdd-block]');
    selected=r?.dataset.bddRelationship??null;selectedBlock=b?.dataset.bddBlock??null;
    if(selectedBlock)onSelectBlock?.(selectedBlock);
  }
  function selectBlock(id){
    const next=id||null;
    if(selectedBlock===next)return;
    selectedBlock=next;
    renderCanvas(state());renderInspector(state());
  }
  function world(event,svg){return new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse())}
  function onDown(event){
    if(event.button!==0||!canvas.contains(event.target))return;
    const svg=canvas.querySelector('svg');if(!svg)return;
    const bendEl=event.target.closest('[data-bdd-bend-index]');
    if(bendEl){
      const relId=bendEl.dataset.bddBendRel,index=Number(bendEl.dataset.bddBendIndex);
      const bends=[...(state().view.links?.[relId]?.bends??[])];
      selected=relId;selectedBlock=null;
      drag={type:'bend',relId,index,bends,moved:false,pointerId:event.pointerId};
      canvas.setPointerCapture(event.pointerId);
      renderInspector(state());
      return;
    }
    const labelEl=event.target.closest('[data-bdd-label-key]');
    if(labelEl){
      const relId=labelEl.dataset.bddLabelRel,key=labelEl.dataset.bddLabelKey;
      const baseOffset=state().view.links?.[relId]?.labelOffsets?.[key]??{x:0,y:0};
      selected=relId;selectedBlock=null;
      drag={type:'label',relId,key,baseOffset:{...baseOffset},start:world(event,svg),moved:false,pointerId:event.pointerId};
      canvas.setPointerCapture(event.pointerId);
      renderInspector(state());
      return;
    }
    selectGraph(event.target);renderInspector(state());
    if(selectedBlock){
      const box=state().view.boxes[selectedBlock],start=world(event,svg);
      drag={type:'block',id:selectedBlock,box,start,pointerId:event.pointerId};
    }else if(!selected){drag={type:'pan',x:event.clientX,y:event.clientY,view:[...viewport],pointerId:event.pointerId,scaleX:viewport[2]/svg.getBoundingClientRect().width,scaleY:viewport[3]/svg.getBoundingClientRect().height}}
    if(drag)canvas.setPointerCapture(event.pointerId);
    for(const g of svg.querySelectorAll('.selected'))g.classList.remove('selected');
    const groups=svg.querySelectorAll('[data-bdd-block],[data-bdd-relationship]');
    for(const g of groups)if(g.dataset.bddBlock===selectedBlock||g.dataset.bddRelationship===selected)g.classList.add('selected');
  }
  function onMove(event){
    if(!drag||drag.pointerId!==event.pointerId)return;
    if(drag.type==='pan'){viewport=[drag.view[0]-(event.clientX-drag.x)*drag.scaleX,drag.view[1]-(event.clientY-drag.y)*drag.scaleY,drag.view[2],drag.view[3]];canvas.querySelector('svg')?.setAttribute('viewBox',viewport.join(' '));return}
    const svg=canvas.querySelector('svg');if(!svg)return;
    const p=world(event,svg),s=state();
    if(drag.type==='label'){
      const dx=p.x-drag.start.x,dy=p.y-drag.start.y;
      if(Math.hypot(dx,dy)>1.5)drag.moved=true;
      const nextOffset={x:Math.round(drag.baseOffset.x+dx),y:Math.round(drag.baseOffset.y+dy)};
      const prevOffsets=s.view.links?.[drag.relId]?.labelOffsets??{};
      drag.nextOffsets={...prevOffsets,[drag.key]:nextOffset};
      renderCanvas({...s,view:engine.editView(s.view,'links',drag.relId,{labelOffsets:drag.nextOffsets})});
      return;
    }
    if(drag.type==='bend'){
      drag.moved=true;
      const nextBends=drag.bends.map((pt,i)=>i===drag.index?{x:Math.round(p.x),y:Math.round(p.y)}:pt);
      drag.nextBends=nextBends;
      renderCanvas({...s,view:engine.editView(s.view,'links',drag.relId,{bends:nextBends})});
      return;
    }
    drag.patch={x:drag.box.x+p.x-drag.start.x,y:drag.box.y+p.y-drag.start.y};
    renderCanvas({...s,view:engine.editView(s.view,'boxes',drag.id,drag.patch)});
  }
  function onUp(event){
    if(!drag||drag.pointerId!==event.pointerId)return;
    const d=drag;drag=null;
    if(d.type==='block'&&d.patch)commit({type:'box',id:d.id,patch:d.patch});
    else if(d.type==='label'&&d.moved&&d.nextOffsets)commit({type:'link-view',id:d.relId,patch:{labelOffsets:d.nextOffsets}});
    else if(d.type==='bend'&&d.moved&&d.nextBends)commit({type:'link-view',id:d.relId,patch:{bends:d.nextBends}});
  }
  function onDblClick(event){
    if(!canvas.contains(event.target)||event.target.closest('[data-bdd-label-key],[data-bdd-bend-index],[data-bdd-block]'))return;
    const relGroup=event.target.closest('[data-bdd-relationship]');if(!relGroup)return;
    const svg=canvas.querySelector('svg');if(!svg)return;
    const relId=relGroup.dataset.bddRelationship,p=world(event,svg);
    const existing=state().view.links?.[relId]?.bends??[];
    selected=relId;selectedBlock=null;
    commit({type:'link-view',id:relId,patch:{bends:[...existing,{x:Math.round(p.x),y:Math.round(p.y)}]}});
  }
  function onWheel(event){
    event.preventDefault();
    if(drag||!viewport)return;
    const svg=canvas.querySelector('svg');if(!svg)return;
    const factor=event.deltaY<0?0.88:1/0.88;
    const [x,y,w,h]=viewport;
    const minW=(baseBox?.[2]??w)*0.15,maxW=(baseBox?.[2]??w)*4;
    const nw=Math.min(maxW,Math.max(minW,w*factor));
    const actual=nw/w,nh=h*actual;
    const pt=world(event,svg);
    viewport=[pt.x-(pt.x-x)*actual,pt.y-(pt.y-y)*actual,nw,nh];
    svg.setAttribute('viewBox',viewport.join(' '));
  }
  function onCancel(){drag=null;renderCanvas(state())}
  function onKey(event){
    if(canvas.contains(event.target)&&['Enter',' '].includes(event.key)){event.preventDefault();selectGraph(event.target);render()}
  }
  const bindings=[[root,'submit',onSubmit],[root,'click',onClick],[root,'change',onOpen],[canvas,'pointerdown',onDown],[canvas,'pointermove',onMove],[canvas,'pointerup',onUp],[canvas,'pointercancel',onCancel],[canvas,'keydown',onKey],[canvas,'dblclick',onDblClick]];
  for(const [el,type,fn] of bindings)el.addEventListener(type,fn);
  canvas.addEventListener('wheel',onWheel,{passive:false});
  render();
  return {getSnapshot:state,replaceSnapshot:replace,selectBlock,destroy(){live=false;canvas.removeEventListener('wheel',onWheel);for(const [el,type,fn] of bindings)el.removeEventListener(type,fn);root.replaceChildren()}};
}
