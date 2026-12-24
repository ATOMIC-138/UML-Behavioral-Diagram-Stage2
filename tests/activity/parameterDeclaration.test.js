import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {loadActivityLib} from './loadActivityLib';
import {parameterExample} from '../../src/activity/dataExample';
import {generateActivityProjection,verifyActivityPreview} from '../../src/activity/semanticIntegration';
import {saveActivity,restoreActivity,freshActivity} from '../../src/activity/semanticPersistence';
import {readActivityDeclaration} from '../../src/activity/activityDeclaration';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const declaration = parameterExample.context.options.activityDeclaration;
const project = options => ({name:'Transfer',source:'iWork . C',context:{interactions:{},options}});

it.each(['smart', 'structured'])('projects streaming by declaration ID across all directions in %s', mode => {
  const parameters = ['in','out','inout','return'].flatMap(direction =>
    [true, false].map(streaming => ({ id: direction + streaming, direction, streaming, name:'Copy', typeId:'Report' })));
  const activityDeclaration = {version:1,id:'transfer',name:'Transfer',parameters};
  const { input, projection } = generateActivityProjection(project({activityDeclaration}),mode,uml);
  const doc = model.prepare(input).doc;
  const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection)));
  const restored = restoreActivity(file,uml);
  const rebuilt = model.prepare(freshActivity(restored,mode,uml)).doc;
  verifyActivityPreview(rebuilt,restored);
  expect(rebuilt.meta.activity).toEqual(activityDeclaration);
  const drawing = model.toDrawing(rebuilt);
  for (const {id,streaming} of parameters) {
    const node = rebuilt.nodes.find(n => n.parameterId === id);
    const symbol = drawing.nodes.find(n => n.id === node.id);
    expect(!!symbol.streaming).toBe(streaming);
    expect(node.height).toBeGreaterThanOrEqual(uml.symbolSize(node,streaming).height);
  }
  expect(uml.exportSVG(drawing).match(/\{stream\}/g)).toHaveLength(4);
});

it.each([null, 1, 'true', {}])('rejects a non-Boolean parameter Streaming flag %#', streaming => {
  const invalid = structuredClone(declaration);
  invalid.parameters[0].streaming = streaming;
  expect(() => readActivityDeclaration(invalid)).toThrow(/parameter/);
});

it.each(['smart','structured'])('projects versioned declarations without a layout overlay in %s', mode => {
  const activityDeclaration = {version:1,id:'review',name:'Review',parameters:
    ['in','out','inout','return'].map(direction => ({id:direction,name:'Report',typeId:'Document',direction}))};
  const {input,projection} = generateActivityProjection(project({activityDeclaration}),mode,uml);
  const doc = model.prepare(input).doc;
  const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection)));
  const restored = restoreActivity(file,uml);
  const next = model.prepare(freshActivity(restored,mode,uml)).doc;
  verifyActivityPreview(next,projection);
  const frame = uml.activityFrame(next);
  for (const p of activityDeclaration.parameters) {
    const n = next.nodes.find(n => n.parameterId === p.id);
    expect(n).toMatchObject({id:'parameter.'+p.id,type:'object',objectType:p.typeId,label:p.name});
    expect(n.x+n.width/2).toBeCloseTo(p.direction === 'in' ? frame.x : frame.x+frame.w);
  }
  expect(next.meta.activity).toEqual(activityDeclaration);
});
it.each([{}, {...declaration,version:2}, {...declaration,parameters:[declaration.parameters[0],declaration.parameters[0]]},
  ...['direction','id','typeId','name'].map(key => ({...declaration,parameters:[{...declaration.parameters[0],[key]:''}]}))
])('rejects incomplete, duplicate or unsupported declarations %#', value => {
  expect(() => readActivityDeclaration(value)).toThrow();
});
it('rejects competing declaration sources instead of silently choosing one',() => {
  expect(() => generateActivityProjection(project({activityDeclaration:declaration,
    dataBindings:{nodes:[],edges:[],activity:declaration}}),'smart',uml)).toThrow(/one activity/);
});
it('continues to read the unversioned parameter layout from Julie',() => {
  const old = JSON.parse(readFileSync('docs/ghip/parameters/parameters-edited.json','utf8'));
  const restored = restoreActivity(old,uml);
  for (const mode of ['smart','structured']) {
    const doc = model.prepare(freshActivity(restored,mode,uml)).doc;
    expect(saveActivity(model.serialize(doc),restored).activityData).toEqual(old.activityData);
  }
});
it('also checks probability on legacy layout imports',() => {
  const layout = {nodes:[],edges:[{id:'edge',probability:0}]};
  expect(restoreActivity(layout)).toBeNull();
  layout.edges[0].probability = '0.2';
  expect(() => restoreActivity(layout)).toThrow(/probability/);
});
