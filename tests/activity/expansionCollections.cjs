// Accepted PA plus the existing local AD boundary and object-flow records.
module.exports = {
  name:'Orders and invoices',source:'([expansion[parallel,"orders"]]: iWork . C)',
  context:{interactions:{iWork:{label:'Process',inputs:['order : Order','tax : Tax'],outputs:['receipt : Receipt','invoice : Invoice']}},
    options:{dataBindings:{
      nodes:[
        {id:'taxes',type:'object',boundary:{regionId:'batch',dir:'in',collection:'taxes',elementType:'Tax'}},
        {id:'invoices',type:'object',boundary:{regionId:'batch',dir:'out',collection:'invoices',elementType:'Invoice'}}
      ],
      edges:[
        {id:'taxFlow',from:'taxes',to:'n1',targetPin:'n1.in.tax'},
        {id:'invoiceFlow',from:'n1',sourcePin:'n1.out.invoice',to:'invoices'}
      ]
    }}
  }
};
