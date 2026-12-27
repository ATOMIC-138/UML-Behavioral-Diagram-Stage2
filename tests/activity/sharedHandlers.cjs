module.exports=function sharedHandlers(){
 const library=structuredClone(require('../../examples/group-c-libraries/LibraryExample.json'));
 const source='([interrupt[I1:iFix . C]]: ([catch["B2":iRepair . C]]: i1 . i1 . i1 . C))';
 library.processes[1].expression=source;
 library.interactions=[{id:'I1',name:'Read'},{id:'I2',name:'Notice'}];
 const matches=[...source.matchAll(/\bi1\b/g)];
 library.conditions.push({...library.conditions[1],id:'C3',name:'Third',guard:'third'});
 library.usages=matches.map((m,k)=>({
   id:'U'+(k+1),name:'iRead'+(k+1),interactionId:'I1',conditionId:'C'+(k+1),wrapper:null,
   sites:[{id:'S'+(k+1),processId:'P2',token:'i1',ordinal:k,start:m.index,end:m.index+2}]
 }));
 return {name:'Nested',source,context:{library,processId:'P2',interactions:{},options:{regionConditions:{}}}};
};
