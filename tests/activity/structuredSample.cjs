const pins = id => ['in','out'].map(dir=>({id:id+'-'+dir,name:'item',type:'Item',dir,side:dir==='in'?'left':'right'}));
module.exports = {
  name:'Structured activity',source:'i1 . i2 . i3 . i4 . C',
  context:{interactions:{
    i1:{label:'Supply',outputs:['item : Item']}, i2:{label:'Work',inputs:['item : Item']},
    i3:{label:'Work',outputs:['item : Item']}, i4:{label:'Receive',inputs:['item : Item']}
  }, options:{dataBindings:{nodes:[],
    structured:[
      {id:'outer',kind:'structured',label:'Orders',members:['inner'],pins:pins('outer')},
      {id:'inner',kind:'structured',label:'Validate',members:['n2','n3'],pins:pins('inner')}
    ],
    edges:[
      {id:'enter',from:'i1',to:'outer',targetPin:'outer-in'},
      {id:'passIn',from:'outer',sourcePin:'outer-in',to:'inner',targetPin:'inner-in'},
      {id:'read',from:'inner',sourcePin:'inner-in',to:'i2'},
      {id:'write',from:'i3',to:'inner',targetPin:'inner-out'},
      {id:'passOut',from:'inner',sourcePin:'inner-out',to:'outer',targetPin:'outer-out'},
      {id:'leave',from:'outer',sourcePin:'outer-out',to:'i4'}
    ]
  }}}
};
