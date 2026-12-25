const pin=(id,dir,type='Integer')=>({id,name:id,dir,type});
const loop={setup:['init'],test:['check'],body:['step'],testedFirst:true,condition:'count < 5',decider:'ok',
  variables:[{id:'counter',name:'count',input:'seed',bodyOutput:'next',result:'total'}]};
module.exports={name:'Count',source:'i1 . i2 . C',context:{
  interactions:{i1:{label:'Start',outputs:['value : Integer']},i2:{label:'Finish',inputs:['value : Integer']}},
  options:{dataBindings:{
    nodes:[{id:'init',type:'action',label:'Initialize'},
      {id:'check',type:'action',label:'Check',pins:[pin('ok','out','Boolean')]},
      {id:'step',type:'action',label:'Increment',pins:[pin('next','out')]}],
    structured:[{id:'repeat',kind:'structured',label:'Counter',members:['init','check','step'],
      pins:[pin('seed','in'),pin('total','out')],loop}],
    edges:[{id:'before',from:'i1',to:'repeat',targetPin:'seed'},{id:'after',from:'repeat',sourcePin:'total',to:'i2'}]
  }}
}};
