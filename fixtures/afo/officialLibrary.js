export function officialInput() {
  const expression = 'i1 seq (i1 par i2)';
  return { diagramId: 'library-sd', algebra: expression, model: {
    processId: 'p', participants: [{id:'a', label:'A'}, {id:'b',label:'B'}],
    library: {format:'uml-sysml-libraries',version:1,libraryId:'lib',
      processes:[{id:'p', name:'Main', expression, references:[]}],
      interactions:[{id:'read', name:'Read', sd:{messageSort:'synchronous'}, operation:'read'}],
      conditions:[{id:'ready', guard:'ready',triggers:[]}], structure:[],
      usages:[
        {id:'i1',interactionId:'read',conditionId:'ready',wrapper:null,sites:[
          {id:'s1',processId:'p',start:0,end:2,token:'i1',bindings:{caller:'a',callee:'b',arguments:['x']}},
          {id:'s2',processId:'p',start:8,end:10,token:'i1',bindings:{caller:'a',callee:'b',arguments:['y']}},
        ]},
        {id:'i2',interactionId:'read',conditionId:null,wrapper:null,sites:[
          {id:'s3',processId:'p',start:15,end:17,token:'i2',bindings:{caller:'b',callee:'a',arguments:['z']}},
        ]}
      ]}
  }};
}
