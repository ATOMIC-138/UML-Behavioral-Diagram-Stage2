import { expect, it } from "vitest";
import sample from "../../fixtures/rs-order-conversion.smd.json";
import { generateProcessDiagram } from "../../src/conversion/convertDiagram";
import { createSvgRoot, noteGeometry } from "../../src/sequence/renderer/umlPrimitives.js";
import { renderSequenceModel, renderModelToSvgString } from "../../src/sequence/renderer/sequenceSvgRenderer.js";

const base = { lifelines: [{id:"a",x:200},{id:"b",x:500}] };
const msg = (type, sender, receiver, y = 160) => ({id:"m",type,sender,receiver,y,label:"go"});
const bar = {id:"bar",lifeline:"b",startY:130,endY:240};
function render(extra, interactive = false) {
  const model = { ...base, ...extra };
  const original = structuredClone(model);
  const svg = createSvgRoot(960,540,"Check",null);
  const handles = renderSequenceModel(svg, model, { interactive });
  expect(model).toEqual(original);
  return {svg:svg.toSvgString(), ...handles};
}

it("fits a supplied execution while respecting a different participant's destruction", () => {
  const out = render({activations:[{...bar,endY:950}],messages:[msg("destroy","b","a",300)]});
  expect(out.canvas.height).toBeGreaterThanOrEqual(974);
  expect(out.lifelines.get("a").group.children[0].getAttribute("y2")).toBe("300");
  expect(+out.lifelines.get("b").group.children[0].getAttribute("y2")).toBeGreaterThanOrEqual(950);
});

it.each([
  ["synchronous","a","b",206,494], ["reply","b","a",494,206],
  ["asynchronous","b","a",494,206], ["found",null,"b",417,494],
  ["lost","b",null,506,583], ["destroy","a","b",206,490],
  ["create","a","b",206,452],
])("keeps %s endpoints on bars or their special symbols", (type,from,to,start,end) => {
  const activations = [bar,{...bar,id:"a1",lifeline:"a"}];
  const out = render({messages:[msg(type,from,to)],activations});
  const line = out.messages.get("m").children[0];
  expect(+line.getAttribute("x1")).toBe(start);
  expect(+line.getAttribute("x2")).toBe(end);
});

it("uses the exposed edges of nested bars with different widths", () => {
  const activations = [bar,{...bar,id:"inner",level:1,width:22}];
  const out = render({activations,messages:[msg("synchronous","a","b"),
    {...msg("reply","b","a",250),id:"later"}]});
  expect(out.messages.get("m").children[0].getAttribute("x2")).toBe("494");
  expect(out.messages.get("later").children[0].getAttribute("x1")).toBe("500");
});

it.each([["right",506,512],["left",494,494]])("resolves both ends of a %s self call", (side,start,end) => {
  const activations = [bar,{...bar,id:"nested",level:1,startY:188}];
  const out = render({activations,messages:[{...msg("asynchronous","b","b"),side}]});
  const path = out.messages.get("m").children[0].getAttribute("d");
  expect(path.startsWith("M "+start+" 160 ")).toBe(true);
  expect(path.endsWith("V 188 H "+end)).toBe(true);
});

it("keeps explicit newlines, splits a wide identifier and includes the outline in the viewport", () => {
  const note = {id:"N",x:30,y:510,width:110,height:30,text:"A<&\n"+"W".repeat(72)};
  const {lines,height} = noteGeometry(note);
  expect(lines[0]).toBe("A<&");
  expect(lines.slice(1).join("")).toBe("W".repeat(72));
  const out = render({notes:[note]});
  expect(out.canvas.height).toBeGreaterThanOrEqual(note.y+height+24);
  expect(out.svg).toContain("A&lt;&amp;");
  expect(out.notes.get("N").children.length).toBe(lines.length+2);
});

function alt() {
  const source = "i1 alt[g1,g2] i2 alt[g3] i3";
  return JSON.parse(generateProcessDiagram({name:"Review",source,context:structuredClone(sample.meta.context)},"sequence").file);
}
it("renders each projected guard once without changing the generated document", () => {
  const model = alt();
  expect(model.messages.map(m=>m.guard)).toEqual(["g1","g2","g3"]);
  const out = render(model);
  for (const g of ["[g1]","[g2]","[g3]"]) expect(out.svg.split(g)).toHaveLength(2);
});
it("retains independent conditions even when their text matches the operand", () => {
  const model = alt();
  model.meta.context.interactions.i1.guard = "g1";
  model.messages[1].guard = "paid";
  const out = render(model);
  expect(out.svg).toContain("[g1] Prepare invoice");
  expect(out.svg).toContain("[paid] Pack order");
  expect(out.svg).not.toContain("[g3] Dispatch order");
});
it.each(["sourceStale","libraryLink","noSource","mismatch"])("keeps ambiguous guards for %s", flag => {
  const model = alt();
  if (flag==="sourceStale") model.meta.sourceStale=true;
  if (flag==="libraryLink") model.meta.context.libraryLink={id:"shared"};
  if (flag==="noSource") delete model.meta.source;
  if (flag==="mismatch") model.fragments[0].operands[2].guard="other";
  expect(render(model).svg).toContain("[g1] Prepare invoice");
});
it("uses black ink on export without replacing editor colors or paper masks", () => {
  const model = {...base,messages:[msg("asynchronous","a","b")]};
  expect(render(model,true).svg).toContain('stroke="#111"');
  const xml = renderModelToSvgString(model);
  expect(xml).not.toContain("#111");
  expect(xml).toContain('fill="#FFFFFF"');
  expect(xml).toContain('fill="none"');
});

it("does not reverse a call when supplied execution bars overlap", () => {
  const out = render({lifelines:[{id:"a",x:200},{id:"b",x:210}],messages:[msg("synchronous","a","b")],
    activations:[bar,{...bar,id:"a1",lifeline:"a"}]});
  const line = out.messages.get("m").children[0];
  expect(+line.getAttribute("x1")).toBeLessThan(+line.getAttribute("x2"));
});
