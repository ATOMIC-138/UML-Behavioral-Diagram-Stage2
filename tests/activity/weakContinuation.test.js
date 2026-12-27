import {it,expect} from 'vitest';
import {weakPlan,confirmOrder} from '../../src/activity/weakPlan';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {generateProcessDiagram} from '../../src/conversion/convertDiagram';
import {freshActivity,restoreActivity,saveActivity} from '../../src/activity/semanticPersistence';
import {loadActivityLib} from './loadActivityLib';

const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
const source='i1 seq (ref Prepare)';
const definitions=body=>({Prepare:{kind:'AD',source:'ref Inner'},Inner:{kind:'AD',source:body}});

for (const route of ['native','common']) {
  for (const mark of ['C','©']) it.each(['p','q'])(route+' retains the exposed '+mark+' on the local return for %s',participant=>{
    const context={definitions:definitions('i2 . '+mark)};
    const plan=weakPlan(source,context);
    context.weakSequence=confirmOrder(plan,['p',participant]);
    expect(plan.sites[1].callPath.map(s=>JSON.parse(s)[0])).toEqual(['Prepare','Inner']);
    const project={source,context,name:'Nested'};
    function generate(){
      if(route==='native')return generateActivityProjection(project,'smart',uml);
      const input=JSON.parse(generateProcessDiagram(project,'activity').file);
      return {input,projection:restoreActivity(input,uml)};
    }
    function check(doc){
      const exits=doc.nodes.filter(n=>n.type==='connector');
      expect(exits).toMatchObject([{label:'C',continuation:true}]);
      const id=exits[0].id;
      expect(doc.edges.filter(e=>e.to===id || e.from===id)).toMatchObject([{from:'a1',to:id}]);
      expect(doc.edges.some(e=>e.from==='a0' && e.to==='a1')).toBe(participant==='p');
      expect(doc.nodes.filter(n=>n.type==='flowFinal')).toHaveLength(participant==='p'?0:1);
      expect(doc.nodes.some(n=>n.type==='join')).toBe(false);
    }
    const {input,projection}=generate();
    const doc=model.prepare(input).doc;
    check(doc);
    const restored=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection))),uml);
    for(const mode of ['smart','structured']){
      const fresh=model.prepare(freshActivity(restored,mode,uml)).doc;
      verifyActivityPreview(fresh,restored);
      check(fresh);
    }
    context.definitions.Inner.source='i2 . 0';
    expect(generate).toThrow();
    context.definitions.Inner.source='i2 . '+(mark==='C'?'©':'C');
    expect(generate).toThrow();
  });
}
it.each(['i2 . 0','i2 . ◉','C','(i2 . C) par i3','i2 . C . i3'])('does not erase or guess the exit of %s',body=>{
  expect(()=>weakPlan(source,{definitions:definitions(body)})).toThrow();
});
it('does not treat a non-final reference as an exposed exit',()=>{
  expect(()=>weakPlan('ref Prepare seq i1',{definitions:definitions('i2 . C')})).toThrow();
});
