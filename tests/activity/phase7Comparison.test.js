import { it, expect } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { editData } from '../../src/activity/semanticData';
const uml = loadActivityLib('uml-bridge.js'), model = loadActivityLib('model.js');
import rows from './phase7Cases.cjs';
const errors={
  '7.3':/Boolean test output/,'7.5':/Invalid collection reference/,'8.2':/requires an ID/,
  '8.3':/Missing or duplicate interrupt exit/,'8.4':/Invalid library handler/,
  '8.5':/requires an ID/,'8.6':/requires an ID/,'9.3':/Invalid specialized/
};
function round(doc,projection){
  const file=JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection)));
  const loaded=restoreActivity(file,uml);
  for(const layout of ['smart','structured']){
    const fresh=model.prepare(freshActivity(loaded,layout,uml)).doc;
    verifyActivityPreview(fresh,loaded);
    expect(loaded.graph).toEqual(projection.graph);
    const svg=uml.exportSVG(model.toDrawing(fresh));
    expect(svg).toContain('<svg');
    expect(svg).not.toMatch(/NaN|Infinity/);
  }
}
function assertBinding(id,arm,doc){
  const n=doc.nodes.find(n=>n.id==='n1'),first=doc.edges.find(e=>e.id==='e1');
  if(id==='4.8'||arm==='B'&&['4.2','9.3'].includes(id)){
    expect(n.invocation.kind).toBe('operation');
    if(arm==='A')expect(n.invocation).toMatchObject({operationRefId:'op4',signature:'send(Box)'});
    else {
      expect(n.invocation.operationRefId).toBe('OP1');
      expect(n.invocation.signature).toBe(arm==='B'?'Sensor.read(channel)':undefined);
      expect(doc.nodes.filter(n=>n.libraryBinding).map(n=>n.usageId)).toEqual(['S1','S2','S3']);
    }
  }else if(id==='4.2'){
    expect(n).toMatchObject({type:'call',invocation:{kind:'behavior',reference:arm==='C'?'iCall':'Pack',
      arguments:['order'],returnValue:'box'}});
  }else if(id==='7.3'){
    const c=doc.regions.find(r=>r.id==='quote').conditional.clauses;
    expect(c.map(r=>r.bindings.length)).toEqual([2,2]);
    if(arm==='B')expect(c.map(r=>r.conditionId)).toEqual(['C1','C2']);
  }else if(id==='7.5'){
    expect(doc.nodes.filter(n=>n.boundary).map(n=>n.boundary.collectionId)).toEqual(['left','right']);
  }else if(id==='8.3'){
    expect(first).toMatchObject({kind:'interrupt',triggerUsageId:arm==='B'?'S1':'n1',interruptRegionId:'group'});
  }else if(id==='9.3'){
    expect(n.specialAction).toMatchObject({kind:'createObject',target:'B2',pinId:n.pins[0].id});
  }else{
    expect(first.handler.kind).toBe({'8.2':'interrupt','8.4':'region','8.5':'accept','8.6':'catch'}[id]);
    if(arm==='B')expect(first.handler.targetId).toBe(id==='8.4'?'C1':id==='8.6'?'B2':'I1');
    if(id==='8.4')expect(doc.regions.some(r=>r.id===first.from)).toBe(true);
    if(id==='8.5')expect(doc.edges.some(e=>e.kind==='interrupt')).toBe(false);
    if(id==='8.6')expect(doc.nodes.find(n=>n.id===first.to).pins.find(p=>p.id===first.targetPin).type).toBe('B2');
  }
}
it.each(rows)('independent $id$arm',({p,id,arm})=>{
  const create=()=>generateActivityProjection(p,'smart',uml);
  if(arm==='C'&&errors[id]){
    expect(create).toThrow(errors[id]);
    return;
  }
  const {input,projection}=create();
  const doc=model.prepare(input).doc;
  verifyActivityPreview(doc,projection);
  assertBinding(id,arm,doc);
  round(doc,projection);
  if(projection.path==='handlers'){
    // A handler is bound to PA scope. Editing just the drawing must not be
    // a back door for adding, deleting or rewiring a handler definition.
    for(const change of ['add','remove','rewire']){
      const draft=structuredClone(doc);
      const flow=draft.edges.find(e=>e.handler);
      if(change==='remove')model.deleteEdge(draft,flow.id);
      else if(change==='add')draft.edges.push({...flow,id:'duplicate'});
      else flow.to=flow.from;
      expect(()=>verifyActivityPreview(draft,projection)).toThrow(/Handler scope/);
    }
    return;
  }
  const draft=structuredClone(doc);
  const node=draft.nodes.find(n=>n.id==='n1');
  if(id==='7.3'){
    const r=draft.regions.find(r=>r.id==='quote');
    const clauses=r.conditional;
    delete r.conditional;
    const removed=editData(projection,draft);
    r.conditional=clauses;
    const b=clauses.clauses[1].bindings;
    [b[0].result,b[1].result]=[b[1].result,b[0].result];
    round(draft,editData(removed,draft));
  }else if(id==='7.5'){
    const old=draft.nodes.find(n=>n.id==='items');
    const flow=draft.edges.find(e=>e.from===old.id);
    const added={...old,id:'extra',boundary:{...old.boundary,collection:'extra'}};
    const pin={...node.pins.find(p=>p.dir==='in'),id:'sensor2',name:'second'};
    node.pins.push(pin);
    draft.nodes.push(added);
    draft.edges.push({...flow,id:'secondInput',from:'extra',targetPin:pin.id});
    const created=editData(projection,draft);
    const extra=draft.edges.at(-1);
    [flow.targetPin,extra.targetPin]=[extra.targetPin,flow.targetPin];
    const swapped=editData(created,draft);
    round(draft,swapped);
    model.deleteNode(draft,'extra');
    round(draft,editData(swapped,draft));
  }else if(id==='8.3'){
    const edge=draft.edges.find(e=>e.id==='e1');
    const binding={...edge};
    edge.kind='control';
    delete edge.interruptRegionId;
    delete edge.triggerUsageId;
    const cleared=editData(projection,draft);
    Object.assign(edge,binding);
    const rebound=editData(cleared,draft);
    expect(rebound.graph).toEqual(projection.graph);
    edge.to=edge.from;
    expect(()=>editData(rebound,draft)).toThrow();
  }else{
    // Delete and reconstruct the same invocation/special node by stable
    // identity. A new ID must not silently claim an existing usage.
    const edges=draft.edges.filter(e=>e.from===node.id||e.to===node.id);
    model.deleteNode(draft,node.id);
    const removed=editData(projection,draft);
    model.addNode(draft,node);
    for(const e of edges)model.addEdge(draft,e.from,e.to,e);
    const restored=editData(removed,draft);
    const out=draft.edges.find(e=>e.from===node.id);
    const next=model.addNode(draft,{id:'other',x:400,y:300,type:'action',label:'Next',lane:node.lane});
    out.to=next.id;
    round(draft,editData(restored,draft));
  }
});
it.each(['behavior','special'])('positive StationLab schema extension %s',kind=>{
  const project=structuredClone(rows.find(r=>r.id==='4.2'&&r.arm==='B').p);
  project.context.library.interactions=[kind==='behavior'
    ? {id:'I1',name:'Read',behavior:{reference:'Acquire'},arguments:['port'],returnValue:'value',
        ad:{inputs:['port : Port'],outputs:['value : Sample']}}
    : {id:'I1',name:'Create',receiverTypeId:'B2',ad:{kind:'createObject',outputs:['sensor : Sensor']}}];
  const {input,projection}=generateActivityProjection(project,'smart',uml);
  const doc=model.prepare(input).doc;
  const second=doc.nodes.find(n=>n.usageId==='S2');
  if(kind==='behavior')expect(second.invocation).toMatchObject({reference:'Acquire',arguments:['port'],returnValue:'value'});
  else expect(second.specialAction.target).toBe('B2');
  round(doc,projection);
});

it.each(['I1','iCancel'])('keeps the second usage of repeated %s as the actual trigger',token=>{
  const {library}=structuredClone(rows.find(r=>r.id==='8.2'&&r.arm==='B').p.context);
  const source='([interrupt['+token+': iRecover . C]]: '+token+' . C)';
  const context={interactions:{},library,options:{regionConditions:{}}};
  for(const [index,usage] of library.usages.entries()){
    usage.sites.push({diagram:'AD',element:'n'+(index+1),id:'S'+(index+4),localId:token});
  }
  const create=()=>generateActivityProjection({name:'Two sites',source,context},'smart',uml);
  const {input,projection}=create();
  const doc=model.prepare(input).doc;
  const e=doc.edges.find(edge=>edge.kind==='interrupt');
  expect(e.handler).toMatchObject({kind:'interrupt',targetId:'I1',triggerNodeId:'n2'});
  const sites=doc.nodes.filter(n=>n.libraryBinding).map(n=>n.libraryBinding);
  expect(sites).toMatchObject([{siteId:'S4',usageId:'U1',conditionId:'C1'},{siteId:'S5',usageId:'U2',conditionId:'C2'}]);
  expect(doc.nodes.find(n=>n.id===e.handler.triggerNodeId).usageId).toBe('S5');
  round(doc,projection);
  context.options.handlerEvents={[e.id]:'other'};
  expect(create).toThrow(/Event does not match usage S5/);
  delete context.options.handlerEvents;
  if(token==='iCancel'){
    library.interactions.push({id:token,name:'Other'});
    expect(create).toThrow(/Conflicting event identity/);
    library.interactions.pop();
  }
  library.usages[1].sites.at(-1).localId='other';
  expect(create).toThrow(/Invalid library site/);
});
