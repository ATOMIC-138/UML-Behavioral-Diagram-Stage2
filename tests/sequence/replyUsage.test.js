import {it, expect} from "vitest";
import {prettyToRaw} from "../../src/sequence/pretty/adapter.js";
import {computeInitialLayout} from "../../src/sequence/layout/layoutEngine.js";
import {updateMessage, deleteMessage} from "../../src/sequence/editor/editorState.js";
import {serializeLayout, parseImportedJson} from "../../src/sequence/persistence/storage.js";

it("binds a return to a particular repeated use across reordering and insertion", () => {
  const model = {participants:[{id:"a"},{id:"b"}], interactions:{
    call:{from:"a",to:"b",type:"sync",label:"work"},
    result:{from:"b",to:"a",type:"reply",label:"done"},
  }};
  const raw = prettyToRaw({algebra:"call >> call >> result",model});
  const edited = updateMessage(computeInitialLayout(raw),"occ3",{
    replyToMessageId:"occ2", returnedValues:["42"], resultBindings:["answer"]
  });
  const saved = parseImportedJson(serializeLayout(edited),computeInitialLayout).model;
  const context = saved.meta.context;
  const [first,second,reply] = context.messageUsages;
  context.messageUsages = [{interaction:"call",usageId:"new"},second,first,reply];
  const next = prettyToRaw({algebra:"call >> call >> call >> result",model:context});
  expect(next.messages[3]).toMatchObject({replyToUsageId:second.usageId,returnedValues:["42"],resultBindings:["answer"]});
  expect(next.messages[1].usageId).toBe(second.usageId);
  expect(() => deleteMessage(edited,"occ2")).toThrow(/matching call/);
});
