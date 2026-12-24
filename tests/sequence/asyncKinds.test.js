import {it, expect} from "vitest";
import {prettyToRaw} from "../../src/sequence/pretty/adapter.js";
import {computeInitialLayout} from "../../src/sequence/layout/layoutEngine.js";
import {serializeLayout, parseImportedJson} from "../../src/sequence/persistence/storage.js";
import {sequenceMessageDefinition, saveSequenceMessageDefinition} from "../../src/shared/interaction/diagrams";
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
