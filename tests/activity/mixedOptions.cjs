// Julie's QA-MIX-02 controls and combined input, 1ee164d, docs/ghip/qa/phase5-1772ce7.
const base = {
  "interactions": {
    "iReview": {
      "inputs": [
        "item : Report"
      ],
      "label": "Review",
      "outputs": [
        "result : Report"
      ]
    }
  },
  "options": {
    "activityDeclaration": {
      "id": "review",
      "name": "Review reports",
      "parameters": [
        {
          "direction": "in",
          "id": "draft",
          "name": "Draft",
          "typeId": "Report"
        },
        {
          "direction": "in",
          "id": "revision",
          "name": "Revision",
          "typeId": "Report"
        },
        {
          "direction": "out",
          "id": "approved",
          "name": "Approved",
          "typeId": "Report"
        }
      ],
      "version": 1
    },
    "dataBindings": {
      "edges": [
        {
          "from": "source",
          "id": "read",
          "to": "iReview"
        },
        {
          "from": "iReview",
          "id": "write",
          "to": "destination"
        }
      ],
      "nodes": [
        {
          "id": "source",
          "parameterId": "draft",
          "type": "object"
        },
        {
          "id": "destination",
          "parameterId": "approved",
          "type": "object"
        }
      ]
    }
  }
};
const source = '([interrupt[iCancel: iRecover . C]]: ([accept[iEvent: iHandle . C]]: iReview . C))';
const combined = {...base,options:{...base.options,regionConditions:{iCancel:'orderExpired'}}};
const plain = 'iReview . C';
const {activityDeclaration, dataBindings} = base.options;
const objects = {
  nodes: dataBindings.nodes.map(({id})=>({id,type:'object',label:id,objectType:'Report'})),
  edges: dataBindings.edges,
};
const handlers = {regionConditions:combined.options.regionConditions};
const matrix = [
  ['parameters',plain,{activityDeclaration}],
  ['data',plain,{dataBindings:objects}],
  ['events',source,handlers],
  ['parameters-data',plain,base.options],
  ['parameters-events',source,{activityDeclaration,...handlers}],
  ['data-events',source,{dataBindings:objects,...handlers}],
  ['all',source,combined.options],
  ['catch','([catch["ReviewError": iRecover . C]]: iReview . C)',{...base.options,regionConditions:{}}],
  ['interrupt','([interrupt[iCancel: iRecover . C]]: iReview . C)',{...base.options,regionConditions:{}}],
];
module.exports = {base,source,combined,matrix};
