import { beforeAll, afterAll, it, expect } from "vitest";
import { installGroupF } from "../../../src/sequence/features/groupF.js";
import { installGroupO } from "../../../src/sequence/features/groupO.js";
import { combined as fCombined } from "../../../fixtures/afo/groupF.js";
import { combined as oCombined } from "../../../fixtures/afo/combined.js";
import { records as timing } from "../../../fixtures/afo/timing/input.js";
import { endpoint } from "../../../fixtures/afo/uses.js";
import { prettyToRaw } from "../../../src/sequence/pretty/adapter.js";
import { computeInitialLayout as layout } from "../../../src/sequence/layout/layoutEngine.js";
import { renderModelToSvgString as svg } from "../../../src/sequence/renderer/sequenceSvgRenderer.js";
import { project, edit, resolve } from "../../../src/sequence/contracts/foundation.js";
import { prepareNavigation, changeMode, rootPath, framePath, fragmentHierarchy } from "../../../src/sequence/editor/hierarchyState.js";
import { moveLifeline, addMessage } from "../../../src/sequence/editor/editorState.js";
import { parseImportedJson, serializeLayout } from "../../../src/sequence/persistence/storage.js";
import { regenerate } from "../../../src/sequence/features/annotations/model.js";
import { setRegion, regions } from "../../../src/sequence/shared/coregion.js";
import { interactionEditorDefinition, saveMessageUse } from "../../../src/sequence/features/interaction/editing";

let stopF, stopO;
beforeAll(() => { stopF=installGroupF(); stopO=installGroupO(); });
afterAll(() => { stopO(); stopF(); });
const reopen = model => parseImportedJson(serializeLayout(model), layout).model;

it("Case 5: identical calls and signals keep isolated actuals in F1 use editing", () => {
  let model=layout(prettyToRaw({algebra:"call >> event",model:{
    participants:[{id:"a"},{id:"b"}],interactions:{
      call:{type:"async",from:"a",to:"b",label:"notify",operationRefId:"op",arguments:["old"]},
      event:{type:"signal",from:"a",to:"b",label:"notify",signalRefId:"sig",payload:["data"]},
    },
  }}));
  for (const [index,value] of ["actual","payload"].entries()) {
    const msg=model.messages[index];
    model=saveMessageUse(model,msg.id,{...interactionEditorDefinition(model,msg,"use"),arguments:[value]});
  }
  const fresh=layout(regenerate(reopen(model)));
  expect(fresh.messages[0]).toMatchObject({asyncKind:"call",operationRefId:"op",arguments:["actual"]});
  expect(fresh.messages[1]).toMatchObject({asyncKind:"signal",signalRefId:"sig",payload:["payload"]});
  expect(fresh.messages[0].payload).toBeUndefined();
  expect(fresh.messages[1].arguments).toBeUndefined();
});

it("Case 6: F3 spans, A coregion, real gates, timing and annotations share one model and renderer", () => {
  const raw=fCombined();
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
  let m=prepareNavigation(layout(all));
  m=setRegion(m,"unordered","Server",[{messageId:check.id,end:"send"},{messageId:check.id,end:"receive"}]);
  const before=svg(m);
  expect(before).toContain("data-coregion=\"unordered\"");
  expect(before.match(/activation-bar/g)).toHaveLength(3);
  for(const token of ['data-timing="durationConstraint"','data-notation="stateInvariant"','data-notation="noteAttachment"','class="dsd-gate"','class="dsd-ordering"','dsd-nested-interaction']) expect(before).toContain(token);
  const moved=moveLifeline(m,"Server",Math.max(...m.lifelines.map(x=>x.x))+180);
  expect(svg(moved)).not.toBe(before);
  const fresh=prepareNavigation(layout(regenerate(reopen(moved))));
  expect(fresh.meta.afo.records).toEqual(moved.meta.afo.records);
  expect(regions(fresh)).toEqual(regions(moved));
  expect(fresh.messages.map(x=>x.id)).toEqual(moved.messages.map(x=>x.id));
  expect(svg(fresh)).not.toMatch(/NaN|undefined/);
  const parent=fragmentHierarchy(fresh).referenceChain(firstRef.id).reduce((path,frame)=>framePath(path,"fragment",frame.id),rootPath(fresh));
  const path=framePath(parent,"ref",firstRef.id);
  fresh.navigation=changeMode(fresh.navigation,path,"collapsed");
  expect(svg(fresh).match(/dsd-nested-interaction/g)).toHaveLength(1);
});

it("Case 4: F2 stable message identity and O ordering survive earlier insertion", () => {
  const raw=oCombined();
  const original=raw.meta.afo.records.find(r=>r.id==="relation");
  const newModel=edit(raw,d=>d.messages.unshift({...d.messages[0],id:"inserted"}));
  const fresh=layout(regenerate(reopen(layout(newModel))));
  expect(fresh.meta.afo.records.find(r=>r.id==="relation")).toEqual(original);
  expect(resolve(fresh,original.targets[1]).record.id).toBe("last");
  expect(fresh.references.map(r=>r.participantBindings)).toEqual([{a:"a"},{a:"b"}]);
});
