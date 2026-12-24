const calls={name:'Invocations',source:'iCall . iOp . iCall . C',context:{interactions:{
  iCall:{kind:'call',reference:'Pack',arguments:['order'],returnValue:'box',outputs:['box : Box']},
  iOp:{kind:'operationCall',operation:'send',signature:'send(Box)',operationRefId:'op4',receiverRoleId:'desk',
    arguments:['box'],returnValue:'receipt',inputs:['box : Box'],outputs:['receipt : Receipt']}
}}};
const processRef={name:'Processes',source:'ref A',context:{interactions:{},definitions:{
  A:{kind:'AD',source:'iPack . C'},B:{kind:'AD',source:'iShip . C'}
}}};
const collections=structuredClone(require('./expansionCollections.cjs'));
collections.context.options.dataBindings.collectionRefs={items:{collectionId:'orders-id',elementTypeId:'type1'}};
function nested(parent,child){
  const project=structuredClone(child==='loop'?require('./structuredLoopSample.cjs'):
    child==='conditional'?require('./conditionalSample.cjs'):collections);
  const data=project.context.options.dataBindings;
  const inner=data.structured?.[0]?.id || 'batch';
  data.structured??=[];
  // External sample links would otherwise cross the new parent without boundary pins.
  if(inner!=='batch') data.edges=[];
  const outer={id:'outer',kind:'structured',label:'Outer',members:[inner]};
  if(parent==='interruptible') outer.kind=parent;
  else if(parent==='expansion'){
    outer.kind=parent;
    outer.mode='stream';
    for(const dir of ['in','out']){
      const id='outer-'+dir, incoming=dir==='in';
      data.nodes.push({id,type:'object',boundary:{regionId:'outer',collection:id,elementType:incoming?'Order':'Receipt',dir}});
      data.edges.push({id:'transfer-'+dir,from:incoming?id:'results',to:incoming?'items':id});
    }
  }else{
    const gate={id:'gate',type:'action',label:'Gate',pins:[{id:'flag',name:'flag',type:'Boolean',dir:'out'}]};
    data.nodes.push(gate);
    outer.members.unshift(gate.id);
    const condition={test:['gate'],body:[inner],decider:'flag',condition:'allowed'};
    if(parent==='loop') outer.loop={...condition,setup:[],testedFirst:false,variables:[]};
    else outer.conditional={clauses:[{id:'outerClause',...condition,bindings:[]}]};
  }
  data.structured.push(outer);
  return project;
}
module.exports={calls,processRef,collections,nested};
