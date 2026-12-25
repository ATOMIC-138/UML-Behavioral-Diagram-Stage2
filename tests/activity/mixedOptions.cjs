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
module.exports = {base,source,combined};
