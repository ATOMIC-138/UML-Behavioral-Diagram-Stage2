import { expect, it } from 'vitest';
import { emptyLibrary, exportRecords, libraryIssues, mergeLibrary, readLibrary } from '../../src/shared/libraries/model';
import { preserveTriggers, triggerLabels } from '../../src/shared/libraries/condition';

it('retains typed condition triggers, including parameters, through display, editing and exchange',()=>{
  const triggers=[
    {kind:'completion'},
    {kind:'call',name:'check',arguments:['a'],sourceLabel:'call check(a)'},
    {kind:'signal',name:'alarm',arguments:['value'],sourceLabel:'signal alarm(value)'},
    {kind:'when',expression:'ready'},
    {kind:'after',expression:'5s'},
    {kind:'at',expression:'noon'},
  ];
  const labels=triggerLabels(triggers);
  expect(preserveTriggers(labels,triggers)).toEqual(triggers);
  const edited=preserveTriggers([...labels.slice(0,-1),'after(10s)'],triggers);
  expect(edited.slice(0,-1)).toEqual(triggers.slice(0,-1));
  expect(edited.at(-1)).toMatchObject({kind:'after',expression:'10s'});
  const lib=readLibrary({...emptyLibrary('typed'),conditions:[{id:'C',triggers:edited,guard:'ready'}]});
  const bundle=exportRecords(lib,['C']);
  expect(mergeLibrary(emptyLibrary('receiver'),readLibrary(JSON.parse(JSON.stringify(bundle))),new Map()).conditions).toEqual(lib.conditions);
});

it('keeps explicit occurrence references in library exchange metadata and remaps them on copy',()=>{
  const source=readLibrary({...emptyLibrary('source'),
    interactions:[{id:'I',name:'Call'}],
    conditions:[{id:'C',guard:null,triggers:[]}],
    usages:[{id:'U',interactionId:'I',conditionId:'C',wrapper:null,sites:[
      {id:'S1',diagram:'SD',element:'a'},
      {id:'S2',diagram:'SD',element:'b',generalOrdering:{beforeOccurrenceId:'S1',afterOccurrenceId:'S2'},interrupt:{occurrenceId:'S1'}},
    ]}],
  });
  const bundle=exportRecords(source,['U']);
  expect(libraryIssues(bundle)).toEqual([]);
  const existing=readLibrary({...source,libraryId:'destination',usages:source.usages.map(u=>({...u,name:'Existing'}))});
  const copied=mergeLibrary(existing,bundle,new Map([['U','copy']]));
  const [first,second]=copied.usages[1].sites as Record<string,unknown>[];
  expect(first.id).not.toBe('S1');
  expect(second.id).not.toBe('S2');
  expect(second.generalOrdering).toEqual({beforeOccurrenceId:first.id,afterOccurrenceId:second.id});
  expect(second.interrupt).toEqual({occurrenceId:first.id});
  expect(libraryIssues(copied)).toEqual([]);
  expect(mergeLibrary(copied,bundle,new Map())).toEqual(copied);
});
