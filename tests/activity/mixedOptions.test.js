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
    expect(input.edges.some(e=>e.handler?.kind==='interrupt')).toBe(true);
    expect(input.edges.filter(e=>e.kind==='object')).toHaveLength(2);
    expect(input.nodes.some(n=>n.parameterId==='draft')).toBe(true);
  });
}
