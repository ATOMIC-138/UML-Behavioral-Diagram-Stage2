import {it,expect} from 'vitest';
import sample from './structuredLoopSample.cjs';
import {loadActivityLib} from './loadActivityLib';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {editData} from '../../src/activity/semanticData';
import {saveActivity,restoreActivity,freshActivity} from '../../src/activity/semanticPersistence';
const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
function start(){
  const {input,projection}=generateActivityProjection(structuredClone(sample),'smart',uml);
  expect(projection.path).toBe('data');
  return {projection,doc:model.prepare(input).doc};
}

it.each(['smart','structured'])('rebuilds the complete loop from identities %s',layout=>{
  const {doc,projection}=start();
  const loop=doc.regions[0].loop;
  expect(loop).toEqual(sample.context.options.dataBindings.structured[0].loop);
  loop.testedFirst=false;
  loop.condition='count < 10';
  const next=editData(projection,doc);
  const file=JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),next)));
  const restored=restoreActivity(file,uml);
  expect(restored.graph).toEqual(next.graph);
  const input=freshActivity(restored,layout,uml);
  expect(input.nodes.every(n=>n.x===undefined)).toBe(true);
  expect(input.edges.every(e=>e.waypoints===undefined)).toBe(true);
  const fresh=model.prepare(input).doc;
  verifyActivityPreview(fresh,restored);
  expect(fresh.regions[0].loop).toEqual(loop);
  const x=id=>fresh.nodes.find(n=>n.id===id).x;
  expect(x('init')).toBeLessThan(x('step'));
  expect(x('step')).toBeLessThan(x('check'));
  const svg=uml.exportSVG(model.toDrawing(fresh));
  for(const token of ['«loop»','Test Last','count &lt; 10','init','check','step','seed','total']) expect(svg).toContain(token);
  file.activityData.graph.regions[0].loop.variables[0].result='missing';
  expect(()=>restoreActivity(file,uml)).toThrow();
});
it.each([
 ['duplicate role',l=>l.body.push('check')],['missing setup member',l=>l.setup=[]],
 ['unknown member',l=>l.body=['bad']],['no condition',l=>l.condition=' '],
 ['position',l=>l.testedFirst=1],['decider',l=>l.decider='next'],
 ['body output',l=>l.variables[0].bodyOutput='ok'],['input',l=>l.variables[0].input='total'],
 ['identity',l=>l.variables[0].id='check'],['wrong type',(_,r)=>r.pins[0].type='String']
])('rejects %s without changing the accepted projection',(_,change)=>{
  const {doc,projection}=start(), prior=structuredClone(projection);
  change(doc.regions[0].loop,doc.regions[0]);
  expect(()=>editData(projection,doc)).toThrow();
  expect(projection).toEqual(prior);
});
