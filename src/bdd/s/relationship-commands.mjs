import { engine } from './relationship-engine.mjs';
function createCommands(engine){
  function impact(snapshot,id){
    return {definitionId:id,relationshipIds:snapshot.records.filter(r=>r.ends.some(e=>e.classifierId===id||e.ownerId===id)||r.associationBlockId===id||r.itemFlows?.some(f=>f.conveyedTypeIds.includes(id))).map(r=>r.id),note:"M/N must also check declaration, role, port, inheritance and IBD references before deleting a definition."};
  }
  function apply(snapshot,cmd){
    const s=engine.readSnapshot(snapshot),{records,definitions,view}=s;
    let next;
    switch(cmd.type){
      case "add": next={...s,records:engine.addRelationship(records,definitions,cmd.record)};break;
      case "edit": next={...s,records:engine.editRelationship(records,definitions,cmd.id,cmd.patch)};break;
      case "end": next={...s,records:engine.editEnd(records,definitions,cmd.id,cmd.endId,cmd.patch)};break;
      case "delete-relationship": {
        if(!records.some(r=>r.id===cmd.id))throw Error("Unknown relationship");
        const remaining=records.filter(r=>r.id!==cmd.id);
        const sets=s.sets.map(g=>({...g,relationshipIds:g.relationshipIds.filter(x=>x!==cmd.id)})).filter(g=>g.relationshipIds.length>=2);
        const branches=(view.branches??[]).map(g=>({...g,relationshipIds:g.relationshipIds.filter(x=>x!==cmd.id)})).filter(g=>g.relationshipIds.length>=2);
        next={...s,records:remaining,sets,view:{...view,branches}};break;
      }
      case "hide":case "reveal":{
        if(!records.some(r=>r.id===cmd.id)&&!definitions.some(d=>d.id===cmd.id))throw Error("Unknown view ID");
        const hidden=new Set(view.hidden??[]);if(cmd.type==="hide")hidden.add(cmd.id);else hidden.delete(cmd.id);
        next={...s,view:{...view,hidden:[...hidden]}};break;
      }
      case "box": next={...s,view:engine.editView(view,"boxes",cmd.id,cmd.patch)};break;
      case "link-view": next={...s,view:engine.editView(view,"links",cmd.id,cmd.patch)};break;
      case "sets": next={...s,sets:cmd.sets};break;
      case "branches": next={...s,view:{...view,branches:cmd.branches}};break;
      case "regenerate":next={...s,view:cmd.discardGeometry?engine.freshView(definitions,{},records):engine.freshView(definitions,view,records)};break;
      default:throw Error("Unknown command: "+cmd.type);
    }
    return engine.readSnapshot(next);
  }
  function makeHistory(initial){
    let state=engine.readSnapshot(initial),past=[],future=[];
    return {
      get snapshot(){return engine.readSnapshot(state)},
      get canUndo(){return !!past.length},get canRedo(){return !!future.length},
      dispatch(cmd){const next=apply(state,cmd);past.push(state);state=next;future=[];return this.snapshot},
      replace(next){const verified=engine.readSnapshot(next);past.push(state);state=verified;future=[];return this.snapshot},
      undo(){if(past.length){future.push(state);state=past.pop()}return this.snapshot},
      redo(){if(future.length){past.push(state);state=future.pop()}return this.snapshot}
    };
  }
  return {apply,impact,makeHistory};
}
export const commands = createCommands(engine);
