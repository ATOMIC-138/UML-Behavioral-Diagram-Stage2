import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import cases from './mixedOptions.cjs';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const generate = (source, context, layout) => generateActivityProjection({name:'Review',source,context},layout,uml);
for (const layout of ['smart','structured']) {
  it('QA-MIX-02 retains both controls together in '+layout, () => {
    const {base, source, combined} = cases;
    expect(generate('iReview . C',base,layout).projection.path).toBe('data');
    expect(generate(source,{options:{regionConditions:{iCancel:'orderExpired'}}},layout).projection.path).toBe('handlers');
    const {input, projection} = generate(source,combined,layout);
    expect(projection.path).toBe('handlers');
    expect(input.edges.some(e=>e.handler?.kind==='accept')).toBe(true);
    expect(input.edges.some(e=>e.kind==='interrupt' && e.handler?.conditionId==='orderExpired')).toBe(true);
    expect(input.edges.filter(e=>e.kind==='object')).toHaveLength(2);
    expect(input.nodes.some(n=>n.parameterId==='draft')).toBe(true);
  });
  it.each(cases.matrix)('rebuilds %s in '+layout, (name,pa,options) => {
    const context={...cases.base,options};
    const {input,projection}=generate(pa,context,layout);
    expect(projection.path).toBe(options.regionConditions?'handlers':'data');
    const {doc,warnings}=model.prepare(input);
    expect(warnings).toEqual([]);
    verifyActivityPreview(doc,projection);
    const saved=JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection)));
    const restored=restoreActivity(saved,uml);
    const fresh=model.prepare(freshActivity(restored,layout,uml)).doc;
    verifyActivityPreview(fresh,restored);
    for(const state of [doc,saved,fresh]) {
      expect(state.meta.activity).toEqual(options.activityDeclaration);
      if(options.dataBindings) {
        const review=state.nodes.find(n=>n.interaction==='iReview');
        for(const [id,side,dir] of [['read','targetPin','in'],['write','sourcePin','out']]) {
          const flow=state.edges.find(e=>e.id===id);
          expect(flow.kind).toBe('object');
          expect(flow[side]).toBe(review.pins.find(p=>p.dir===dir).id);
          expect([flow.from,flow.to]).toEqual(dir==='in'?['source',review.id]:[review.id,'destination']);
        }
      }
      if(name==='catch') expect(state.edges.some(e=>e.kind==='exception' && e.handler.kind==='catch')).toBe(true);
      if(name==='interrupt') expect(state.edges.some(e=>e.kind==='interrupt' && e.handler.kind==='interrupt')).toBe(true);
      if(pa===cases.source) expect(state.edges.some(e=>e.handler?.conditionId==='orderExpired')).toBe(true);
    }
    for (const node of fresh.nodes.filter(n=>n.parameterId)) {
      for (const region of fresh.regions) {
        const box=uml.regionBox(fresh,region);
        expect(node.x+node.width < box.x || node.x > box.x+box.width).toBe(true);
      }
    }
    const svg=uml.exportSVG(model.toDrawing(fresh));
    expect(svg).toContain('<svg');
    expect(svg).not.toMatch(/NaN|Infinity/);
    if(options.dataBindings) expect(svg).toContain('data-edge="read"');
  });
}

it.each([
  ['direction', o=>o.activityDeclaration.parameters[0].direction='out'],
  ['type', o=>o.activityDeclaration.parameters[0].typeId='Image'],
  ['missing parameter', o=>o.dataBindings.nodes[0].parameterId='missing'],
  ['ambiguous occurrence', o=>o.dataBindings.nodes[0].id='iReview'],
  ['missing pin', o=>o.dataBindings.edges[0].targetPin='missing'],
  ['duplicate ID', o=>o.dataBindings.nodes[0].id='read'],
  ['unsupported overlay', o=>o.dataBindings.structured=[]],
  ['partition ownership', o=>o.partitionBindings={}],
  ['invalid edge', o=>o.dataBindings.edges[0].kind='control'],
  ['unknown handler', o=>o.handlerEvents={missing:'event'}],
  ['injected geometry', o=>o.dataBindings.nodes[0].x=999],
])('rejects %s in combined input', (_,mutate)=>{
  const value=structuredClone(cases.combined);
  mutate(value.options);
  expect(()=>generate(cases.source,value,'smart')).toThrow();
});

it('rebuilds mixed bindings from PA even if the stored graph and drawing are both changed',()=>{
  const {input,projection}=generate(cases.source,cases.combined,'smart');
  const saved=JSON.parse(JSON.stringify(saveActivity(model.serialize(model.prepare(input).doc),projection)));
  for (const target of [saved,saved.activityHandlers.graph]) {
    target.nodes.find(n=>n.id==='source').parameterId='revision';
  }
  expect(()=>restoreActivity(saved,uml)).toThrow();
});
