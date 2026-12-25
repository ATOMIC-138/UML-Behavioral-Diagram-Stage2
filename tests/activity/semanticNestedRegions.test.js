import { describe, expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const source = '([interrupt[iCancel: iRecover . C]]: ([accept[iEvent: iHandle . C]]: ([catch["PaymentError": iRefund . C]]: iCheck . iPay . C)))';
const context = { interactions: {}, options: { regionConditions: { iCancel: 'orderExpired' } } };
const generate = (layout, options = context) => generateActivityProjection({ source, context: options, name: 'Nested' }, layout, uml);

describe('nested handlers', () => {
  it('preserves a weight on a nested flow while validating source-owned handler bindings', () => {
    const { input, projection } = generate('smart');
    const doc = model.prepare(input).doc;
    const edge = doc.edges.find(e => e.handler?.kind === 'accept');
    edge.weight = 'batchSize';
    edge.probability = 0;
    projection.graph.edges.find(e => e.id === edge.id).probability = 0;
    projection.graph.edges.find(e => e.id === edge.id).weight = edge.weight;
    const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), projection)));
    const restored = restoreActivity(saved, uml);
    for (const layout of ['smart', 'structured']) {
      const fresh = freshActivity(restored, layout, uml);
      expect(fresh.edges.find(e => e.id === edge.id).weight).toBe('batchSize');
      expect(fresh.edges.find(e => e.id === edge.id).probability).toBe(0);
    }
    saved.edges.find(e => e.id === edge.id).weight = 'other';
    expect(() => restoreActivity(saved, uml)).toThrow();
    saved.edges.find(e => e.id === edge.id).weight = ' ';
    saved.activityHandlers.graph.edges.find(e => e.id === edge.id).weight = ' ';
    expect(() => restoreActivity(saved, uml)).toThrow(/weight/);
  });

  it.each(['smart', 'structured'])('keeps independent scopes in %s', layout => {
    const { input, projection } = generate(layout);
    expect(projection.path).toBe('handlers');
    const doc = model.prepare(input).doc;
    verifyActivityPreview(doc, projection);
    const outer = doc.regions.find(r => r.kind === 'interruptible');
    const inner = doc.regions.find(r => r.kind === 'structured');
    expect(outer.members).toContain(inner.id);
    const interrupt = doc.edges.find(e => e.kind === 'interrupt');
    expect(interrupt.from).toBe(outer.id);
    expect(outer.members).not.toContain(interrupt.to);
    expect(doc.nodes.some(n => n.interaction === 'iCancel')).toBe(false);
    const accept = doc.nodes.find(n => n.interaction === 'iEvent');
    expect(doc.edges.find(e => e.from === accept.id).kind).toBe('control');
    const exception = doc.edges.find(e => e.kind === 'exception');
    expect(exception.from).toBe(inner.id);
    expect(doc.nodes.find(n => n.id === exception.to).pins).toContainEqual(
      expect.objectContaining({ id: exception.targetPin, type: 'PaymentError', role: 'exception' }));
    const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), projection)));
    const restored = restoreActivity(saved, uml);
    const fresh = model.prepare(freshActivity(restored, layout, uml)).doc;
    verifyActivityPreview(fresh, restored);
    expect(uml.exportSVG(model.toDrawing(fresh))).toContain('PaymentError');
  });
});

describe('nested region integrity', () => {
  const savedDiagram = () => {
    const { input, projection } = generate('structured');
    const doc = model.prepare(input).doc;
    return JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), projection)));
  };

  it.each(['smart', 'structured'])('folds inner and outer scopes without changing the graph (%s)', layout => {
    const { input, projection } = generate(layout);
    const doc = model.prepare(input).doc;
    const outer = doc.regions.find(r => r.kind === 'interruptible');
    const inner = doc.regions.find(r => r.kind === 'structured');
    const wide = doc.edges.find(e => e.handler?.kind === 'region');
    const caught = doc.edges.find(e => e.handler?.kind === 'catch');
    const ordinary = doc.edges.find(e => e.handler?.kind === 'accept');
    expect(ordinary.handler.protectedRegions).toContain(inner.id);
    const original = JSON.stringify(doc);
    for (const folded of [[inner.id], [inner.id, outer.id], [outer.id], []]) {
      const view = model.handlerView(doc, folded);
      const drawing = uml.PrettyAD.renderer.complete(model.toDrawing(view));
      const edge = drawing.edges.find(e => e.id === wide.id);
      const region = drawing.regions.find(r => r.id === outer.id);
      const [x, y] = edge.lightning;
      expect(Math.min(Math.abs(x-region.x), Math.abs(x-region.x-region.w),
        Math.abs(y-region.y), Math.abs(y-region.y-region.h))).toBeCloseTo(0);
      const svg = uml.exportSVG(drawing);
      expect(svg.includes('iPay')).toBe(!folded.length);
      expect(svg.includes('iEvent')).toBe(!folded.includes(outer.id));
      if (!folded.includes(outer.id)) {
        expect(drawing.edges.find(e => e.id === ordinary.id).lightning).toBeUndefined();
        expect(drawing.edges.find(e => e.id === caught.id).targetPin).toBe(caught.targetPin);
        expect(svg).toContain('PaymentError');
      }
    }
    expect(JSON.stringify(doc)).toBe(original);
    verifyActivityPreview(doc, projection);
  });

  it('distinguishes single-action and structured handler pins for two exception types', () => {
    const pair = source.replace('iRefund . C', 'iRefund . C, "Timeout": iRetry . iReport . C');
    const { input } = generateActivityProjection({ name: 'Pair', source: pair, context }, 'structured', uml);
    const handlers = input.edges.filter(e => e.kind === 'exception');
    expect(handlers.map(e => e.name)).toEqual(['PaymentError', 'Timeout']);
    for (const e of handlers) {
      const target = [...input.nodes, ...input.regions].find(n => n.id === e.to);
      expect(target.pins.find(p => p.id === e.targetPin)).toMatchObject({ role: 'exception', type: e.name });
    }
  });

  it.each([
    ['unknown scope', d => d.activityHandlers.collapsed.push('missing')],
    ['duplicate scope', d => d.activityHandlers.collapsed.push(d.regions[0].id, d.regions[0].id)],
    ['membership cycle', d => d.regions[0].members.push(d.regions[0].id)],
    ['unknown type', d => d.edges.find(e => e.kind === 'exception').name = 'Other'],
    ['wrong target pin', d => d.edges.find(e => e.kind === 'exception').targetPin = 'bad'],
    ['ordinary accept changed to interrupt', d => d.edges.find(e => e.handler?.kind === 'accept').kind = 'interrupt'],
    ['condition mismatch', d => d.meta.source.context.options.regionConditions.iCancel = 'other'],
    ['forged scope', d => {
      d.regions[0].members.pop();
      d.activityHandlers.graph.regions[0].members.pop();
    }],
  ])('rejects %s', (_, corrupt) => {
    const saved = savedDiagram();
    corrupt(saved);
    expect(() => restoreActivity(saved, uml)).toThrow();
  });

  it('requires the configured condition to match a single event', () => {
    expect(() => generate('smart', { options: { regionConditions: { iUnknown: 'timeout' } } })).toThrow();
    expect(() => generate('smart', { options: { regionConditions: { iCancel: ' ' } } })).toThrow();
    const repeated = '([interrupt[iCancel: iStop . C]]: ' + source + ')';
    expect(() => generateActivityProjection({ name: 'Ambiguous', source: repeated, context }, 'smart', uml))
      .toThrow(/Ambiguous/);
  });
});

it('rebinds exactly one accept and types independent catch pins without cloning paths',()=>{
  const pa='([interrupt[iCancel: iRecover . C]]: ([accept[iCancel: iAudit . C]]: ([catch["Error": iHandle . C, "Timeout": iRetry . C]]: iWork . C)))';
  const options={regionConditions:{}};
  const run=()=>generateActivityProjection({name:'Events',source:pa,context:{interactions:{},options}},'smart',uml);
  const base=run().input;
  const exit=base.edges.find(e=>e.kind==='interrupt');
  const catches=base.edges.filter(e=>e.kind==='exception');
  options.handlerEvents={[exit.id]:'CancelSecond'};
  options.exceptionTypes={[catches[1].id]:'Late'};
  const {input,projection}=run();
  expect(input.edges.map(e=>e.id)).toEqual(base.edges.map(e=>e.id));
  const saved=restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(model.prepare(input).doc),projection))),uml);
  for(const layout of ['smart','structured']){
    const doc=model.prepare(freshActivity(saved,layout,uml)).doc;
    verifyActivityPreview(doc,saved);
    expect(doc.edges.filter(e=>e.kind==='interrupt')).toMatchObject([{id:exit.id,interruptRegionId:exit.interruptRegionId,handler:{triggerNodeId:exit.from,event:'CancelSecond'}}]);
    expect(doc.edges.find(e=>e.handler?.kind==='accept')).toMatchObject({kind:'control',handler:{event:'iCancel'}});
    expect(doc.edges.filter(e=>e.kind==='exception').map(e=>e.name)).toEqual(['Error','Late']);
    expect(uml.exportSVG(model.toDrawing(doc))).toContain('CancelSecond');
  }
  options.catchTargets={[catches[0].id]:catches[1].to};
  expect(run).toThrow(/duplicate catch/);
  options.catchTargets[catches[1].id]=catches[0].to;
  const swapped=run().input;
  for(const [i,edge] of catches.entries()){
    const next=swapped.edges.find(e=>e.id===edge.id);
    expect(next.targetPin).toBe(catches[1-i].targetPin);
    expect(swapped.nodes.find(n=>n.id===next.to).pins.find(p=>p.id===next.targetPin).type).toBe(next.name);
  }
  options.handlerEvents={bad:'oops'};
  expect(run).toThrow(/Unknown accept/);
});
