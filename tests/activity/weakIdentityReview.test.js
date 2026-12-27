import { it, expect } from 'vitest';
import { weakPlan, confirmOrder } from '../../src/activity/weakPlan';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { loadActivityLib } from './loadActivityLib';
import example from '../../examples/group-c-libraries/LibraryExample.json';

const uml = loadActivityLib('uml-bridge.js');

function scenario(route) {
  const library = structuredClone(example);
  const source = 'i1 seq i2 seq i1';
  library.processes[1].expression = source;
  Object.assign(library.usages[0].sites[1], {start:14, end:16});
  Object.assign(library.usages[1].sites[0], {start:7, end:9});
  const context = {library, processId:'P2', interactions:{}};
  context.weakSequence = confirmOrder(weakPlan(source, context), ['left','right','left']);
  const project = {name:'IUT', source, context};
  const generate = () => route === 'native'
    ? generateActivityProjection(project, 'smart', uml)
    : generateProcessDiagram(project, 'activity');
  return {generate, site:context.weakSequence.sites[0]};
}

for (const route of ['native', 'common']) {
  it.each(['processId', 'libraryId', 'usageId'])(route + ' rejects a stale %s even if usageId is absent', field => {
    const {generate, site} = scenario(route);
    expect(generate).not.toThrow();
    if (field !== 'usageId') delete site.usageId;
    site[field] = 'unrelated';
    expect(generate).toThrow(/binding changed/i);
  });

  it(route + ' retains the legacy site-only format and checks its site', () => {
    const {generate, site} = scenario(route);
    delete site.usageId;
    delete site.libraryId;
    delete site.processId;
    expect(generate).not.toThrow();
    site.siteId = 'S2';
    expect(generate).toThrow();
  });
}
