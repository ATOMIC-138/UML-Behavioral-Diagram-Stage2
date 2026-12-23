import { checkProcessDocument } from '../../src/conversion/processDocument';
import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { dataExample } from '../../src/activity/dataExample';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { restoreActivity, saveActivity, freshActivity } from '../../src/activity/semanticPersistence';
import { editData } from '../../src/activity/semanticData';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
function sample(layout = 'smart', example = dataExample) {
  const { input, projection } = generateActivityProjection({ ...example, source: example.pa }, layout, uml);
  const { doc, warnings } = model.prepare(input);
  expect(warnings).toEqual([]);
  expect(projection.path).toBe('data');
  expect(editData(projection, doc).graph).toEqual(projection.graph);
  verifyActivityPreview(doc, projection);
  return {doc, projection};
}
it.each(['smart','structured'])('projects shared data in %s', layout => {
  const {doc} = sample(layout);
  expect(doc.nodes.filter(n => n.type === 'centralBuffer')).toHaveLength(1);
  const incoming = doc.edges.filter(e => e.to === 'queue');
  expect(incoming).toHaveLength(2);
  expect(new Set(incoming.map(e => e.sourcePin)).size).toBe(2);
  expect(new Set(incoming.map(e => e.id)).size).toBe(2);
  sample(layout, uml.examples().find(e => e.name === 'Data store and central buffer'));
});
it.each(['iWork . C','ref ProcessOrder'])('documents the native parser gap for %s', body => {
  expect(() => uml.fromProcessAlgebra('([expansion[parallel,"orders"]]: ' + body + ')', {}, 'smart')).toThrow();
});

const row = (rows, id) => rows.find(x => x.id === id);
it.each(['iterative','parallel','stream'])('retains %s bindings without source replay, coordinates or routes', mode => {
  const {doc, projection} = sample();
  const flow = row(doc.edges, 'deskFlow');
  const pin = row(doc.nodes, flow.from).pins[0];
  Object.assign(pin, { name: 'renamed', type: 'SpecialOrder' });
  Object.assign(flow, {name: 'dispatch', label: '[ready]', constraint: '{batch}', manual: true});
  Object.assign(doc.regions[0], {mode, label: 'Ship orders', padding: 15});
  row(doc.nodes, 'items').boundary.collection = 'pendingOrders';
  const edited = editData(projection, doc);
  const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited)));
  const restored = restoreActivity(file);
  expect(restored).toEqual(edited);
  expect(restored.graph.regions[0]).not.toHaveProperty('padding');
  for (const n of restored.graph.nodes) for (const k of ['x','y','width','height']) expect(n).not.toHaveProperty(k);
  for (const e of restored.graph.edges) for (const k of ['manual','waypoints','sourcePort','targetPort']) expect(e).not.toHaveProperty(k);
  // Discard even the import overlay. No PA engine is available for reconstruction.
  const only = { ...restored, source: '', contextKey: '{}' };
  for (const layout of ['smart','structured']) {
    const rebuilt = model.prepare(freshActivity(only, layout, {})).doc;
    verifyActivityPreview(rebuilt, only);
    expect(row(rebuilt.nodes, 'queue')).toMatchObject({type:'centralBuffer',objectType:'Order',state:'ready'});
    expect(row(rebuilt.nodes, flow.from).pins[0]).toEqual(pin);
    expect(row(rebuilt.edges, flow.id)).toMatchObject({sourcePin:pin.id,to:'queue',name:'dispatch',label:'[ready]',constraint:'{batch}'});
    expect(rebuilt.nodes.filter(n => n.interaction === 'iWork')).toHaveLength(1);
    const region = rebuilt.regions[0];
    expect(region).toMatchObject({mode, members:[rebuilt.nodes.find(n => n.interaction === 'iWork').id], label:'Ship orders'});
    const box = uml.regionBox(rebuilt, region);
    for (const n of rebuilt.nodes.filter(n => n.boundary)) {
      expect(n.y + n.height/2).toBeCloseTo(box.y + (n.boundary.dir === 'in' ? 0 : box.height));
      expect(n.boundary).toEqual(row(doc.nodes,n.id).boundary);
    }
    const svg = uml.exportSVG(model.toDrawing(rebuilt), 'Orders');
    for (const value of [mode,'renamed','batch','Order','Receipt','pendingOrders','dispatch','ready']) expect(svg).toContain(value);
    expect(svg).toContain('«' + mode + '» Ship orders');
    expect(svg.match(/data-kind="expansionNode"/g)).toHaveLength(2);
    expect(svg).not.toMatch(/NaN|Infinity/);
  }
});

it('reconnects pin, buffer and object endpoints without disturbing control or sibling flows', () => {
  const {doc, projection} = sample();
  const desk = row(doc.edges,'deskFlow');
  const target = row(doc.nodes,desk.from);
  target.pins.push({id:'receive',dir:'in',name:'incoming',type:'Order'});
  doc.nodes.push({id:'record',type:'object',objectType:'Order',state:'ready',lane:'main'});
  doc.edges.push({id:'read',from:'queue',to:target.id,targetPin:'receive',kind:'object'});
  const web = row(doc.edges,'webFlow');
  Object.assign(web,{to:target.id,targetPin:'receive'});
  const direct = editData(projection,doc);
  expect(row(direct.graph.edges,'read').from).toBe('queue');
  delete web.targetPin;
  web.to = 'record';
  const reconnected = editData(direct,doc);
  expect(row(reconnected.graph.edges,web.id).to).toBe('record');
  model.deleteEdge(doc,web.id);
  const after = editData(reconnected,doc);
  expect(row(after.graph.edges,desk.id)).toEqual(row(projection.graph.edges,desk.id));
  expect(after.graph.edges.filter(e => e.kind === 'control')).toEqual(projection.graph.edges.filter(e => e.kind === 'control'));
  expect(after.graph.nodes.filter(n => n.id === 'queue')).toHaveLength(1);
});

it.each([
  ['duplicate node', d => d.nodes.push({...row(d.nodes,'queue')})],
  ['duplicate boundary', d => d.nodes.push({...row(d.nodes,'items'),id:'extra'})],
  ['duplicate flow', d => d.edges.push({...row(d.edges,'deskFlow')})],
  ['bad pin owner', d => { row(d.edges,'deskFlow').sourcePin = row(d.edges,'webFlow').sourcePin; }],
  ['reverse direction', d => { row(d.edges,'consume').targetPin = row(d.edges,'produce').sourcePin; }],
  ['fake buffer pin', d => { row(d.edges,'deskFlow').targetPin = 'fake'; }],
  ['missing endpoint', d => { row(d.edges,'deskFlow').to = 'missing'; }],
  ['lost pin', d => model.setPins(d,row(d.edges,'webFlow').from,[])],
  ['detached boundary', d => model.deleteNode(d,'items')],
  ['wrong owner', d => { row(d.nodes,'results').boundary.regionId = 'missing'; }],
  ['wrong side', d => { row(d.edges,'collect').to = 'results'; }],
  ['empty collection', d => { row(d.nodes,'items').boundary.collection = ''; }],
  ['missing element type', d => { delete row(d.nodes,'items').boundary.elementType; }],
  ['unknown mode', d => { d.regions[0].mode = 'invalid'; }],
  ['missing member', d => { d.regions[0].members = ['missing']; }],
])('rejects %s atomically', (_, change) => {
  const {doc, projection} = sample();
  const before = structuredClone(projection);
  change(doc);
  expect(() => editData(projection, doc)).toThrow();
  expect(projection).toEqual(before);
});
it('rejects conflicting snapshots', () => {
  const {doc,projection} = sample();
  const file = saveActivity(model.serialize(doc),projection);
  file.activityData.graph.regions[0].mode = 'stream';
  expect(() => restoreActivity(file)).toThrow();
});

it.each(['parallel','iterative','stream'])('consumes the checked %s attribute and a declared reference', mode => {
  for (const body of ['ref ProcessOrder', 'iWork . C']) {
    const source = '([expansion[' + mode + ',"orders"]]: ' + body + ')';
    const definitions = {ProcessOrder:{kind:'AD',source:'iWork . C'}};
    const checked = checkProcessDocument(source,'AD',{definitions});
    expect(checked.compatible).toBe(true);
    const interactions = { [body.startsWith('ref') ? 'ProcessOrder' : 'iWork']: {inputs:['item : Order'],outputs:['result : Receipt']} };
    const {projection} = generateActivityProjection({source, context:{definitions, interactions}, name:'PA'},'smart',uml,{checked});
    expect(projection.path).toBe('data');
    expect(projection.graph.regions[0].mode).toBe(mode);
    expect(row(projection.graph.nodes,'items').boundary.collection).toBe('orders');
    const members = projection.graph.regions[0].members;
    expect(members).toHaveLength(1);
    if (body.startsWith('ref')) expect(row(projection.graph.nodes,members[0]).ref).toBe('ProcessOrder');
    verifyActivityPreview(model.prepare(freshActivity(projection,'structured',uml)).doc,projection);
  }
});
