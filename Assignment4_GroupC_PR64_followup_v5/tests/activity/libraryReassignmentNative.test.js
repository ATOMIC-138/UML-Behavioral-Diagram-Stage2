import { expect,it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { saveActivity,restoreActivity } from '../../src/activity/semanticPersistence';
import { freshData } from '../../src/activity/semanticData';
import { readLibrary } from '../../src/shared/libraries/model';
import { planReassignment,confirmReassignmentPlan,replayReassignmentPlan } from '../../src/shared/libraries/reassignment';
import { stableDrawing } from '../../src/shared/libraries/activityReassignment';
import { planSharedDefinitionEdit } from '../../src/shared/libraries/sharedDefinitionEdit';
import { stageActivityReassignment } from '../../src/shared/libraries/activityReassignmentProject';
import { capture,emptySession,saveView,materialize,resolveRevision,asWork } from '../../src/shared/namedViews/store';
import example from '../../examples/group-c-libraries/LibraryExample.json';
const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
function setup(){
  const library=readLibrary(example);
  library.interactions.push({...library.interactions[0],id:'replacement',name:'Read again'});
  const process=library.processes[1];
  const {input,projection}=generateActivityProjection({name:'Acquire',source:process.expression,
    context:{interactions:{},library,processId:process.id}},'smart',uml);
  const drawing=saveActivity(model.serialize(model.prepare(input).doc),projection);
  return {library,drawing,inspection:{canvases:[{kind:'activity',key:'activity',location:'AD current',drawing}],issues:[]}};
}
const targets={interactionId:'replacement',conditionId:'C2'};
const view={camera:{scale:1,pan:{x:0,y:0},canvas:{width:800,height:600},center:{x:400,y:300},scroll:[]}};
it('updates native bindings, guard flows and both semantic/layout snapshots, with exact undo and redo',()=>{
  const {library,drawing,inspection}=setup();
  const original=structuredClone({library,drawing});
  const planned=planReassignment(library,'U1',targets,inspection);
  const confirmed=confirmReassignmentPlan(library,planned.transaction,inspection);
  const updated=confirmed.canvasUpdates[0].after;
  expect(updated.nodes.filter(n=>['S1','S3'].includes(n.usageId)).map(n=>n.libraryBinding)).toMatchObject([
    {siteId:'S1',interactionId:'replacement',conditionId:'C2'},{siteId:'S3',interactionId:'replacement',conditionId:'C2'}]);
  expect(updated.nodes.find(n=>n.usageId==='S2')).toEqual(drawing.nodes.find(n=>n.usageId==='S2'));
  expect(updated.edges.filter(e=>updated.nodes.some(n=>n.id===e.to&&['S1','S3'].includes(n.usageId))).map(e=>e.label)).toEqual(['[retryAllowed]','[retryAllowed]']);
  expect(updated.nodes.map(n=>[n.id,n.x,n.y])).toEqual(drawing.nodes.map(n=>[n.id,n.x,n.y]));
  const restored=restoreActivity(JSON.parse(JSON.stringify(updated)),uml);
  expect(freshData(restored,'smart').nodes.filter(n=>n.libraryBinding?.interactionId==='replacement')).toHaveLength(2);
  const normalized=saveActivity(model.serialize(model.prepare(updated).doc),restored);
  const nextInspection={...inspection,canvases:[{...inspection.canvases[0],drawing:normalized}]};
  const undone=replayReassignmentPlan(confirmed.candidate,planned.transaction,'undo',nextInspection);
  expect(undone.candidate).toEqual(library);
  expect(undone.canvasUpdates[0].after).toEqual(stableDrawing(drawing));
  const redone=replayReassignmentPlan(undone.candidate,planned.transaction,'redo',inspection);
  expect(redone.canvasUpdates[0].after).toEqual(updated);
  expect({library,drawing}).toEqual(original);
});
it('stages live and named Activity revisions without changing original session or camera',()=>{
  const {library,drawing,inspection}=setup();
  let session=emptySession();
  session=saveView(session,capture(session,'activity',drawing,view),'Overview');
  const named=session.views[0];
  session={...session,parked:[{id:'parked',work:asWork(named)}]};
  const saved=materialize(resolveRevision(session,named),asWork(named));
  inspection.canvases.push({kind:'activity',key:'view:'+named.id,location:'AD archived',drawing:saved},
    {kind:'activity',key:'parked:parked',location:'AD parked',drawing:saved});
  const plan=planReassignment(library,'U1',targets,inspection);
  let applied=false;
  const stage=stageActivityReassignment(session,plan.canvasUpdates,{drawing,view,prepare:(next,work)=>{
    expect(work.camera).toEqual(view.camera); expect(next.nodes.some(n=>n.libraryBinding?.interactionId==='replacement')).toBe(true);
    return ()=>{applied=true;};
  }});
  expect(applied).toBe(false);
  expect(stage.session.views[0].camera).toEqual(named.camera);
  expect(stage.session.views[0].id).toBe(named.id);
  expect(stage.session.views[0].revisionId).not.toBe(named.revisionId);
  expect(stage.session.parked[0].work.revisionId).toBe(stage.session.views[0].revisionId);
  expect(stage.session.parked[0].work.camera).toEqual(named.camera);
  const result=materialize(resolveRevision(stage.session,stage.session.views[0]),asWork(stage.session.views[0]));
  expect(restoreActivity(result,uml).graph.nodes.some(n=>n.libraryBinding?.interactionId==='replacement')).toBe(true);
  stage.commit(); expect(applied).toBe(true);
  expect(session.views[0]).toEqual(named);
});
it('rejects a stale native snapshot, unsupported trigger changes and unrelated guard replacement',()=>{
  const {library,drawing,inspection}=setup();
  const plan=planReassignment(library,'U1',targets,inspection);
  drawing.nodes[0].x+=20;
  expect(()=>confirmReassignmentPlan(library,plan.transaction,inspection)).toThrow(/Preview again/);
  library.conditions[1].triggers=[{kind:'after',expression:'5s'}];
  expect(()=>planReassignment(library,'U1',targets,inspection)).toThrow(/trigger/);
  library.conditions[1].triggers=[];
  const target=drawing.nodes.find(n=>n.usageId==='S1');
  const e=drawing.edges.find(e=>e.to===target.id);
  e.label='[local]';
  drawing.activityData.graph.edges.find(x=>x.id===e.id).label=e.label;
  expect(()=>planReassignment(library,'U1',targets,inspection)).toThrow(/guard/);
});

it('refuses inconsistent native condition IDs on restoration',()=>{
  const {drawing}=setup();
  const node=drawing.nodes.find(n=>n.usageId==='S1');
  node.libraryBinding.conditionId='C2';
  drawing.activityData.graph.nodes.find(n=>n.id===node.id).libraryBinding.conditionId='C2';
  expect(()=>restoreActivity(drawing,uml)).toThrow(/Invalid occurrence/);
});

it('refreshes a shared Activity definition and its cached library across multiple usage rows',()=>{
  const {library,drawing,inspection}=setup();
  const next=structuredClone(library);
  next.interactions[0].name='Renamed';
  const plan=planSharedDefinitionEdit(library,next,'interactions','I1',inspection);
  expect(plan.canvasUpdates).toHaveLength(1);
  const updated=plan.canvasUpdates[0].after;
  expect(updated.nodes.filter(n=>n.libraryBinding?.interactionId==='I1').map(n=>n.label)).toEqual(['Renamed','Renamed','Renamed']);
  expect(updated.meta.source.context.library.interactions[0].name).toBe('Renamed');
  expect(restoreActivity(updated,uml).path).toBe('data');
  expect(updated.nodes.map(n=>[n.id,n.x,n.y])).toEqual(drawing.nodes.map(n=>[n.id,n.x,n.y]));
});
