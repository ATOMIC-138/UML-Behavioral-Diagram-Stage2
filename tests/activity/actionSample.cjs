module.exports = {
  name:'Action semantics',
  source:'iWork . iWait . iSend . raise["Failure"]',
  context:{
    interactions:{
      iWork:{label:'Prepare'},
      iWait:{kind:'acceptTime',label:'after 1 h'},
      iSend:{kind:'send',label:'Notify',inputs:['order : Order','address : Email'],outputs:['receipt : Receipt']},
    },
    options:{dataBindings:{
      nodes:[{id:'order',type:'object',label:'Order'}],
      edges:[{id:'supply',from:'order',to:'iSend',targetPin:'n3.in.order'}],
    }},
  },
};
