const library=require('../../examples/group-c-libraries/LibraryExample.json');
const {calls}=require('./phase3Cases.cjs');
const sample=(source,options={},interactions={})=>({name:'Phase7',source,context:{interactions,options}});
const process={name:'StationLab',source:library.processes[1].expression,context:{library,processId:'P2',interactions:{}}};
const attach=p=>({...p,context:{...p.context,library}});
const call=token=>({name:token,source:token+' . C',context:{interactions:{[token]:calls.context.interactions[token]}}});
const exit=usage=>({dataBindings:{nodes:[],edges:[],structured:[{id:'group',kind:'interruptible',members:['n1']}],
  interruptBindings:[{regionId:'group',exitEdgeId:'e1',triggerUsageId:usage}]}});
const cond=structuredClone(require('./conditionalSample.cjs'));
const shared=attach(structuredClone(cond));
shared.context.options.dataBindings.structured[0].conditional.clauses.forEach((c,i)=>c.conditionId='C'+(i+1));
const exp={name:'Collection',source:'([expansion[parallel,"orders"]]: iWork . C)',context:{
  interactions:{iWork:{label:'Process',inputs:['order : Sensor'],outputs:['receipt : Sensor']}},
  options:{dataBindings:{nodes:[],edges:[],collectionRefs:{
    items:{collectionId:'left',elementTypeId:'B2'},results:{collectionId:'right',elementTypeId:'B2'}
  }}}}};
const event=sample('([interrupt[I1: iRecover . C]]: iWork . C)',{regionConditions:{}});
const region=sample('([interrupt[iCancel: iRecover . C]]: iWork . C)',{regionConditions:{iCancel:'C1'}});
const accept=sample('([accept[I1: iHandle . C]]: iWork . C)',{regionConditions:{}});
const caught=sample('([catch["B2": iRefund . C]]: iWork . C)',{regionConditions:{}});
const create={name:'Create',source:'iBuild . C',context:{interactions:{iBuild:{kind:'createObject',receiverTypeId:'B2',outputs:['sensor : Sensor']}}}};
const rows=[];
function add(id,a,b,key,base='A'){
  const c=structuredClone(base==='A'?a:b);
  const path=key.split('.'),last=path.pop(),owner=path.reduce((v,k)=>v[k],c.context);
  if(!Object.hasOwn(owner,last))throw Error(key);
  delete owner[last];
  for(const [arm,p] of Object.entries({A:a,B:b,C:c}))rows.push({id,arm,p:structuredClone(p),key,base});
}
add('4.2',call('iCall'),process,'interactions.iCall.reference');
add('4.8',call('iOp'),process,'library.interactions.0.signature','B');
add('7.3',cond,shared,'options.dataBindings.structured.0.conditional.clauses.0.decider','B');
add('7.5',exp,attach(exp),'options.dataBindings.collectionRefs.items.elementTypeId','B');
add('8.2',event,attach(event),'library.interactions.0.id','B');
add('8.3',sample('i1 . i2 . C',exit('n1')),{...process,context:{...process.context,options:exit('S1')}},'options.dataBindings.interruptBindings.0.triggerUsageId');
add('8.4',region,attach(region),'options.regionConditions.iCancel','B');
add('8.5',accept,attach(accept),'library.interactions.0.id','B');
add('8.6',caught,attach(caught),'library.structure.1.id','B');
add('9.3',create,process,'interactions.iBuild.receiverTypeId');
module.exports=rows;
