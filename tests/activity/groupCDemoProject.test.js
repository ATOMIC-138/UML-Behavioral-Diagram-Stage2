import { expect,it } from 'vitest';
import { readFileSync,writeFileSync } from 'node:fs';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { saveActivity,restoreActivity } from '../../src/activity/semanticPersistence';
import { computeInitialLayout } from '../../src/sequence/layout/layoutEngine.js';
import { prettyToRaw } from '../../src/sequence/pretty/adapter.js';
import { prepareNavigation } from '../../src/sequence/editor/hierarchyState.js';
import { serializeLayout,isValidLayoutModel } from '../../src/sequence/persistence/storage.js';
import { exportDocument,loadSavedDocument } from '../../src/model/serialization';
import { toSmdTransition } from '../../src/shared/interaction/adapters';
import { readLibrary,libraryIssues } from '../../src/shared/libraries/model';
import { decodeProjectFile } from '../../src/shared/projectDocument';
import { planSharedDefinitionEdit } from '../../src/shared/libraries/sharedDefinitionEdit';
import { occurrenceIndex } from '../../src/shared/libraries/occurrences';
import * as B from '../../src/bdd/integration.mjs';
import { newLibrary } from '../../src/bdd/structureModel.mjs';
import { newInternalBlock } from '../../src/ibd/model';
import { toIbdModel,contextView } from '../../src/ibd/canonical';
import { generateIbd } from '../../src/ibd/derived/generate';
import example from '../../examples/group-c-libraries/LibraryExample.json';

const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
const path=new URL('../../examples/group-c-libraries/StationDemo.project.json',import.meta.url);

function makeDemo() {
  const library=readLibrary(example);
  library.libraryId='StationDemo';
  library.interactions[0].sd={messageSort:'synchronous'};
  const participants=[{id:'control',label:'Control'},{id:'left-line',label:'left : Sensor'},{id:'right-line',label:'right : Sensor'}];
  for(const usage of library.usages) for(const site of usage.sites) {
    site.bindings={...site.bindings,caller:'control',callee:site.bindings.roleId==='left'?'left-line':'right-line',arguments:['channel']};
  }
  library.usages.push({id:'U3',name:'SMD local read',interactionId:'I1',conditionId:'C1',wrapper:null,
    sites:[{id:'SMD-site',diagram:'SMD',diagramId:'station-smd',element:'read-edge',localId:'read-local'}]});
  const process=library.processes[1];
  process.context={participants};
  const adProjection=generateActivityProjection({name:process.name,source:process.expression,
    context:{interactions:{},library,processId:process.id}},'smart',uml);
  const activity=saveActivity(model.serialize(model.prepare(adProjection.input).doc),adProjection.projection);
  const sequence=JSON.parse(serializeLayout(prepareNavigation(computeInitialLayout(prettyToRaw({
    diagramId:'station-sd',algebra:process.expression,model:{participants,processId:process.id,library}
  })))));
  const edge={id:'read-edge',source:'ready',target:'done',waypoints:[],label:'Read sensor',
    ...toSmdTransition({id:'read-local',name:'Read sensor',guard:'enabled',signature:'Sensor.read(channel)',operationRefId:'OP1',extra:{attributes:{librarySiteId:'SMD-site'}}})};
  const stateMachine=JSON.parse(exportDocument({schemaVersion:'1.1',layoutApplied:true,
    metadata:{modelId:'station-smd',referenceDefinitions:[]},meta:{name:'Station read'},
    nodes:[{id:'ready',label:'Ready',x:40,y:80,width:100,height:48,regionId:null},{id:'done',label:'Done',x:350,y:80,width:100,height:48,regionId:null}],
    edges:[edge],regions:[]}));
  const structure=newLibrary();
  for(const row of library.structure) {
    const {recordFamily,...record}=row;
    structure[recordFamily].push(record);
  }
  structure.views.push({id:'station-bdd',name:'Station Structure',scope:{kind:'all'},geometry:{}});
  const canonical=B.createIBDContext(B.read(JSON.stringify(structure)),'station-ibd','B1');
  return {format:'uml-behavioral-project',version:1,activeDiagram:'activity',diagrams:{
    'state-machine':stateMachine,sequence,activity,'block-definition':canonical,
    'internal-block':{...newInternalBlock(),mnsUseLegacy:false}},
    sharedLibraries:{exchange:library,structure:canonical}};
}
it('provides a reproducible combined project with three linked behavioral views and both structure views',()=>{
  if(process.env.GROUP_C_DEMO_WRITE==='1') writeFileSync(path,JSON.stringify(makeDemo(),null,2)+'\n');
  const {project}=decodeProjectFile(JSON.parse(readFileSync(path,'utf8')));
  const library=readLibrary(project.sharedLibraries.exchange);
  expect(libraryIssues(library)).toEqual([]);
  const {sequence,activity,'state-machine':sm}=project.diagrams;
  expect(isValidLayoutModel(sequence)).toBe(true);
  expect(restoreActivity(activity,uml).path).toBe('data');
  expect(loadSavedDocument(JSON.stringify(sm)).edges[0].id).toBe('read-edge');
  const canonical=B.read(JSON.stringify(project.sharedLibraries.structure));
  const scene=generateIbd(toIbdModel(canonical),contextView(canonical.ibdContexts[0]));
  expect(scene.parts.map(p=>p.label)).toEqual(expect.arrayContaining(['left : Sensor','right : Sensor']));
  expect(B.featureLines(canonical,'B2','station-bdd').join(' ')).toContain('read(');
  const canvases=[{kind:'sequence',key:'sequence',location:'SD',drawing:sequence},
    {kind:'activity',key:'activity',location:'AD',drawing:activity},{kind:'state-machine',key:'state-machine',location:'SMD',drawing:sm}];
  expect(occurrenceIndex(library,canvases).get('I1').issues).toEqual([]);
  const edited=structuredClone(library);
  edited.conditions.find(c=>c.id==='C1').guard='enabledAgain';
  const plan=planSharedDefinitionEdit(library,edited,'conditions','C1',{canvases,issues:[]});
  expect(plan.canvasUpdates.map(u=>u.key).sort()).toEqual(['activity','sequence','state-machine']);
});
