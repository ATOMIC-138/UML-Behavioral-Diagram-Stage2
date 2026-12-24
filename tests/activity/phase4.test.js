import { it, expect } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { saveActivity, restoreActivity, freshActivity } from '../../src/activity/semanticPersistence';
import example from '../../examples/group-c-libraries/LibraryExample.json';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
function round(source, library, context={}) {
  const {input, projection}=generateActivityProjection({source,context:{interactions:{},library,...context}},'smart',uml);
  const saved=JSON.parse(JSON.stringify(saveActivity(model.serialize(model.prepare(input).doc),projection)));
  return freshActivity(restoreActivity(saved,uml),'structured',uml);
}
const nested='([interrupt[iCancel: iRecover . C]]: ([accept[I1: iHandle . C]]: ([catch["B2": iRefund . C]]: iCheck . iPay . C)))';
it('links nested condition, classifier and non-cancelling event by ID',()=>{
  const options={regionConditions:{iCancel:'C1'}};
  const graph=round(nested,example,{options});
  expect(graph.edges.filter(e=>e.handler).map(e=>e.handler.targetId).sort()).toEqual(['B2','C1','I1']);
  expect(graph.edges.find(e=>e.handler?.kind==='accept').kind).toBe('control');
});
it.each(['B2','I1'])('rejects deleted handler %s',id=>{
  expect(()=>round(nested.replace(id,'iMissing'),example,{options:{regionConditions:{iCancel:'C1'}}})).toThrow();
});

it('resolves an existing exit from an AD usage site',()=>{
  const library=structuredClone(example);
  library.usages[0].sites.push({diagram:'AD',element:'n1',id:'S4'});
  const dataBindings={nodes:[],edges:[],structured:[{id:'group',kind:'interruptible',members:['n1']}],
    interruptBindings:[{regionId:'group',exitEdgeId:'e1',triggerUsageId:'S4'}]};
  const graph=round('i1 . i2 . C',library,{options:{dataBindings}});
  expect(graph.edges.filter(e=>e.kind==='interrupt')).toMatchObject([{id:'e1',from:'n1',to:'n2',triggerUsageId:'S4'}]);
});
