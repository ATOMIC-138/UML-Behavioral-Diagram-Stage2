import {expect,it} from 'vitest';
import {emptyLibrary,readLibrary} from '../../src/shared/libraries/model';
import {planReassignment,confirmReassignmentPlan,replayReassignmentPlan} from '../../src/shared/libraries/reassignment';
import {planSharedDefinitionEdit} from '../../src/shared/libraries/sharedDefinitionEdit';
import {stageNativeReassignment} from '../../src/shared/libraries/activityReassignmentProject';
import {stableDrawing} from '../../src/shared/libraries/activityReassignment';
import {capture,emptySession,saveView,asWork,materialize,resolveRevision} from '../../src/shared/namedViews/store';
import {computeInitialLayout} from '../../src/sequence/layout/layoutEngine.js';
import {prepareNavigation} from '../../src/sequence/editor/hierarchyState.js';
import {serializeLayout} from '../../src/sequence/persistence/storage.js';
import {prettyToRaw} from '../../src/sequence/pretty/adapter.js';
import {officialInput} from '../../fixtures/afo/officialLibrary.js';
import {exportDocument,loadSavedDocument} from '../../src/model/serialization';
import {linear} from '../fixtures/hierarchy';
import {toSmdTransition} from '../../src/shared/interaction/adapters';
import type {Canvas} from '../../src/shared/libraries/occurrences';
import type {LiveView} from '../../src/shared/namedViews/types';

const view:LiveView={camera:{scale:1,pan:{x:0,y:0},canvas:{width:800,height:600},center:{x:400,y:300},scroll:[]}};
const targets={interactionId:'I2',conditionId:'C2'};
function setup(){
  const library=readLibrary({...emptyLibrary('L'),interactions:[{id:'I1',name:'Initial'},{id:'I2',name:'Replacement'}],
    conditions:[{id:'C1',guard:'old',triggers:[]},{id:'C2',guard:'new',triggers:[{kind:'after',expression:'5',unit:'s'}]}],
    usages:[{id:'U',interactionId:'I1',conditionId:'C1',wrapper:null,sites:[
      {id:'SD-site',diagram:'SD',diagramId:'SD1',element:'m1'},
      {id:'SM-site',diagram:'SMD',diagramId:'SM1',element:'S1-S2'}]}]});
  const model=prepareNavigation(computeInitialLayout({diagramId:'SD1',lifelines:[{id:'a',label:'A'},{id:'b',label:'B'}],messages:[
    {id:'m1',interaction:'local',siteId:'SD-site',sender:'a',receiver:'b',type:'synchronous',label:'Initial',guard:'old'},
    {id:'m2',interaction:'local',sender:'b',receiver:'a',type:'synchronous',label:'Untouched',guard:'local'}],fragments:[],references:[],activations:[],notes:[]}));
  const sd=JSON.parse(serializeLayout(model));
  const doc=linear();
  doc.metadata={modelId:'SM1'};
  doc.edges[0]={...doc.edges[0],...toSmdTransition({id:'local',name:'Initial',guard:'old',smd:{inheritedGuards:['outer'],inheritedSources:['region']},extra:{attributes:{librarySiteId:'SM-site'}}}),label:'Initial'};
  const sm=JSON.parse(exportDocument(loadSavedDocument(exportDocument(doc))));
  const canvases:Canvas[]=[{kind:'sequence',key:'sequence',location:'SD live',drawing:sd},{kind:'state-machine',key:'state-machine',location:'SMD live',drawing:sm}];
  return {library,sd,sm,inspection:{canvases,issues:[]}};
}
it('stages SD and SMD native use edits together and retains sibling messages, routing, sites and typed triggers',()=>{
  const {library,sd,sm,inspection}=setup();
  const before=structuredClone(inspection);
  const plan=planReassignment(library,'U',targets,inspection);
  const checked=confirmReassignmentPlan(library,plan.transaction,inspection);
  const sequence=checked.canvasUpdates.find(u=>u.key==='sequence')!.after as any;
  const state=checked.canvasUpdates.find(u=>u.key==='state-machine')!.after as any;
  expect(sequence.messages[0]).toMatchObject({id:'m1',siteId:'SD-site',label:'Replacement',guard:'new',y:sd.messages[0].y});
  expect(sequence.messages[1]).toEqual(sd.messages[1]);
  const restored=loadSavedDocument(JSON.stringify(state));
  expect(restored.edges[0]).toMatchObject({id:'S1-S2',guard:'new',triggerEvents:[{kind:'after',expression:'5',unit:'s'}],
    interaction:{condition:{inheritedGuards:['outer'],inheritedSources:['region']},behavior:{name:'Replacement',attributes:{librarySiteId:'SM-site'}}}});
  expect(restored.nodes).toEqual(loadSavedDocument(JSON.stringify(sm)).nodes);
  expect(state.edges[1]).toEqual(sm.edges[1]);
  expect(inspection).toEqual(before);
  const updated={...inspection,canvases:inspection.canvases.map(c=>({...c,drawing:c.kind==='state-machine'?JSON.parse(exportDocument(restored)):checked.canvasUpdates.find(u=>u.key===c.key)!.after}))};
  const undo=replayReassignmentPlan(checked.candidate,plan.transaction,'undo',updated);
  expect(undo.candidate).toEqual(library);
  expect(undo.canvasUpdates.find(u=>u.key==='sequence')!.after).toEqual(stableDrawing(sd));
  expect(undo.canvasUpdates.find(u=>u.key==='state-machine')!.after).toEqual(stableDrawing(sm));
  expect(replayReassignmentPlan(undo.candidate,plan.transaction,'redo',inspection).candidate).toEqual(checked.candidate);
});
it('updates the managed PA Sequence message cache and only the selected sites',()=>{
  const source=officialInput();
  const library=readLibrary(source.model.library);
  const usage=library.usages[0];
  for(const u of library.usages) (u.sites as any[]).forEach((site,i)=>site.ordinal=i);
  const behavior=library.interactions.find(r=>r.id===usage.interactionId)!;
  library.interactions.push({...behavior,id:'new-behavior',name:'Replacement'});
  const drawing=JSON.parse(serializeLayout(prepareNavigation(computeInitialLayout(prettyToRaw(source)))));
  const inspection={canvases:[{kind:'sequence' as const,key:'sequence',location:'SD',drawing}],issues:[]};
  // i1 owns both first repeated calls in this fixture; all same-token sites move together.
  const planned=planReassignment(library,usage.id,{interactionId:'new-behavior',conditionId:null},inspection);
  const updated=planned.canvasUpdates[0].after as any;
  for(const site of usage.sites as any[]) expect(updated.messages.find((m:any)=>m.siteId===site.id)).toMatchObject({interaction:'new-behavior'});
  expect(updated.meta.context.interactions['new-behavior']).toMatchObject({label:'Replacement'});
  expect(updated.messages.at(-1)).toEqual(drawing.messages.at(-1));
});
it('stages named and parked Sequence revisions while preserving their camera and focus',()=>{
  const {library,sd,sm,inspection}=setup();
  let session=emptySession();
  session=saveView(session,capture(session,'sequence',sd,view),'Saved SD');
  const saved=session.views[0];
  session={...session,parked:[{id:'parked',work:asWork(saved)}]};
  const drawing=materialize(resolveRevision(session,saved),asWork(saved));
  inspection.canvases.push({kind:'sequence',key:'view:'+saved.id,location:'Saved SD',drawing},{kind:'sequence',key:'parked:parked',location:'Parked SD',drawing});
  const plan=planReassignment(library,'U',targets,inspection);
  const changes:string[]=[];
  const staged=stageNativeReassignment(session,plan.canvasUpdates,{sequence:{drawing:sd,view,prepare:()=>()=>{changes.push('SD');}},'state-machine':{drawing:sm,view,prepare:()=>()=>{changes.push('SMD');}}});
  expect(changes).toEqual([]);
  expect(staged.session.views[0].display).toEqual(saved.display);
  expect(staged.session.views[0].camera).toEqual(saved.camera);
  expect(staged.session.parked[0].work.revisionId).toBe(staged.session.views[0].revisionId);
  expect(staged.session.views[0].revisionId).not.toBe(saved.revisionId);
  staged.commit();expect(changes).toEqual(['SD','SMD']);
});
it('refuses an independent guard or stale target definitions before mutating any view',()=>{
  const {library,inspection}=setup();
  const planned=planReassignment(library,'U',targets,inspection);
  (inspection.canvases[0].drawing.messages as any[])[0].guard='independent';
  expect(()=>planReassignment(library,'U',targets,inspection)).toThrow(/independent local edit/);
  const updated={...inspection,canvases:inspection.canvases.map(c=>({...c,drawing:planned.canvasUpdates.find(u=>u.key===c.key)!.after}))};
  planned.candidate.interactions[1].name='Changed later';
  expect(()=>replayReassignmentPlan(planned.candidate,planned.transaction,'undo',updated)).toThrow(/target records changed/);
});

it('updates one central condition in SD and SMD, not their unrelated elements',()=>{
  const {library,inspection}=setup();
  const next=structuredClone(library);
  next.conditions[0].guard='edited centrally';
  const plan=planSharedDefinitionEdit(library,next,'conditions','C1',inspection);
  expect(plan.impact).toHaveLength(2);
  expect((plan.canvasUpdates[0].after.messages as any[])[0].guard).toBe('edited centrally');
  expect((plan.canvasUpdates[1].after.edges as any[])[0].guard).toBe('edited centrally');
  expect(plan.candidate.usages).toEqual(library.usages);
});
it('updates a shared definition once across multiple managed SD usage rows',()=>{
  const source=officialInput(),library=readLibrary(source.model.library);
  for(const u of library.usages) (u.sites as any[]).forEach((site,i)=>site.ordinal=i);
  const drawing=JSON.parse(serializeLayout(prepareNavigation(computeInitialLayout(prettyToRaw(source)))));
  const next=structuredClone(library);
  next.interactions[0].name='Shared rename';
  const plan=planSharedDefinitionEdit(library,next,'interactions','read',{canvases:[{kind:'sequence',key:'sequence',location:'SD',drawing}],issues:[]});
  expect(plan.canvasUpdates).toHaveLength(1);
  const updated=plan.canvasUpdates[0].after as any;
  expect(updated.messages.map((m:any)=>m.label)).toEqual(['Shared rename','Shared rename','Shared rename']);
  expect(updated.messages.map((m:any)=>m.siteId)).toEqual(drawing.messages.map((m:any)=>m.siteId));
  expect(updated.meta.context.interactions.read.label).toBe('Shared rename');
});
