import { combined as fCombined } from "./groupF.js";
import { records as timing } from "./timing/input.js";
import { endpoint } from "./uses.js";
import { project } from "../../src/sequence/contracts/foundation.js";
import { setRegion } from "../../src/sequence/shared/coregion.js";

// Requires the same Group F and Group O registrations as the native Workspace.
export function crossGroup() {
  const raw=fCombined();
  raw.diagramId="afo-cross-dense";
  const [first,check,save,last]=raw.messages;
  const firstRef=raw.references[0];
  const from=endpoint(check.id,"send"), to=endpoint(save.id,"receive");
  const all=project(raw,{
    timing:timing(first.id,last.id),
    orderingRecords:[
      {kind:"gate",role:"formal",id:"entry",name:"request",side:"left",targets:[endpoint(first.id,"send")]},
      {kind:"ordering",id:"after-check",targets:[from,to]},
      {kind:"gate",role:"actual",id:"exit",name:"result",side:"right",scope:{kind:"ref",id:firstRef.id},targets:[endpoint(last.id,"receive")]},
    ],
    annotations:[
      {kind:"stateInvariant",id:"ready",condition:"ready",position:"before",targets:[{kind:"lifeline",id:"Server"}]},
      {kind:"noteAttachment",id:"note",text:"Check nested use",targets:[{kind:"execution",id:"inner",end:"finish"},{kind:"timeObservation",id:"t"}]},
    ]
  });
  return setRegion(all,"unordered","Server",[{messageId:check.id,end:"send"},{messageId:check.id,end:"receive"}]);
}
