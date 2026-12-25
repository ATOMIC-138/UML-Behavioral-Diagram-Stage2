import station from '../../fixtures/integration/station.json';

export function structuralParts(lib: {features: Record<string,unknown>[]}) {
  return lib.features.filter(f => f.kind === 'part' && f.state !== 'proposed')
    .map(({id,name,ownerId,typeId}) => ({id,name,ownerId,typeId,kind:'part'}));
}

// Standalone example uses the repository's Station V2 fixture. A loaded library takes precedence.
const targets = structuralParts(station);
export const partitionExample = {
  name: 'Partitioned activity',
  pa: `([swimlanes["Department": "Sales", "Finance", "Logistics"], swimlanes["Location": "Taipei", "Kaohsiung"]]:
  ([inlane["Department": "Sales"], inlane["Location": "Taipei"]]: iQuote . C)
  >> ([inlane["Department": "Finance"], notinlane["Department": "Sales"], inlane["Location": "Taipei"]]: iCheck . C)
  >> ([inlane["Department": "Logistics"], inlane["Location": "Kaohsiung"]]: iShip . C)
)`,
  context: {
    interactions: { iQuote:'Quote order', iCheck:'Approve payment', iShip:'Ship goods' },
    options: { partitionBindings: {
      modelId:'fixture.station', targets, allocations:{'d1-p2':'R1'},
      groups:[{id:'company',name:'Company',children:['d1-p1','d1-p2','d1-p3']}],
    } },
  },
};
export const objectExample = {
  name:'Object partitions',
  pa:'([swimlanes["Equipment": object]]: iRead . iCheck . C)',
  context:{
    interactions:{ iRead:{label:'Read signal',receiverRoleId:'R1'}, iCheck:{label:'Check signal',receiverRoleId:'R2'} },
    options:{partitionBindings:{modelId:'fixture.station',targets}},
  },
};
