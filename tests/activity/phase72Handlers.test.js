import {it,expect} from 'vitest';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {restoreActivity,saveActivity,freshActivity} from '../../src/activity/semanticPersistence';
import {loadActivityLib} from './loadActivityLib';
import shared from './sharedHandlers.cjs';
const uml=loadActivityLib('uml-bridge.js'),model=loadActivityLib('model.js');
function project(p){
 const {input,projection}=generateActivityProjection(p,'smart',uml);
 const doc=model.prepare(input).doc;
 verifyActivityPreview(doc,projection);
 const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection))),uml);
 const result=[doc,...['structured','smart'].map(mode=>model.prepare(freshActivity(saved,mode,uml)).doc)];
 for(const d of result){
   verifyActivityPreview(d,projection);
   expect(uml.exportSVG(model.toDrawing(d))).not.toMatch(/NaN|Infinity/);
 }
 return result;
}
for(const notes of [false,true])it('binds three distinct sites in nested handlers, notes='+notes,()=>{
 const p=shared();
 if(notes)p.context.notes=[{text:'Keep this',attachTo:'iFix'}];
 for(const d of project(p)){
   expect(d.nodes.filter(n=>n.libraryBinding).map(n=>n.libraryBinding.siteId)).toEqual(['S1','S2','S3']);
   expect(d.edges.filter(e=>e.handler).map(e=>e.kind).sort()).toEqual(['exception','interrupt']);
   if(notes)expect(d.notes[0].text).toBe('Keep this');
 }
});
import {changeHandler,handlerContext} from '../../src/activity/handlerAuthoring';
it('remaps just the selected owner without mutating the shared record',()=>{
 const p=shared(),before=structuredClone(p);
 const source=changeHandler(p.source,{action:'replace',index:1,scope:-1,kind:'catch',event:'B2',body:'iNew . C'});
 const context=handlerContext(p.context,p.source,source);
 expect(p).toEqual(before);
 expect(context.library.processes[0]).toEqual(before.context.library.processes[0]);
 for(const d of project({...p,source,context})){
   expect(d.nodes.filter(n=>n.libraryBinding).map(n=>n.libraryBinding.conditionId)).toEqual(['C1','C2','C3']);
 }
 expect(()=>handlerContext(p.context,p.source,source.replace('iNew','i1'))).toThrow(/Ambiguous/);
});
it('rebinds the nested event onto the ordinary exit and preserves the exception',()=>{
 const p=shared();
 p.context.notes=[{text:'Keep this',attachTo:'iFix'}];
 p.context.options.interruptExits={e4:'e5'};
 for(const d of project(p)){
   expect(d.edges.filter(e=>e.kind==='interrupt').map(e=>[e.id,e.handler.sourceEdgeId])).toEqual([['e5','e4']]);
   expect(d.edges.find(e=>e.kind==='exception').handler.targetId).toBe('B2');
 }
});
