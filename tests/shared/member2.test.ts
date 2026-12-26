import { it, expect } from 'vitest';
import example from '../../examples/group-c-libraries/LibraryExample.json';
import { locateSite, migrateInteractions } from '../../src/shared/libraries/interactionMigration';
import { removedSites, occurrenceImpact, emptyLibrary, exportRecords, libraryIssues, readLibrary, splitUsage, type RecordData, type Library } from '../../src/shared/libraries/model';
import { linkedDefinition, publishInteraction } from '../../src/shared/libraries/interaction';
import { applyStateMachineDefinition, transitionDefinition, saveActivityNodeDefinition, activityNodeDefinition, type ActivityDocLike } from '../../src/shared/interaction/diagrams';
import { saveMessageUse, interactionEditorDefinition } from '../../src/sequence/features/interaction/editing';
import { bindLibrary } from '../../src/activity/libraryBindings';
import { definitionFromDraft, draftFromDefinition } from '../../src/ui/interactionDraft';

const site = (id: string) => ({ id: 'read', extra: { librarySiteId: id } });
const fixture = () => readLibrary(example);
const reopen = (value: Library) => readLibrary(JSON.parse(JSON.stringify(value)));

it('01/02/05/06 keeps caller, role, arguments and guard independent across editors', () => {
  const first = publishInteraction(fixture(), { id:'read', caller:null, arguments:['a'], receiverRoleId:'left', guard:'ok' }, 'smd','e');
  const id = first.library.interactions.at(-1)!.id;
  const second = publishInteraction(first.library,{ id:'read', caller:'B', arguments:['b'],receiverRoleId:'right',guard:'retry' },'ad','a',id,undefined,{updateInteraction:true});
  const lib = reopen(second.library);
  expect(lib.interactions).toHaveLength(2);
  expect(lib.usages.filter(u=>u.interactionId===id)).toHaveLength(2);
  expect(linkedDefinition(lib,site(first.siteId))).toMatchObject({caller:null,arguments:['a'],receiverRoleId:'left',guard:'ok'});
  expect(linkedDefinition(lib,site(second.siteId))).toMatchObject({caller:'B',arguments:['b'],receiverRoleId:'right',guard:'retry'});
});

it.each(['S1','S3'])('03/04/10 split %s and bind all sites in Activity', selected => {
  const lib = splitUsage(fixture(),'U1',selected,{conditionId:'C2',wrapper:{pre:'  retry() '}});
  const source = String(lib.processes[1].expression);
  const nodes = source.split(' >> ').map((interaction,i)=>({id:String(i),interaction,usageId:undefined}));
  bindLibrary({nodes, edges:[]} as Parameters<typeof bindLibrary>[0],{library:lib,processId:'P2'},source);
  expect(nodes.map(n=>n.usageId)).toEqual(['S1','S2','S3']);
  const retry = (lib.usages[1].sites as RecordData[])[0];
  expect(source.slice(Number(retry.start),Number(retry.end))).toBe('i2');
  expect(lib.usages[1]).toEqual({...example.usages[1],sites:[{...example.usages[1].sites[0],start:source.indexOf('i2'),end:source.indexOf('i2')+2}]});
  expect(lib.usages[0].wrapper).toBeNull();
  expect(linkedDefinition(reopen(lib),site(selected)).pre).toBe('  retry() ');
});

it('07/08 displays typed triggers without dropping explicit completion', () => {
  const lib=fixture();
  lib.conditions[0].triggers=[{kind:'after',value:'5s'},{kind:'completion'}];
  expect(linkedDefinition(reopen(lib),site('S1')).smd?.triggers).toEqual(['after[5s]','completion']);
  expect(linkedDefinition(lib,site('S2')).smd?.triggers).toEqual([]);
});

it('09 retains nested commas',()=>{
  const def={id:'i',smd:{triggers:['call[read(a,b)]','when[x < 3]','signal["a,b"]']}};
  expect(definitionFromDraft(def,draftFromDefinition(def),'smd').smd).toEqual(def.smd);
});
it('11 retains exact wrapper code',()=>{
  const def={id:'i',pre:'  log();  ',post:'\n done();\n'};
  expect(definitionFromDraft(def,draftFromDefinition(def),'smd')).toMatchObject(def);
});

it('12 keeps linked AD nodes distinct',()=>{
  const doc:ActivityDocLike={nodes:['a','b'].map(id=>({id,interaction:'read'}))};
  for(const n of doc.nodes) saveActivityNodeDefinition(doc,n.id,site(n.id),()=>{});
  expect(doc.nodes.map(n=>activityNodeDefinition(doc,n).extra?.librarySiteId)).toEqual(['a','b']);
});

it('13 shared SMD update cannot propagate a site id or replace a sibling guard',()=>{
  const doc={nodes:[],edges:['a','b'].map(id=>({id,sourceInteractionId:'read',guard:id,interaction:{wrapper:{},condition:{triggers:[],localGuard:id},behavior:{attributes:{librarySiteId:id}}}}))} as unknown as Parameters<typeof applyStateMachineDefinition>[0];
  const next=applyStateMachineDefinition(doc,{id:'read',name:'changed',guard:'new',extra:{attributes:{librarySiteId:'b'}}});
  expect(next.edges.map(e=>e.guard)).toEqual(['a','new']);
  expect(next.edges.map(e=>transitionDefinition(next,e).extra?.attributes as object)).toMatchObject([{librarySiteId:'a'},{librarySiteId:'b'}]);
});

it('14 SD saves a site with local overrides',()=>{
  const model={messages:[{id:'m',interaction:'read',type:'synchronous',sender:'a',receiver:'b'}],lifelines:[]} as unknown as Parameters<typeof saveMessageUse>[0];
  const next=JSON.parse(JSON.stringify(saveMessageUse(model,'m',{...site('S1'),guard:'ok'})));
  expect(next.messages[0].siteId).toBe('S1');
  expect(interactionEditorDefinition(next,next.messages[0],'use').extra?.librarySiteId).toBe('S1');
});

it('06 generic AD publication binds a machine-readable ID',()=>{
  const p=publishInteraction(emptyLibrary(),{id:'read'},'ad','a1');
  const node={id:'a1',interaction:'read',usageId:undefined};
  bindLibrary({nodes:[node],edges:[]} as Parameters<typeof bindLibrary>[0],{library:p.library},'');
  expect(node.usageId).toBe(p.siteId);
});

it('18 scoped export excludes unrelated sites unless explicitly reached',()=>{
  const lib=fixture();
  (lib.usages[0].sites as RecordData[]).push({id:'S4',diagram:'SD',element:'m'});
  const ids=()=>exportRecords(lib,['P2']).usages.flatMap(u=>(u.sites as RecordData[]).map(s=>s.id)).sort();
  expect(ids()).toEqual(['S1','S2','S3']);
  lib.conditions[0].occurrenceId='S4';
  expect(ids()).toEqual(['S1','S2','S3','S4']);
  expect(libraryIssues(exportRecords(lib,['P2']))).toEqual([]);
});


it('15/16/20 migrates three legacy formats once, keeping source geometry and conflicts',()=>{
  const diagrams={
    'state-machine':{metadata:{modelId:'d'},edges:[
      {id:'e1',sourceInteractionId:'read',waypoints:[{x:3,y:4}],triggerEvents:[{kind:'after',expression:'5',unit:'s'},{kind:'completion'}],
        augmentedInteraction:{condition:{guard:'ready',inheritedGuards:['outer'],inheritedSources:['parent']},wrapper:{precode:'  log() '},behavior:{name:'Read'}}},
      {id:'e2',sourceInteractionId:'read',guard:'retry',effect:'Read'}],
      meta:{context:{interactions:{read:{label:'Read',guard:'default'}}}}},
    activity:{nodes:[{id:'a',interaction:'work',type:'action',x:29}],edges:[{to:'a',guard:'allowed'}],
      meta:{source:{context:{work:'Work'}}}},
    sequence:{diagramId:'sd',messages:[{id:'m',interaction:'read',type:'found',receiver:'sensor',y:40,label:'Read'}]},
  };
  const original=structuredClone(diagrams);
  const {library,warnings}=migrateInteractions(emptyLibrary(),diagrams);
  expect(diagrams).toEqual(original);
  expect(warnings).toContain('smd e1');
  expect(library.usages).toHaveLength(4);
  expect(library.interactions).toHaveLength(3);
  const again=migrateInteractions(reopen(library),diagrams).library;
  expect(again).toEqual(reopen(library));
  expect(libraryIssues(again)).toEqual([]);
  const first=locateSite(again,{id:'read'},'smd','e1','d');
  expect(linkedDefinition(again,first)).toMatchObject({guard:'ready',name:'Read',pre:'  log() ',
    smd:{inheritedSources:['parent'],inheritedGuards:['outer'],triggers:['after(5 s)','completion']}});
  expect(linkedDefinition(again,locateSite(again,{id:'work'},'ad','a')).guard).toBe('allowed');
  expect(linkedDefinition(again,locateSite(again,{id:'read'},'sd','m','sd')).caller).toBeNull();
});

it('17 reports lost sites before removal and permits a split',()=>{
  const lib=fixture();
  expect(removedSites(lib,{...lib,usages:lib.usages.slice(1)}).map(s=>s.id)).toEqual(['S1','S3']);
  expect(occurrenceImpact(lib,'I1')).toHaveLength(3);
  expect(removedSites(lib,splitUsage(lib,'U1','S3',{conditionId:'C2',wrapper:null}))).toEqual([]);
});

it('07/08/10 edits only one guard and preserves typed parameters and site metadata',()=>{
  const lib=fixture();
  const events=[{kind:'call',name:'read',arguments:['x','y']},{kind:'signal',name:'ready'},
    {kind:'after',expression:'5',unit:'s'},{kind:'at',expression:'noon'},{kind:'when',expression:'x < 1'},{kind:'completion'}];
  lib.conditions[0].triggers=events;
  const local=linkedDefinition(lib,site('S3'));
  const draft=draftFromDefinition(local);
  draft.guard='changed';
  draft.pre='  log();\n';
  const updated=publishInteraction(lib,definitionFromDraft(local,draft,'smd'),'smd','e3','I1');
  const saved=reopen(updated.library);
  expect(saved.conditions.at(-1)?.triggers).toEqual(events);
  expect(saved.usages.at(-1)?.sites).toMatchObject([{id:'S3',processId:'P2',ordinal:0,bindings:{roleId:'left'}}]);
  expect(saved.usages[1]).toEqual(lib.usages[1]);
  expect(linkedDefinition(saved,site('S1')).guard).toBe('enabled');
  expect(linkedDefinition(saved,site('S3'))).toMatchObject({guard:'changed',pre:'  log();\n'});
  expect(libraryIssues(saved)).toEqual([]);
});

it('binding-only edits preserve usage, source anchors and unrelated fields',()=>{
  const lib=fixture();
  const next=publishInteraction(lib,{...site('S3'),receiverRoleId:'right'},'sd','m','I1','C1');
  expect(next.usageId).toBe('U1');
  expect(next.library.processes).toEqual(lib.processes);
  expect(next.library.usages[0].sites).toMatchObject([{id:'S1',bindings:{roleId:'left'}},
    {id:'S3',start:12,end:14,ordinal:1,bindings:{roleId:'right'}}]);
});

it('does not bind other AD drawings when projecting a particular process',()=>{
  const lib = publishInteraction(fixture(),{id:'other'},'ad','n1').library;
  const source = String(lib.processes[1].expression);
  const nodes = source.split(' >> ').map((interaction,i)=>({id:'n'+i,interaction,usageId:undefined}));
  bindLibrary({nodes, edges:[]} as Parameters<typeof bindLibrary>[0],{library:lib,processId:'P2'},source);
  expect(nodes.map(n=>n.usageId)).toEqual(['S1','S2','S3']);
});

it('preserves an explicit shared condition edit across uses without replacing wrappers',()=>{
  const lib=fixture();
  lib.usages[1].conditionId='C1';
  const next=publishInteraction(lib,{...site('S2'),pre:'logRetry()',guard:'enabled && valid'},'sd','m2','I1','C1',{updateCondition:true});
  expect(next.library.conditions).toHaveLength(2);
  for(const id of ['S1','S2','S3']) expect(linkedDefinition(next.library,site(id)).guard).toBe('enabled && valid');
  expect(next.library.usages[1].wrapper).toEqual({pre:'logRetry()'});
});

it('retains unknown trigger text and distinguishes absent events from completion',()=>{
  const a=publishInteraction(emptyLibrary(),{id:'read',guard:'ready'},'smd','e1');
  const b=publishInteraction(a.library,{id:'read',smd:{triggers:['completion','old-event']}},'smd','e2');
  expect(b.library.conditions.map(c=>c.triggers)).toEqual([[],[{kind:'completion'},'old-event']]);
});

it('supports explicit clearing of site arguments without deleting unrelated metadata',()=>{
  const a=publishInteraction(emptyLibrary(),{id:'read',arguments:['a'],returnValue:'z'},'ad','n1');
  (a.library.usages[0].sites as RecordData[])[0].scope='scope1';
  const b=publishInteraction(a.library,site(a.siteId),'ad','n1',a.library.interactions[0].id,undefined,{replaceBindings:true});
  expect(b.library.usages[0].sites).toEqual([{id:a.siteId,diagram:'AD',element:'n1',localId:'read',bindings:{},scope:'scope1'}]);
});
