const pin = (id,type='Integer',dir='out',side)=>({id,name:id,dir,type,side});
const nodes = [], clauses = [];
for (const key of ['low','high']) {
  const test = 'test-'+key, body = 'body-'+key;
  nodes.push({id:test,type:'action',label:'Check '+key,pins:[pin(key+'OK','Boolean')]},
    {id:body,type:'action',label:'Price '+key,pins:[pin(key+'Price'),pin(key+'Fee','Integer','out','bottom')]});
  clauses.push({id:key,test:[test],body:[body],condition:key+' rate',decider:key+'OK',
    bindings:[{bodyOutput:key+'Price',result:'price'},{bodyOutput:key+'Fee',result:'fee'}]});
}
clauses[1].predecessors=['low'];
module.exports={name:'Quote',source:'i1 . i1 . i2 . C',context:{
  interactions:{i1:{label:'Fetch',outputs:['value : Integer']},i2:{label:'Send',inputs:['value : Integer']}},
  options:{dataBindings:{nodes,structured:[{id:'quote',kind:'structured',label:'Quote',members:nodes.map(n=>n.id),
    pins:[pin('amount','Integer','in'),pin('price'),pin('fee')],conditional:{clauses}}],
    edges:[{id:'before',from:'n2',to:'quote',targetPin:'amount'},
      {id:'after',from:'quote',sourcePin:'price',to:'i2'}]}}
}};
