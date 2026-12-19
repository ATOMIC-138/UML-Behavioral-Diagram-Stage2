import { engine } from './relationship-engine.mjs';
import { commands } from './relationship-commands.mjs';
function makeMAdapter(engine,commands){
  const aliases={sharedAggregation:"aggregation",interfaceRealization:"realization",requiredInterface:"required-interface",providedInterface:"provided-interface",namespaceContainment:"containment"};
  const kindOf=k=>aliases[k]??k;
  const fail=m=>{throw Error(m)};
  const ref=(lib,id)=>lib.features.find(f=>f.id===id);
  const sideEnds=r=>{
    const es=r.ends??[];
    if(es.length>2)fail("Only binary relationship projection is supported: "+r.id);
    // M's current Station fixture provides one target-end record; preserve its ID.
    if(es.length===1){
      const e=es[0];
      if(r.sourceId!==r.targetId&&e.typeId===r.sourceId)return [e,undefined];
      return [undefined,e];
    }
    return es;
  };
  function mapRelation(lib,r){
    const raw=sideEnds(r);
    const ends=[r.sourceId,r.targetId].map((classifierId,i)=>{
      const e=raw[i]??{},f=ref(lib,e.propertyId);
      if(e.propertyId&&!f)fail("Unknown property "+e.propertyId);
      if(f&&f.typeId!==classifierId)fail("Linked property and classifier disagree: "+r.id);
      if(e.typeId!=null&&e.typeId!==classifierId)fail("End type and relationship disagree: "+r.id);
      return engine.makeEnd(e.id??r.id+(i?":target":":source"),classifierId,{
        role:f?.name??e.role??"",lower:f?.lower??f?.bounds?.lower??e.lower??1,upper:f?.upper??f?.bounds?.upper??e.upper??1,
        ownerId:f?.ownerId??e.ownerId??null,propertyId:e.propertyId??null,navigability:e.navigability??"unspecified"
      });
    });
    const {associationBlockId,participantPropertyIds,connectorPropertyIds,itemFlows}=r;
    return {id:r.id,kind:kindOf(r.kind),name:r.name??r.label??"",stereotype:r.stereotype??"",ends,
      ...(associationBlockId!=null?{associationBlockId}:{}),...(participantPropertyIds?{participantPropertyIds}:{}),...(connectorPropertyIds?{connectorPropertyIds}:{}),...(itemFlows?{itemFlows}:{})};
  }
  function projectM(model,lib,viewId,{featureLines}={}){
    model.validate(lib);
    const view=lib.views.find(v=>v.id===viewId);if(!view)fail("Unknown view");
    const visible=model.generateBDD({...lib,views:lib.views.map(v=>v.id===viewId?{...v,hiddenIds:[]}:v)},viewId);
    const nodeMap=new Map(visible.nodes.map(n=>[n.id,n]));
    const definitions=lib.definitions.map(d=>{
      const n=nodeMap.get(d.id);
      const fallback=[d.legacyText,...(n?.features??model.inheritedFeatures(lib,d.id).map(f=>({...f,text:model.featureText(lib,f)}))).map(f=>f.text)].filter(Boolean).flatMap(t=>String(t).split(/\r?\n/));
      return {id:d.id,name:d.name,kind:d.kind,lines:featureLines?.(lib,d.id)??fallback};
    });
    const records=lib.relationships.map(r=>mapRelation(lib,r));
    const fresh=engine.freshView(definitions,{},records);
    for(const [id,geometry] of Object.entries(view.geometry??{}))fresh.boxes[id]={...fresh.boxes[id],...geometry};
    const stored=view.sRelationshipView??{};
    const hidden=[...new Set([...(view.hiddenIds??[]),...(stored.hidden??[]),...definitions.filter(d=>!nodeMap.has(d.id)).map(d=>d.id)])];
    return engine.readSnapshot({definitions,records,sets:lib.generalizationSets??[],view:{...fresh,links:stored.links??{},branches:stored.branches??[],hidden}});
  }
  function toMRecord(r,old={}){
    return {...old,id:r.id,kind:old.kind&&kindOf(old.kind)===r.kind?old.kind:r.kind,sourceId:r.ends[0].classifierId,targetId:r.ends[1].classifierId,name:r.name,label:r.name,stereotype:r.stereotype,
      ends:r.ends.map((e,i)=>{const oldEnd=(old.ends??[]).find(x=>x.id===e.id);return {...oldEnd,id:e.id,typeId:e.classifierId,role:e.role,lower:e.lower,upper:e.upper,ownerId:e.ownerId,propertyId:e.propertyId,navigability:e.navigability}}),
      associationBlockId:r.associationBlockId??null,participantPropertyIds:r.participantPropertyIds??[],connectorPropertyIds:r.connectorPropertyIds??[],itemFlows:r.itemFlows??[]};
  }
  function applyM(model,lib,viewId,command){
    const before=projectM(model,lib,viewId);
    if(command.type==="sets")fail("Generalization-set authority must be added to M's transaction API");
    const after=commands.apply(before,command);
    const oldView=lib.views.find(v=>v.id===viewId);
    const edits=[];
    const update=(collection,id,patch)=>edits.push({op:"update",collection,id,patch});
    const create=(collection,record)=>edits.push({op:"create",collection,id:record.id,record});
    if(["hide","reveal","box","link-view","branches","regenerate"].includes(command.type)){
      const scopedIds=new Set(model.generateBDD({...lib,views:lib.views.map(v=>v.id===viewId?{...v,hiddenIds:[]}:v)},viewId).nodes.map(n=>n.id));
      const hidden=after.view.hidden.filter(id=>!lib.definitions.some(d=>d.id===id)||scopedIds.has(id));
      const geometry=command.type==="regenerate"&&command.discardGeometry?{}:Object.fromEntries(Object.entries(after.view.boxes).filter(([id])=>scopedIds.has(id)));
      update("views",viewId,{geometry,hiddenIds:hidden.filter(id=>scopedIds.has(id)),sRelationshipView:{links:after.view.links,branches:after.view.branches??[],hidden:hidden.filter(id=>!scopedIds.has(id))}});
    }else if(command.type==="add"){
      let r=after.records.find(r=>r.id===command.record.id);
      if(r.kind==="composition"){
        const target=r.ends[1],source=r.ends[0];
        if(!target.propertyId){
          if(!target.role.trim())fail("Composition requires a named part role");
          const propertyId=r.id+":part";
          create("features",{id:propertyId,kind:"part",name:target.role,ownerId:source.classifierId,typeId:target.classifierId,lower:target.lower,upper:target.upper});
          r={...r,ends:[source,{...target,propertyId,ownerId:source.classifierId}]};
        }else{
          const f=ref(lib,target.propertyId);
          if(!f||f.kind!=="part"||f.ownerId!==source.classifierId||f.typeId!==target.classifierId||f.name!==target.role)fail("Composition must refer to the matching authoritative part");
        }
      }
      for(const e of r.ends)if(e.propertyId&&!edits.some(x=>x.collection==="features"&&x.id===e.propertyId)){
        const f=ref(lib,e.propertyId);if(!f||f.typeId!==e.classifierId)fail("Invalid linked property");
      }
      create("relationships",toMRecord(r));
    }else if(command.type==="edit"||command.type==="end"){
      let r=after.records.find(r=>r.id===command.id);
      const old=before.records.find(r=>r.id===command.id),original=lib.relationships.find(r=>r.id===command.id);
      if(old.kind!==r.kind&&old.ends.some(e=>e.propertyId))fail("Changing the kind of a linked relationship requires the N role policy");
      if(command.type==="end"){
        const index=old.ends.findIndex(e=>e.id===command.endId),a=old.ends[index],b=r.ends[index];
        if(a.propertyId!==b.propertyId)fail("Attaching/detaching an existing role requires the N transaction policy");
        if(b.propertyId){
          const f=ref(lib,b.propertyId);
          if(!f)fail("Missing authoritative property");
          if(b.ownerId!==a.ownerId)fail("Moving a property owner requires the N transaction policy");
          if(!b.role.trim())fail("A linked role cannot have an empty name");
          const patch={name:b.role,typeId:b.classifierId,lower:b.lower,upper:b.upper,...(f.bounds?{bounds:{lower:b.lower,upper:b.upper}}:{})};
          update("features",f.id,patch);
          // Reject ambiguous multiple relationships rather than silently desynchronize another view.
          if(lib.relationships.some(x=>x.id!==r.id&&(x.ends??[]).some(e=>e.propertyId===f.id)))fail("Role has multiple relationships; use a cross-relationship transaction");
        }
      }
      if(r.kind==="composition"&&r.ends[1].propertyId&&ref(lib,r.ends[1].propertyId)?.ownerId!==r.ends[0].classifierId)fail("Whole classifier must match the authoritative role owner");
      update("relationships",r.id,toMRecord(r,original));
    }else if(command.type==="delete-relationship"){
      const r=before.records.find(r=>r.id===command.id);
      if(r.ends.some(e=>e.propertyId))fail("Linked-role deletion must be explicitly handled by N; hide remains available");
      edits.push({op:"delete",collection:"relationships",id:r.id});
      if((lib.generalizationSets??[]).some(g=>g.relationshipIds.includes(r.id)))fail("Generalization-set deletion requires M's set transaction");
      const stored=oldView.sRelationshipView??{};
      update("views",viewId,{sRelationshipView:{...stored,links:after.view.links,branches:after.view.branches??[],hidden:(stored.hidden??[]).filter(id=>id!==r.id)}});
    }else fail("Unsupported authoritative command");
    const next=model.transact(lib,edits);
    // Validate the resulting projection before returning any change to the host.
    projectM(model,next,viewId);
    return next;
  }
  return {projectM,applyM};
}
export const mAdapter = makeMAdapter(engine, commands);
