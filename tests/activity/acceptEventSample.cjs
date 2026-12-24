module.exports = {
  name: 'Accept Event occurrences',
  source: 'iReceive . iWork . iReceive . C',
  context: {
    interactions: {
      iReceive: {kind:'accept', label:'Receive', outputs:['order : Order', 'status : Status']},
      iWork: 'Check order',
    },
    options: {dataBindings:{nodes:[], edges:[]}},
  },
};
