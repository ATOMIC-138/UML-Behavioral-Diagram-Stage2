import { expect, it } from "vitest";
import { prettyToRaw } from "../../src/sequence/pretty/adapter.js";
import fragments from "../../src/sequence/pretty/fragments.json";
import messages from "../../src/sequence/pretty/messages.json";
import { computeInitialLayout } from "../../src/sequence/layout/layoutEngine.js";
import { createSvgRoot, SELF_MESSAGE_LOOP_HEIGHT } from "../../src/sequence/renderer/umlPrimitives.js";
import { renderSequenceModel, renderModelToSvgString } from "../../src/sequence/renderer/sequenceSvgRenderer.js";
import { serializeLayout, parseImportedJson } from "../../src/sequence/persistence/storage.js";
import { addLifeline, updateLifeline, deleteLifeline, moveLifeline, updateFragment, addFragmentInteraction, removeFragmentInteraction, moveMessage, moveFragment, updateMessage } from "../../src/sequence/editor/editorState.js";
import { setRegion } from "../../src/sequence/shared/coregion.js";

const generate = input => computeInitialLayout(prettyToRaw(structuredClone(input)));
const reopen = model => parseImportedJson(serializeLayout(model), computeInitialLayout).model;

it("rows 1–2: participant identities and all UML roles survive creation, edits and regeneration", () => {
  const roles = ["actor", "boundary", "control", "entity", "database"];
  const input = { algebra:"i", model:{
    participants: roles.map((role, i) => ({id:"p"+i, role, label:role})),
    interactions:{i:{from:"p0",to:"p1",type:"sync",label:"call"}},
  }};
  let model = generate(input);
  model = addLifeline(model, {id:"extra",label:"New"}).model;
  model = updateLifeline(model,"extra",{label:"Renamed",role:"entity"});
  model = moveLifeline(model,"extra",55);
  const saved = reopen(model);
  expect(saved.lifelines.find(l=>l.id==="extra")).toMatchObject({label:"Renamed",role:"entity"});
  model = deleteLifeline(saved,"extra");
  const fresh = generate({...input,model:model.meta.context});
  expect(fresh.lifelines.map(l=>l.role)).toEqual(roles);
  expect(fresh.lifelines.map(l=>l.id)).toEqual(input.model.participants.map(p=>p.id));
  const svg = renderModelToSvgString(fresh);
  for (const role of roles) expect(svg).toContain('data-role="'+role+'"');
});

it("rows 4, 8–10: arrow notation, missing ends, lifecycle and edited self-message sort", () => {
  let model = generate(messages);
  expect(model.messages[0].sender).toBeFalsy();
  expect(model.messages[8].receiver).toBeFalsy();
  expect(model.lifelines).toHaveLength(3);
  model = updateMessage(model,model.messages[9].id,{label:"selfAsyncEdited"});
  model = moveMessage(model,model.messages[6].id,model.messages[6].y+10);
  model = reopen(model);
  const svg = createSvgRoot(960,540,"Messages",null);
  const {messages:elements, lifelines} = renderSequenceModel(svg,model);
  const group = i => elements.get(model.messages[i].id).toSvgString();
  expect(group(0)).toContain("<circle");
  expect(model.messages[0].sender).toBeFalsy();
  expect(group(1)).toContain("<polygon");
  expect(group(2)).toContain("<polygon");
  expect(group(3)).toContain('stroke-dasharray="6 4"');
  expect(group(4)).toContain("<polyline");
  expect(group(6)).toContain("uml-destroy-cross");
  const stem = lifelines.get("c").group.children.find(node=>node.getAttribute("class")==="dsd-lifeline-line");
  expect(Number(stem.getAttribute("y1"))).toBe(model.messages[3].y+18);
  expect(Number(stem.getAttribute("y2"))).toBe(model.messages[6].y);
  expect(group(7)).toContain('stroke-dasharray="6 4"');
  expect(group(8)).toContain("<circle");
  expect(model.messages[8].receiver).toBeFalsy();
  expect(group(9)).toContain('data-message-type="self"');
  expect(group(9)).toContain("<polyline");
  expect(group(9)).not.toContain("<polygon");
  expect(group(9)).toContain("selfAsyncEdited");
});

it("rows 8 and 23: signal and return self-loops preserve notation and coregion encloses receive event", () => {
  const model = generate({algebra:"signal >> reply",model:{
    participants:[{id:"a"}],
    interactions:{signal:{from:"a",to:"a",type:"signal",label:"signal",signalRefId:"sig",payload:["x"]},
      reply:{from:"a",to:"a",type:"reply",label:"done"}}
  }});
  const m = model.messages[0];
  const withRegion = reopen(setRegion(model,"span","a",[{messageId:m.id,end:"send"},{messageId:m.id,end:"receive"}]));
  const svg = createSvgRoot(960,540,"Self",null);
  const {messages:elements} = renderSequenceModel(svg, withRegion);
  expect(withRegion.messages[0]).toMatchObject({type:"asynchronous",asyncKind:"signal",signalRefId:"sig"});
  expect(elements.get(m.id).toSvgString()).toContain("<polyline");
  expect(elements.get(model.messages[1].id).toSvgString()).toContain('stroke-dasharray="6 4"');
  expect(svg.toSvgString()).toContain(" "+(m.y+SELF_MESSAGE_LOOP_HEIGHT+10)+' h24"');
});

it.each(["par","opt","loop","break","critical","strict","seq","neg","assert","ignore","consider"])("rows 12–21: %s projects, stays scoped, and reopens after an edit", type => {
  let model = generate(fragments);
  const f = model.fragments.find(f=>f.type===type);
  expect(f).toBeDefined();
  const before = structuredClone(f.operands);
  if (type==="ignore" || type==="consider") {
    model = addFragmentInteraction(model,f.id,"i2");
    // i2 is already present for ignore, but removing i2 remains a real edit.
    model = removeFragmentInteraction(model,f.id,"i2");
  } else {
    model = updateFragment(model,f.id,{label:"edited "+type,
      ...(["opt","loop","break","assert"].includes(type) ? {operandGuards: f.operands.map((o,i)=>i===0 ? "edited guard" : o.guard ?? "") } : {})});
    if (type==="break") model = moveFragment(model,f.id,0,5);
  }
  const saved = reopen(model).fragments.find(x=>x.id===f.id);
  expect(saved.type).toBe(type);
  expect(saved.operands.map(op=>op.members)).toEqual(before.map(op=>op.members));
  if (type==="ignore" || type==="consider") expect(saved.interactions).not.toContain("i2");
  else {
    expect(saved.label).toBe("edited "+type);
    if (["opt","loop","break","assert"].includes(type)) expect(saved.operands[0].guard).toBe("edited guard");
  }
});
