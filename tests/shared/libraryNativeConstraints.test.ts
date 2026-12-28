import {expect,it} from 'vitest';
import {emptyLibrary,exportRecords,libraryIssues,mergeLibrary,readLibrary,splitUsage} from '../../src/shared/libraries/model';
import {captureSequenceConstraints} from '../../src/shared/libraries/sequenceConstraints';
import {locateSite,migrateInteractions} from '../../src/shared/libraries/interactionMigration';
import {saveProcessRecord} from '../../src/shared/libraries/process';
import {linkedDefinition,publishInteraction} from '../../src/shared/libraries/interaction';

function native() {
  return { diagramId:'SD1',lifelines:[{id:'a'},{id:'b'}],fragments:[{id:'frame'}],
    messages:[{id:'m1',interaction:'read',sender:'a',receiver:'b',label:'Same'},{id:'m2',interaction:'read',sender:'a',receiver:'b',label:'Same'}],
    meta:{afo:{version:1,records:[{id:'O1',kind:'ordering',targets:[{kind:'message',id:'m1',end:'receive'},{kind:'message',id:'m2',end:'send'}],scope:{kind:'frame',id:'frame'}}]}} };
}

it('migrates real SD ordering endpoints and scope, not a third interaction, and copies their links',()=>{
  const drawing=native();
  const untouched=structuredClone(drawing);
  const {library,warnings}=migrateInteractions(emptyLibrary('original'),{sequence:drawing});
  expect(warnings).toEqual([]);
  expect(drawing).toEqual(untouched);
  expect(library.interactions).toHaveLength(1);
  expect(library.usages).toHaveLength(2);
  const [first,second]=library.usages.map(u=>(u.sites as any[])[0]);
  const ordering=first.sequenceOrderings[0];
  expect(ordering).toEqual({nativeOrderingId:'O1',diagramId:'SD1',beforeOccurrenceId:first.id,beforeEnd:'receive',beforeElement:'m1',
    afterOccurrenceId:second.id,afterEnd:'send',afterElement:'m2',scope:{kind:'frame',element:'frame'}});
  const partial=exportRecords(library,[first.id]);
  expect(partial.usages).toHaveLength(2);
  expect(libraryIssues(partial)).toEqual([]);
  const copy=mergeLibrary({...library,libraryId:'recipient',usages:library.usages.map(u=>({...u,name:'Existing'}))},partial,new Map(library.usages.map(u=>[u.id,'copy' as const])));
  const copied=copy.usages.filter(u=>!library.usages.some(old=>old.id===u.id)).flatMap(u=>u.sites as any[]);
  const owner=copied.find(s=>s.sequenceOrderings);
  const target=copied.find(s=>s.element==='m2');
  expect(owner.sequenceOrderings[0]).toMatchObject({beforeOccurrenceId:owner.id,afterOccurrenceId:target.id,
    beforeElement:'m1',afterElement:'m2',scope:{element:'frame'}});
  expect(libraryIssues(copy)).toEqual([]);
  expect(captureSequenceConstraints(library,drawing).library).toBe(library);
});

it('rejects missing ends without dropping stored constraints; removal with valid native addresses clears the captured ordering',()=>{
  const drawing=native();
  const {library}=migrateInteractions(emptyLibrary(),{sequence:drawing});
  const invalid=structuredClone(drawing);
  invalid.messages[1].sender='';
  const result=captureSequenceConstraints(library,invalid);
  expect(result.warnings).toHaveLength(1);
  expect(result.library).toBe(library);
  drawing.meta.afo.records=[];
  const removed=captureSequenceConstraints(library,drawing);
  expect(removed.warnings).toEqual([]);
  expect((removed.library.usages[0].sites as any[])[0].sequenceOrderings).toBeUndefined();
});

it('does not confuse a usage record ID with its occurrence identity; preserves precise interrupt target on split',()=>{
  const lib=readLibrary({...emptyLibrary('interrupt'),interactions:[{id:'I'}],conditions:[{id:'C',triggers:[],guard:null,interrupt:{occurrenceId:'S2',scope:{region:'R'}}}],
    processes:[{id:'P',name:'Run',expression:'i >> i',references:[]}],
    usages:[{id:'U',interactionId:'I',conditionId:'C',wrapper:null,sites:[{id:'S1',processId:'P',token:'i',ordinal:0,start:0,end:1},{id:'S2',processId:'P',token:'i',ordinal:1,start:5,end:6}]}]});
  expect(libraryIssues(lib)).toEqual([]);
  const inserted=saveProcessRecord(lib,{...lib.processes[0],expression:'new >> i >> i'});
  expect(inserted.usages[0].sites).toMatchObject([{id:'S1',start:7,end:8,ordinal:0},{id:'S2',start:12,end:13,ordinal:1}]);
  expect(inserted.conditions[0].interrupt).toEqual(lib.conditions[0].interrupt);
  expect(()=>saveProcessRecord(lib,{...lib.processes[0],expression:'i >> i >> i'})).toThrow(/Ambiguous/);
  const next=splitUsage(lib,'U','S2',{conditionId:'C',wrapper:{pre:'log()'}});
  expect(next.conditions[0].interrupt).toEqual(lib.conditions[0].interrupt);
  expect(next.usages[1].sites).toMatchObject([{id:'S2',ordinal:0}]);
  expect(libraryIssues(exportRecords(next,['C']))).toEqual([]);
  const wrong={...lib,conditions:[{...lib.conditions[0],interrupt:{occurrenceId:'U'}}]};
  expect(libraryIssues(wrong)).toContain('C.occurrenceId: expected a stable occurrence ID, got U');
});

it('requires explicit legacy conflict confirmation and retains other local guards and the selected site ID',()=>{
  const diagram={metadata:{modelId:'d'},edges:[{id:'e1',sourceInteractionId:'read',guard:'ready',effect:'Read'},
    {id:'e2',sourceInteractionId:'read',guard:'retry',effect:'Read'}],
    meta:{context:{interactions:{read:{label:'Read',guard:'default'}}}}};
  const {library}=migrateInteractions(emptyLibrary(),{'state-machine':diagram});
  const local=locateSite(library,{id:'read'},'smd','e1','d');
  const definition=linkedDefinition(library,local);
  const row=library.usages[0];
  const other=structuredClone(library.usages[1]);
  const options={diagramId:'d'};
  expect((row.sites as any[])[0].legacyConflict).toBeTruthy();
  expect(()=>publishInteraction(library,definition,'smd','e1',String(row.interactionId),String(row.conditionId),options)).toThrow(/Confirm/);
  const next=publishInteraction(library,definition,'smd','e1',String(row.interactionId),String(row.conditionId),{...options,resolveLegacyConflict:true});
  expect(next.siteId).toBe((row.sites as any[])[0].id);
  expect((next.library.usages[0].sites as any[])[0].legacyConflict).toBeUndefined();
  expect(next.library.usages[1]).toEqual(other);
  expect(linkedDefinition(next.library,local).guard).toBe('ready');
});

import {restoreSequenceConstraints} from '../../src/shared/libraries/sequenceConstraints';
import {prettyToRaw} from '../../src/sequence/pretty/adapter.js';
import example from '../../examples/group-c-libraries/LibraryExample.json';
it('restores a scoped SD ordering into a native drawing without changing messages or layout',()=>{
  const drawing=native();
  const {library}=migrateInteractions(emptyLibrary(),{sequence:drawing});
  const bare=structuredClone(drawing); bare.meta.afo.records=[];
  const restored=restoreSequenceConstraints(library,bare);
  expect(restored).toEqual(drawing);
  expect(bare.meta.afo.records).toEqual([]);
  expect(restoreSequenceConstraints(library,restored)).toEqual(restored);
  const bad=structuredClone(bare);bad.fragments=[];
  expect(()=>restoreSequenceConstraints(library,bad)).toThrow(/scope/);
  const conflict=structuredClone(drawing);conflict.meta.afo.records[0].targets.reverse();
  expect(()=>restoreSequenceConstraints(library,conflict)).toThrow(/Conflicting/);
});
it('projects portable SD ordering by stable site IDs after import into another library',()=>{
  const library=readLibrary(example);
  library.interactions[0].sd={messageSort:'synchronous'};
  for(const u of library.usages) for(const s of u.sites as any[])s.bindings={caller:'control',callee:'sensor'};
  const make=(lib:any,id:string)=>prettyToRaw({diagramId:id,algebra:lib.processes.find((p:any)=>p.id==='P2').expression,model:{library:lib,processId:'P2',participants:[{id:'control',label:'Control'},{id:'sensor',label:'Sensor'}]}});
  const original=make(library,'original') as any;
  original.meta.afo.records.push({kind:'ordering',id:'o1',targets:[{kind:'message',id:'S1',end:'receive'},{kind:'message',id:'S3',end:'send'}]});
  const captured=captureSequenceConstraints(library,original);
  expect(captured.warnings).toEqual([]);
  const imported=mergeLibrary(emptyLibrary('different'),exportRecords(captured.library,['P2']),new Map());
  const regenerated=make(imported,'new-diagram') as any;
  expect(regenerated.messages).toHaveLength(3);
  expect(regenerated.meta.afo.records.find((r:any)=>r.id==='o1')).toMatchObject({targets:[{kind:'message',id:'S1',end:'receive'},{kind:'message',id:'S3',end:'send'}]});
});
