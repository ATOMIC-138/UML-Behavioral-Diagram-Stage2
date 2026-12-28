import {it,expect} from 'vitest';
import {loadActivityLib} from './loadActivityLib';
import {generateActivityProjection} from '../../src/activity/semanticIntegration';
import {saveActivity,restoreActivity} from '../../src/activity/semanticPersistence';
import {emptyLibrary,readLibrary,mergeLibrary,exportRecords,libraryIssues} from '../../src/shared/libraries/model';
import {captureActivityConstraints,restoreActivityConstraints} from '../../src/shared/libraries/activityConstraints';
const uml=loadActivityLib('uml-bridge.js'),model=loadActivityLib('model.js');
const source='i1 . i1 . i1 . C';
function lib(){return readLibrary({...emptyLibrary('ADlib'),interactions:[{id:'I',name:'Same'}],processes:[{id:'P',name:'Run',expression:source,references:[]}],usages:[{id:'U',interactionId:'I',conditionId:null,wrapper:null,sites:[0,1,2].map(i=>({id:'S'+(i+1),processId:'P',token:'i1',ordinal:i,start:i*5,end:i*5+2}))}]});}
function gen(library,options){return generateActivityProjection({source,context:{library,processId:library.processes[0].id,interactions:{},...(options?{options}: {})}},'smart',uml);}
it('captures the second equal-label occurrence and restores an actual interrupt region and exit after partial exchange',()=>{
 const library=lib();
 const base=gen(library).input;
 const a=base.nodes.find(n=>n.usageId==='S1'),b=base.nodes.find(n=>n.usageId==='S2'),c=base.nodes.find(n=>n.usageId==='S3');
 const exit=base.edges.find(e=>e.from===b.id&&e.to===c.id);
 const options={dataBindings:{nodes:[],edges:[],structured:[{id:'protected',kind:'interruptible',members:[a.id,b.id]}],interruptBindings:[{regionId:'protected',exitEdgeId:exit.id,triggerUsageId:'S2'}]}};
 const {input,projection}=gen(library,options);
 const drawing=saveActivity(model.serialize(model.prepare(input).doc),projection);
 const result=captureActivityConstraints(library,drawing);
 expect(result.warnings).toEqual([]);
 expect(result.library.usages[0].sites[1].activityInterrupts).toMatchObject([{occurrenceId:'S2',memberOccurrenceIds:['S1','S2'],sourceOccurrenceId:'S2',targetOccurrenceId:'S3'}]);
 expect(result.library.usages[0].sites[0].activityInterrupts).toBeUndefined();
 const partial=exportRecords(result.library,['S2']);
 expect(libraryIssues(partial)).toEqual([]);
 const imported=mergeLibrary(emptyLibrary('recipient'),partial,new Map());
 const restored=gen(imported);
 expect(restored.input.edges.filter(e=>e.kind==='interrupt')).toMatchObject([{from:b.id,to:c.id,triggerUsageId:'S2',interruptRegionId:'protected'}]);
 expect(restored.input.regions.find(r=>r.id==='protected').members).toEqual([a.id,b.id]);
 const saved=saveActivity(model.serialize(model.prepare(restored.input).doc),restored.projection);
 expect(restoreActivity(saved,uml).path).toBe('data');
 expect(result.library.usages[0].sites[1].activityInterrupts[0].occurrenceId).toBe('S2');
 const prior=structuredClone(result.library);prior.libraryId='copy';prior.processes[0].description='existing';prior.usages[0].name='existing';
 const copied=mergeLibrary(prior,partial,new Map([['P','copy'],['U','copy']]));
 const copiedProcess=copied.processes.find(p=>p.id!=='P');
 const copySites=copied.usages.find(u=>u.id!=='U').sites;
 const mapping=new Map(copied.importSources.find(s=>s.recordId==='U').occurrences.map(p=>[p.sourceId,p.localId]));
 const record=copySites.find(s=>s.id===mapping.get('S2')).activityInterrupts[0];
 expect(record).toMatchObject({processId:copiedProcess.id,occurrenceId:mapping.get('S2'),memberOccurrenceIds:[mapping.get('S1'),mapping.get('S2')],sourceOccurrenceId:mapping.get('S2'),targetOccurrenceId:mapping.get('S3')});
 expect(libraryIssues(copied)).toEqual([]);
 const missing=structuredClone(base);missing.nodes=missing.nodes.filter(n=>n.usageId!=='S3');const untouched=structuredClone(missing);
 expect(()=>restoreActivityConstraints(missing,{library:result.library,processId:'P'})).toThrow(/Missing or ambiguous/);
 expect(missing).toEqual(untouched);
});
it('rebases a native exit using its stable source and target sites and rejects another process or ambiguous native edge',()=>{
 const library=lib();
 library.usages[0].sites[1].activityInterrupts=[{processId:'P',occurrenceId:'S2',regionId:'protected',exitEdgeId:'old',memberOccurrenceIds:['S1','S2'],sourceOccurrenceId:'S2',targetOccurrenceId:'S3'}];
 const input=structuredClone(gen(lib()).input);
 const names=new Map(input.nodes.map(n=>[n.id,'new-'+n.id]));
 for(const n of input.nodes)n.id=names.get(n.id);
 for(const e of input.edges){e.id='new-'+e.id;e.from=names.get(e.from);e.to=names.get(e.to);}
 const duplicate=structuredClone(input),a=input.nodes.find(n=>n.usageId==='S2'),b=input.nodes.find(n=>n.usageId==='S3');
 duplicate.edges.push({...duplicate.edges.find(e=>e.from===a.id&&e.to===b.id),id:'duplicate'});
 expect(()=>restoreActivityConstraints(duplicate,{library,processId:'P'})).toThrow(/ambiguous/);
 expect(restoreActivityConstraints(input,{library,processId:'P'})).toBe(true);
 expect(input.edges.find(e=>e.kind==='interrupt')).toMatchObject({from:a.id,to:b.id,triggerUsageId:'S2'});
 const cross=structuredClone(library);cross.processes.push({id:'P2',name:'Other',expression:'',references:[]});cross.usages[0].sites[2].processId='P2';
 expect(libraryIssues(cross)).toContain('S2.activityInterrupts: occurrence not in the same process S3');
});

import interruptDemo from '../../examples/group-c-libraries/InterruptLibrary.json';
it('opens the distributed interrupt example as a native Activity data projection',()=>{
 const {input,projection}=gen(readLibrary(interruptDemo));
 expect(projection.path).toBe('data');
 expect(input.edges.filter(e=>e.kind==='interrupt')).toMatchObject([{triggerUsageId:'S2',interruptRegionId:'protected'}]);
 expect(input.regions.find(r=>r.id==='protected').members).toHaveLength(2);
 expect(input.nodes.filter(n=>n.libraryBinding).map(n=>n.usageId)).toEqual(['S1','S2','S3']);
});
it('captures and reconstructs a designated edge traversal instead of treating it as an action trigger',()=>{
 const library=lib();const base=gen(library).input;
 const a=base.nodes.find(n=>n.usageId==='S1'),b=base.nodes.find(n=>n.usageId==='S2'),c=base.nodes.find(n=>n.usageId==='S3');
 const observer=base.edges.find(e=>e.from===a.id&&e.to===b.id),exit=base.edges.find(e=>e.from===b.id&&e.to===c.id);
 const options={dataBindings:{nodes:[],edges:[],structured:[{id:'protected',kind:'interruptible',members:[a.id,b.id]}],interruptBindings:[{regionId:'protected',exitEdgeId:exit.id,triggerEdgeId:observer.id}]}};
 const {input,projection}=gen(library,options);
 const result=captureActivityConstraints(library,saveActivity(model.serialize(model.prepare(input).doc),projection));
 expect(result.warnings).toEqual([]);
 const r=result.library.usages[0].sites[0].activityInterrupts[0];
 expect(r).toMatchObject({occurrenceId:'S1',observedSourceOccurrenceId:'S1',observedTargetOccurrenceId:'S2',observedEdgeId:observer.id});
 const imported=mergeLibrary(emptyLibrary('traversal'),exportRecords(result.library,['S1']),new Map());
 const restored=gen(imported).input.edges.find(e=>e.kind==='interrupt');
 expect(restored).toMatchObject({triggerEdgeId:observer.id,from:b.id,to:c.id});
 expect(restored.triggerUsageId).toBeUndefined();
});
