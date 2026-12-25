import {it, expect} from "vitest";
import {prettyToRaw} from "../../src/sequence/pretty/adapter.js";
import {computeInitialLayout} from "../../src/sequence/layout/layoutEngine.js";
import {serializeLayout, parseImportedJson} from "../../src/sequence/persistence/storage.js";
import {sequenceMessageDefinition, saveSequenceMessageDefinition} from "../../src/shared/interaction/diagrams";
import {saveInteractionDefinition} from "../../src/sequence/features/interaction/editing";
import {draftFromDefinition, definitionFromDraft} from "../../src/ui/interactionDraft";

it("Case 5: preserves distinct declarations through property editing, reopen and fresh PA projection", () => {
  const algebra = "call >> event";
  const same = {from:"a",to:"b",label:"notify"};
  const generate = model => computeInitialLayout(prettyToRaw({algebra,model}));
  let diagram = generate({participants:[{id:"a"},{id:"b"}], interactions:{
    call:{...same,type:"async",operationRefId:"op",arguments:["arg"]},
    event:{...same,type:"signal",signalRefId:"sig",payload:["data"]},
  }});
  for (const [i, sort] of ["asynchronous","signal"].entries()) {
    const m = diagram.messages[i];
    const def = sequenceMessageDefinition(diagram,m);
    const draft = draftFromDefinition(def);
    expect(draft.messageSort).toBe(sort);
    draft.args += "Edited";
    diagram = saveSequenceMessageDefinition(diagram,m.id,definitionFromDraft(def,draft,"sd"));
  }
  const saved = parseImportedJson(serializeLayout(diagram),computeInitialLayout).model;
  for (const d of [saved,generate(saved.meta.context)]) {
    expect(d.messages[0]).toMatchObject({type:"asynchronous",asyncKind:"call",operationRefId:"op",arguments:["argEdited"]});
    expect(d.messages[1]).toMatchObject({type:"asynchronous",asyncKind:"signal",signalRefId:"sig",payload:["dataEdited"]});
  }
});

it("switches between asynchronous call and signal without reverting type or leaking payload/arguments", () => {
  const algebra = "call >> event";
  const generate = model => computeInitialLayout(prettyToRaw({algebra,model}));
  let diagram = generate({participants:[{id:"a"},{id:"b"}], interactions:{
    call:{from:"a",to:"b",type:"async",label:"notify",operationRefId:"op",arguments:["arg1"]},
    event:{from:"a",to:"b",type:"signal",label:"alarm",signalRefId:"sig",payload:["p1"]},
  }});

  // Switch call (async) -> signal via saveSequenceMessageDefinition
  let def = sequenceMessageDefinition(diagram, diagram.messages[0]);
  let draft = draftFromDefinition(def);
  draft.messageSort = "signal";
  draft.signalRefId = "sigNew";
  draft.args = "payloadNew";
  diagram = saveSequenceMessageDefinition(diagram, diagram.messages[0].id, definitionFromDraft(def, draft, "sd"));
  expect(diagram.meta.context.interactions.call.type).toBe("signal");
  expect(diagram.meta.context.interactions.call.payload).toEqual(["payloadNew"]);
  expect(diagram.meta.context.interactions.call.arguments).toBeUndefined();

  // Switch event (signal) -> async call via saveInteractionDefinition (explicitBindings = true)
  def = sequenceMessageDefinition(diagram, diagram.messages[1]);
  draft = draftFromDefinition(def);
  draft.messageSort = "asynchronous";
  draft.operationRefId = "opNew";
  draft.args = "argNew";
  diagram = saveInteractionDefinition(diagram, diagram.messages[1].id, definitionFromDraft(def, draft, "sd"));
  expect(diagram.meta.context.interactions.event.type).toBe("async");
  expect(diagram.meta.context.interactions.event.arguments).toEqual(["argNew"]);
  expect(diagram.meta.context.interactions.event.payload).toBeUndefined();

  const saved = parseImportedJson(serializeLayout(diagram), computeInitialLayout).model;
  for (const d of [saved, generate(saved.meta.context)]) {
    expect(d.messages[0]).toMatchObject({type:"asynchronous",asyncKind:"signal",signalRefId:"sigNew",payload:["payloadNew"]});
    expect(d.messages[1]).toMatchObject({type:"asynchronous",asyncKind:"call",operationRefId:"opNew",arguments:["argNew"]});
  }
});
