import {it,expect} from 'vitest';
import {loadActivityLib} from './loadActivityLib';
import {dataExample} from '../../src/activity/dataExample';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {editData} from '../../src/activity/semanticData';
import {saveActivity,restoreActivity,freshActivity} from '../../src/activity/semanticPersistence';

const uml=loadActivityLib('uml-bridge.js'), model=loadActivityLib('model.js');
it.each(['continuous','discrete'])('D preserves direct and buffered flows during %s edits',rateKind=>{
  const context=structuredClone(dataExample.context);
  const {nodes,edges}=context.options.dataBindings;
  nodes.push({id:'audit',type:'action',label:'Audit',pins:[{id:'copy',dir:'in',type:'Order',name:'copy'}]});
  edges.push({id:'direct',from:'desk',sourcePin:'deskOrder',to:'audit',targetPin:'copy'});
  const {input,projection}=generateActivityProjection({name:'D',source:dataExample.pa,context},'smart',uml);
  const doc=model.prepare(input).doc;
  doc.nodes.find(n=>n.id==='desk').pins[0].name='renamed';
  doc.regions[0].mode='stream';
  const properties={rateKind,rate:'12',units:'Hz',label:'[paid]',name:'desk delivery',constraint:'{batch}'};
  Object.assign(doc.edges.find(e=>e.id==='deskFlow'),properties);
  const next=editData(projection,doc);
  const persisted=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),next))),uml);
  for(const layout of ['smart','structured']){
    const fresh=model.prepare(freshActivity(persisted,layout,uml)).doc;
    verifyActivityPreview(fresh,next);
    const g=editData(next,fresh).graph;
    expect(g.nodes.filter(n=>n.type==='centralBuffer')).toMatchObject([{id:'queue',objectType:'Order',state:'ready'}]);
    expect(g.edges).toEqual(projection.graph.edges.map(e=>e.id==='deskFlow'?{...e,...properties}:e));
    expect(g.edges.filter(e=>e.sourcePin==='deskOrder').map(e=>e.to).sort()).toEqual(['audit','queue']);
    const svg=uml.exportSVG(model.toDrawing(fresh));
    for(const label of ['renamed','«stream»','«'+rateKind+'» 12 Hz','{batch}','direct','deskFlow']) expect(svg).toContain(label);
  }
});

it.each(['smart','structured'])('combines selection, transformation and weight on an expansion flow in %s',layout=>{
  const {input,projection}=generateActivityProjection({...dataExample,source:dataExample.pa},layout,uml);
  const doc=model.prepare(input).doc;
  const queue=doc.nodes.find(n=>n.id==='queue');
  queue.selectionBehavior={id:'queue-rule',reference:'Oldest'};
  const edge=doc.edges.find(e=>e.id==='deskFlow');
  Object.assign(edge,{name:'delivery',label:'[ready]',weight:'batchSize',rateKind:'discrete',rate:'12',units:'Hz',constraint:'{batch}',
    selectionBehavior:{id:'desk-rule',reference:'Priority < 3'},
    transformationBehavior:{reference:'normalize',sourceType:'Order',resultType:'Order'}});
  const prior=editData(projection,doc);
  edge.constraint='{verified}';
  const next=editData(prior,doc);
  expect(next.graph.edges).toEqual(prior.graph.edges.map(e=>e.id===edge.id?{...e,constraint:edge.constraint}:e));
  const persisted=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),next))),uml);
  const fresh=model.prepare(freshActivity(persisted,layout,uml)).doc;
  verifyActivityPreview(fresh,next);
  expect(editData(next,fresh).graph).toEqual(next.graph);
  const svg=uml.exportSVG(model.toDrawing(fresh));
  for(const label of ['data-selection-edge="deskFlow"','data-selection-node="queue"','«selection» Priority &lt; 3',
    '«selection» Oldest','«transformation» normalize (Order → Order)','{weight = batchSize}','«discrete» 12 Hz'])
    expect(svg).toContain(label);
});
