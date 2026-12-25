import {it,expect} from "vitest";
import {setRegion,regions} from "../../src/sequence/shared/coregion.js";
import {prettyToRaw} from "../../src/sequence/pretty/adapter.js";
import {computeInitialLayout} from "../../src/sequence/layout/layoutEngine.js";
import {renderModelToSvgString} from "../../src/sequence/renderer/sequenceSvgRenderer.js";
import {serializeLayout,parseImportedJson} from "../../src/sequence/persistence/storage.js";
import {deleteMessage} from "../../src/sequence/editor/editorState.js";

const generate = model => computeInitialLayout(prettyToRaw({algebra:"i par i par i",model}));
const base = generate({participants:[{id:"a"},{id:"b"}],interactions:{i:{from:"a",to:"b",type:"sync",label:"go"}}});
const selection = base.messages.map(m => ({messageId:m.id,end:"receive"}));

it("edits an unordered span and projects the saved usage endpoints into fresh SVG", () => {
  const created = setRegion(base,null,"b",selection);
  const id = regions(created)[0].id;
  const edited = setRegion(created,id,"b",selection.slice(1));
  const saved = parseImportedJson(serializeLayout(edited),computeInitialLayout).model;
  const fresh = generate(saved.meta.context);
  expect(regions(fresh)[0]).toMatchObject({id,unordered:true,lifelineId:"b"});
  expect(regions(fresh)[0].events.map(e=>e.usageId)).toEqual(fresh.messages.slice(1).map(m=>m.usageId));
  expect(renderModelToSvgString(fresh)).toContain('data-coregion="' + id + '"');
  expect(()=>deleteMessage(fresh,"occ2")).toThrow(/Coregion/);
  expect(regions(setRegion(fresh,id,"b",null))).toEqual([]);
});
it("rejects invalid or duplicate events", () => {
  expect(()=>setRegion(base,null,"a",selection)).toThrow();
  expect(()=>setRegion(base,null,"b",[selection[0],selection[0]])).toThrow();
});
