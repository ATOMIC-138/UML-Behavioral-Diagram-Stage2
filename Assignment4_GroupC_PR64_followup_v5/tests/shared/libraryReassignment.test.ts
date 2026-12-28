import { describe, expect, it } from 'vitest';
import { emptyLibrary, exportRecords, readLibrary } from '../../src/shared/libraries/model';
import { locateSite } from '../../src/shared/libraries/interactionMigration';
import { occurrenceIndex, type Canvas } from '../../src/shared/libraries/occurrences';
import { confirmReassignment, planReassignment, replayReassignment } from '../../src/shared/libraries/reassignment';
import { linkedDefinition } from '../../src/shared/libraries/interaction';

const fixture = () => {
  const library = readLibrary({
    ...emptyLibrary('test'),
    interactions: [{id:'I1',name:'Initial'},{id:'I2',name:'Replacement'},{id:'I3',name:'Different',sd:{messageSort:'reply'}}],
    conditions: [{id:'C1',guard:'old',triggers:[]},{id:'C2',guard:'new',triggers:[{kind:'after',expression:'5s'}]}],
    processes: [{id:'P',name:'Main',expression:'u1',references:[]}],
    usages:[{id:'U',interactionId:'I1',conditionId:'C1',wrapper:{pre:'log()'},sites:[
      {id:'s1',diagram:'SD',diagramId:'D',element:'m'},
      {id:'s2',processId:'P',token:'u1',start:0,end:2,ordinal:0},
    ]}],
  });
  const canvases: Canvas[] = ['sequence','view:saved','parked:slot'].map(key => ({
    kind:'sequence',key,location:key,drawing:{diagramId:'D',messages:[{id:'m',siteId:'s1'}]},
  }));
  return {library,inspection:{canvases,issues:[]}};
};
const targets = {interactionId:'I2',conditionId:'C2'};
describe('verified library usage reassignment',()=>{
  it('previews all current, named, parked and PA occurrences, changes only foreign keys, and retains site identity',()=>{
    const {library,inspection}=fixture();
    const original=structuredClone(library);
    const {transaction,candidate}=planReassignment(library,'U',targets,inspection);
    expect(transaction.impact.map(e=>e.location)).toEqual(['PA · Main · P','sequence','view:saved','parked:slot']);
    expect(library).toEqual(original);
    expect(candidate.usages[0]).toEqual({...library.usages[0],...targets});
    expect(candidate.processes).toEqual(library.processes);
    expect(confirmReassignment(library,transaction,inspection)).toEqual(candidate);
    const linked=linkedDefinition(candidate,{id:'local',extra:{librarySiteId:'s1'}});
    expect(linked.name).toBe('Replacement');
    expect(linked.guard).toBe('new');
    expect(linked.smd?.triggers).toEqual(['after(5s)']);
    expect(occurrenceIndex(candidate,inspection.canvases).get('I2')?.entries).toHaveLength(4);
    expect(exportRecords(candidate,['U']).conditions[0].triggers).toEqual(candidate.conditions[1].triggers);
  });
  it('undoes and redoes without overwriting unrelated library edits',()=>{
    const {library,inspection}=fixture();
    const {transaction,candidate}=planReassignment(library,'U',targets,inspection);
    candidate.interactions.push({id:'independent',name:'Unrelated'});
    const undone=replayReassignment(candidate,transaction,'undo',inspection);
    expect(undone.usages).toEqual(library.usages);
    expect(undone.interactions.at(-1)?.id).toBe('independent');
    expect(replayReassignment(undone,transaction,'redo',inspection)).toEqual(candidate);
    candidate.usages[0].conditionId=null;
    expect(()=>replayReassignment(candidate,transaction,'undo',inspection)).toThrow(/changed/);
  });
  it('rejects stale previews and missing, ambiguous or unavailable locations',()=>{
    const {library,inspection}=fixture();
    const {transaction}=planReassignment(library,'U',targets,inspection);
    expect(()=>confirmReassignment(library,transaction,{...inspection,canvases:inspection.canvases.slice(0,1)})).toThrow(/changed/);
    const altered=structuredClone(library);
    altered.conditions[1].guard='changed';
    expect(()=>confirmReassignment(altered,transaction,inspection)).toThrow(/Preview again/);
    expect(()=>planReassignment(library,'U',targets,{canvases:[],issues:[]})).toThrow(/verified/);
    expect(()=>planReassignment(library,'U',targets,{...inspection,issues:['Unavailable revision']})).toThrow(/Unavailable/);
    const duplicate=structuredClone(inspection);
    (duplicate.canvases[0].drawing.messages as unknown[]).push({id:'duplicate',siteId:'s1'});
    expect(()=>planReassignment(library,'U',targets,duplicate)).toThrow(/ambiguous/);
  });
  it('blocks native Activity, incomplete legacy sites, incompatible projected targets and stale cached IDs atomically',()=>{
    const {library,inspection}=fixture();
    expect(()=>planReassignment(library,'U',{...targets,interactionId:'I3'},inspection)).toThrow(/semantic fields/);
    const cached=structuredClone(inspection);
    (cached.canvases[0].drawing.messages as Record<string,unknown>[])[0].libraryBinding={siteId:'s1',interactionId:'I1'};
    expect(()=>planReassignment(library,'U',targets,cached)).toThrow(/stale binding/);
    const usage=library.usages[0];
    (usage.sites as Record<string,unknown>[])[0].legacy=true;
    expect(()=>planReassignment(library,'U',targets,inspection)).toThrow(/native editor/);
    delete (usage.sites as Record<string,unknown>[])[0].legacy;
    (usage.sites as Record<string,unknown>[])[0].diagram='AD';
    expect(()=>planReassignment(library,'U',targets,inspection)).toThrow(/native editor/);
    const original=structuredClone(library);
    expect(()=>planReassignment(library,'U',{...targets,conditionId:'missing'},inspection)).toThrow();
    expect(library).toEqual(original);
  });
});


describe('extended safe reassignment', () => {
  it('changes semantic fields for PA-only uses without altering token, site, or other usages, and replays', () => {
    const {library} = fixture();
    library.usages[0].sites = (library.usages[0].sites as Record<string,unknown>[]).slice(1);
    const inspection = {canvases:[],issues:[]};
    const replacement = {...targets,interactionId:'I3'};
    const {transaction,candidate} = planReassignment(library,'U',replacement,inspection);
    expect(transaction.impact.map(e=>e.id)).toEqual(['s2']);
    expect(candidate.usages[0]).toEqual({...library.usages[0],...replacement});
    expect(candidate.processes).toEqual(library.processes);
    expect(linkedDefinition(candidate,{id:'u1',extra:{librarySiteId:'s2'}}).sd?.messageSort).toBe('reply');
    expect(replayReassignment(candidate,transaction,'undo',inspection)).toEqual(library);
    expect(replayReassignment(library,transaction,'redo',inspection)).toEqual(candidate);
  });
  it('detects a source change after preview and refuses unbound owner projections', () => {
    const {library}=fixture();
    library.usages[0].sites=(library.usages[0].sites as Record<string,unknown>[]).slice(1);
    const inspection={canvases:[],issues:[]};
    const {transaction}=planReassignment(library,'U',targets,inspection);
    library.processes[0].expression='u1 >> u2';
    expect(()=>confirmReassignment(library,transaction,inspection)).toThrow(/Preview again/);
    const canvas:Canvas={kind:'sequence',key:'sequence',location:'SD',drawing:{diagramId:'D',messages:[],
      meta:{context:{libraryLink:{libraryId:library.libraryId,processId:'P'}}}}};
    expect(()=>planReassignment(library,'U',targets,{canvases:[canvas],issues:[]})).toThrow(/no verified occurrence/);
  });
  it('rejects a PA reassignment that would create a conflicting token definition', () => {
    const {library} = fixture();
    const first=(library.usages[0].sites as Record<string,unknown>[])[1];
    library.usages[0].sites=[first];
    library.processes[0].expression='u1 >> u1';
    library.usages.push({id:'other',interactionId:'I1',conditionId:'C1',wrapper:null,
      sites:[{...first,id:'s3',start:6,end:8,ordinal:1}]});
    expect(()=>planReassignment(library,'U',{...targets,interactionId:'I3'},{canvases:[],issues:[]})).toThrow(/Conflicting/);
  });
  it.each(['sequence','state-machine'] as const)('reassigns exactly identified migrated %s dialog links with undo and redo', kind => {
    const {library}=fixture();
    const site={id:'s1',diagram:kind==='sequence'?'SD':'SMD',diagramId:'D',element:'m',legacy:true,localId:'local'};
    library.usages[0].sites=[site];
    const canvas:Canvas={kind,key:kind,location:kind,drawing:kind==='sequence'
      ? {diagramId:'D',messages:[{id:'m',interaction:'local'}]}
      : {metadata:{modelId:'D'},edges:[{id:'m',sourceInteractionId:'local'}]}};
    const inspection={canvases:[canvas],issues:[]};
    const original=structuredClone(inspection);
    const {transaction,candidate}=planReassignment(library,'U',targets,inspection);
    const resolve=(lib:typeof library) => linkedDefinition(lib,locateSite(lib,{id:'local'},kind==='sequence'?'sd':'smd','m','D'));
    expect(resolve(candidate)).toMatchObject({name:'Replacement',guard:'new'});
    expect(resolve(replayReassignment(candidate,transaction,'undo',inspection))).toMatchObject({name:'Initial',guard:'old'});
    expect(replayReassignment(library,transaction,'redo',inspection)).toEqual(candidate);
    expect(inspection).toEqual(original);
    if(kind==='sequence') canvas.drawing.messages=[{id:'m',interaction:'different'}];
    else canvas.drawing.edges=[{id:'m',sourceInteractionId:'different'}];
    expect(()=>planReassignment(library,'U',targets,inspection)).toThrow(/stale|verified/);
  });
});
