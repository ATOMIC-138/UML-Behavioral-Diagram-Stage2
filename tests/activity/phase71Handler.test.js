import {handlerIdentity,restorePlainIdentity} from '../../src/activity/handlerIdentity';
import {it,expect} from 'vitest';
import {handlerPlan,changeHandler} from '../../src/activity/handlerAuthoring';
import {generateActivityProjection, verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {saveActivity,restoreActivity,freshActivity} from '../../src/activity/semanticPersistence';
import {loadActivityLib} from './loadActivityLib';
const uml=loadActivityLib('uml-bridge.js'),model=loadActivityLib('model.js');
function round(source,options={regionConditions:{}}){
  const {input,projection}=generateActivityProjection({name:'Scopes',source,context:{interactions:{},options}},'smart',uml);
  const doc=model.prepare(input).doc;
  const restored=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection))),uml);
  for(const layout of ['smart','structured']){
    const d=model.prepare(freshActivity(restored,layout,uml)).doc;
    verifyActivityPreview(d,restored);
    const ids=[...d.nodes,...d.edges,...d.regions].map(r=>r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for(const e of d.edges){
      expect(ids).toContain(e.from); expect(ids).toContain(e.to);
    }
    expect(uml.exportSVG(model.toDrawing(d))).not.toMatch(/NaN|Infinity/);
  }
  return doc;
}
const add={action:'add',kind:'catch',scope:0,event:'Failure',body:'iRecover . C'};
it.each(['catch','interrupt','accept'])('creates, replaces, then removes a %s scope',kind=>{
  const source='iWork . C',event=kind==='catch'?'Error':'iStop';
  const withHandler=changeHandler(source,{...add,kind,event});
  const doc=round(withHandler);
  expect(doc.edges.filter(e=>e.handler).map(e=>e.handler.kind)).toEqual([kind]);
  const changed=changeHandler(withHandler,{...add,action:'replace',kind:kind==='accept'?'interrupt':'accept',
    index:0,scope:-1,event:'iNext',body:'iAudit . C'});
  const next=round(changed);
  expect(next.nodes.find(n=>n.interaction==='iAudit')).toBeTruthy();
  expect(next.nodes.find(n=>n.interaction==='iRecover')).toBeFalsy();
  expect(changeHandler(changed,{action:'remove',index:0})).toBe(source);
});
it('keeps a handler input name distinct from its type and ID',()=>{
  const source=changeHandler('iWork',add);
  const error=round(source).edges.find(e=>e.handler);
  const options={regionConditions:{},handlerPinNames:{[error.id]:'fault'}};
  const doc=round(source,options);
  expect(doc.nodes.find(n=>n.id===error.to).pins.find(p=>p.id===error.targetPin))
    .toMatchObject({name:'fault',type:'Failure',role:'exception'});
  expect(()=>round(source,{...options,handlerPinNames:{invalid:'name'}})).toThrow();
});
it('moves the protection to a different occurrence and back to a larger scope',()=>{
  const source=changeHandler('iA . iB . C',{...add,scope:1});
  const plan=handlerPlan(source);
  const next=changeHandler(source,{...add,action:'replace',index:0,scope:plan.scopes.findIndex(s=>s.text==='iB')});
  const doc=round(next);
  const flow=doc.edges.find(e=>e.handler);
  expect(doc.nodes.find(n=>n.id===flow.from).interaction).toBe('iB');
  const big=round(changeHandler(next,{...add,action:'replace',index:0}));
  expect(big.regions.map(r=>r.id)).toContain(big.edges.find(e=>e.handler).from);
});
it('deletes only the selected sibling and refuses a malformed replacement',()=>{
 const source='([catch["A": iA . C, "B": iB . C]]: iWork . C)';
 const doc=round(changeHandler(source,{action:'remove',index:0}));
 expect(doc.edges.filter(e=>e.handler).map(e=>e.name)).toEqual(['B']);
 expect(()=>changeHandler(source,{...add,kind:'interrupt',event:' ]: i1'})).toThrow();
 expect(()=>changeHandler(source,{...add,body:'i1 seq'})).toThrow();
});
it('keeps local action and edge identity through creation, scope migration and deletion',()=>{
  function step(source,prev){
    const context=source.includes('catch')?{options:{regionConditions:{}}}:{};
    const generate=()=>generateActivityProjection({source,context,name:'Scope'},'smart',uml);
    let {input,projection}=generate();
    if(prev){
      const identity=handlerIdentity(prev,input,source);
      if(projection.path==='handlers'){
        context.options.handlerIdentity=identity;
        ({input,projection}=generate());
        const copy=structuredClone(identity);
        copy.ids.n1=copy.ids.n2;
        context.options.handlerIdentity=copy;
        expect(generate).toThrow();
        context.options.handlerIdentity=identity;
      }else restorePlainIdentity(projection,identity);
    }
    const prepared=model.prepare(freshActivity(projection,'smart',uml)).doc;
    const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(prepared),projection))),uml);
    const d=model.prepare(freshActivity(saved,'structured',uml)).doc;
    verifyActivityPreview(d,saved);
    return d;
  }
  const a=step('iA . iB . C');
  const b=step('([catch["Fault": iFix . C]]: iA) . iB . C',a);
  const c=step('iA . ([catch["Fault": iFix . C]]: iB) . C',b);
  const d=step('iA . iB . C',c);
  const identity=(doc,name)=>{const n=doc.nodes.find(n=>n.interaction===name);return [n.id,n.usageId];};
  for(const v of [b,c,d]){
    for(const name of ['iA','iB'])expect(identity(v,name)).toEqual(identity(a,name));
    expect(v.edges.filter(e=>e.kind==='control').map(e=>e.id).sort()).toEqual(a.edges.map(e=>e.id).sort());
  }
  expect(identity(c,'iFix')).toEqual(identity(b,'iFix'));
  expect(c.edges.find(e=>e.handler).targetPin).toEqual(b.edges.find(e=>e.handler).targetPin);
  expect(()=>handlerIdentity(c,step('iA . iA . C'),'iA . iA . C')).toThrow(/Repeated/);
});
