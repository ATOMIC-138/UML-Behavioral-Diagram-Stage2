import {it,expect} from 'vitest';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {editData} from '../../src/activity/semanticData';
import {readLibrary} from '../../src/shared/libraries/model';
import {restoreActivity,saveActivity,freshActivity} from '../../src/activity/semanticPersistence';
import {loadActivityLib} from './loadActivityLib';
import rows from './phase7Cases.cjs';
const uml=loadActivityLib('uml-bridge.js'),model=loadActivityLib('model.js');
function graph(p){
 const {input,projection}=generateActivityProjection(p,'smart',uml);
 const doc=model.prepare(input).doc;
 verifyActivityPreview(doc,projection);
 const restored=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection))),uml);
 for(const mode of ['structured','smart']){
   const d=model.prepare(freshActivity(restored,mode,uml)).doc;
   verifyActivityPreview(d,projection);
   expect(uml.exportSVG(model.toDrawing(d))).not.toMatch(/NaN|Infinity/);
 }
 return {doc,projection};
}
for(const {p,id,base,key} of rows.filter(r=>r.arm==='C'))it('single field removal and exact restoration '+id+' '+key,()=>{
 const control=structuredClone(rows.find(r=>r.id===id&&r.arm===base).p);
 const fixed=structuredClone(p);
 const path=key.split('.'),field=path.pop(),owner=q=>path.reduce((a,b)=>a[b],q.context);
 owner(fixed)[field]=owner(control)[field];
 expect(fixed).toEqual(control);
 const original=graph(control).projection;
 if(['4.2','4.8'].includes(id))expect(graph(p).projection.graph).not.toEqual(original.graph);
 else expect(()=>graph(p)).toThrow();
 expect(graph(fixed).projection).toEqual(original);
});
const sample=()=>structuredClone(rows.find(r=>r.id==='4.2'&&r.arm==='B').p);
it.each(['createObject','destroyObject','valueSpecification','readVariable','writeVariable',
 'addVariableValue','removeVariableValue','clearVariableValue'])('round trips derived library %s targets',kind=>{
 const p=sample(),output=['createObject','readVariable','valueSpecification'].includes(kind);
 const dir=output?'outputs':'inputs';
 const definition={id:'I1',name:'Action',receiverTypeId:'B2',ad:{kind,...(kind!=='clearVariableValue'&&{[dir]:['item : Sensor']})}};
 const lib=p.context.library;
 lib.interactions=[definition];
 p.context.library=readLibrary(lib);
 const {doc}=graph(p);
 expect(doc.nodes.filter(n=>n.specialAction)).toHaveLength(3);
 for(const n of doc.nodes.filter(n=>n.specialAction)){
   expect(n.specialAction).toMatchObject({kind,target:'B2'});
   if(kind!=='clearVariableValue')expect(n.pins[0]).toMatchObject({id:n.specialAction.pinId,type:'Sensor',dir:output?'out':'in'});
 }
});
it('selects explicit operation IDs across overloads and rejects wrong receivers',()=>{
 const p=sample(),lib=p.context.library;
 lib.structure.push({...lib.structure.find(s=>s.id==='OP1'),id:'OP2',signature:'Sensor.read(id)'});
 Object.assign(lib.interactions[0],{operationRefId:'OP2',signature:'Sensor.read(id)'});
 const {doc,projection}=graph(p);
 const n=doc.nodes.find(n=>n.usageId==='S2');
 expect(n.invocation).toMatchObject({receiverRoleId:'right',operationRefId:'OP2',signature:'Sensor.read(id)'});
 n.invocation.receiverRoleId='enabled';
 expect(()=>editData(projection,doc)).toThrow();
});
it('rejects collection type substitution even with matching feature spelling',()=>{
 const p=structuredClone(rows.find(r=>r.id==='7.5'&&r.arm==='B').p);
 const {doc}=graph(p);
 expect(doc.nodes.filter(n=>n.boundary).map(n=>[n.boundary.dir,n.boundary.elementTypeId]).sort()).toEqual([['in','B2'],['out','B2']]);
 p.context.library.structure.find(s=>s.id==='left').typeId='BOOL';
 expect(()=>graph(p)).toThrow();
});
