import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { TransitionInspectionLabels } from '../../src/editor/TransitionInspectionLabels';
import { behaviorInspection } from '../../src/editor/behaviorMenuModel';
import { sequenceReferenceGraph } from '../../src/editor/sequenceReferenceGraph';
import { transitionLabelFields } from '../../src/model/transitionLabelFields';
import { ReferenceRegistry } from '../../src/references/referenceRegistry';

it('shows the same action in the hover and menu after importing an old C file', () => {
  const fields = transitionLabelFields({ interaction: {
    condition: { trigger: 'start', guard: 'ok', inheritedEnablingConditions: ['ready'] },
    action: { name: 'checkRequest', behavior: 'validate(request)', precode: 'begin()', postcode: 'end()' },
  } });
  const menu = behaviorInspection({ id: 'x', source: 'a', target: 'b', waypoints: [], ...fields });
  const hover = renderToStaticMarkup(<svg><TransitionInspectionLabels interaction={fields.interaction!}
    points={[{x:0,y:0},{x:100,y:0}]} nodes={[]} /></svg>);
  for (const value of [menu.name, menu.behavior, menu.precode, menu.postcode, 'start', 'ok', 'ready']) {
    expect(hover).toContain(value);
  }
  expect(fields.effect).toBe('checkRequest');
  expect(fields.interaction?.condition.triggers).toEqual(['start']);
});

it('retains multiple triggers and Group L attributes across a second import', () => {
  const interaction = { condition: { triggers: ['a','b'], inheritedGuards: ['g'] },
    wrapper: { postcode: 'done' }, behavior: { name: 'send', attributes: { priority: 2 }, paRef: 'Send' } };
  expect(transitionLabelFields({ ...transitionLabelFields({ interaction }) }).interaction).toEqual(interaction);
});

it('opens nested references using paRef without a second interaction field', () => {
  const graph = JSON.parse(sequenceReferenceGraph({ name: 'Root', processAlgebra: 'Start >> ref Child >> C' }, 'm'));
  const edge = graph.edges[1];
  expect(edge.augmentedInteraction).toBeUndefined();
  expect(behaviorInspection({...edge, ...transitionLabelFields(edge)}).referencedProcess).toBe('Child');

  const branched = JSON.parse(sequenceReferenceGraph({ name: 'Alt', processAlgebra: 'a alt b' }, 'm'));
  expect(branched.edges.map((e: { label?: string }) => e.label).sort()).toEqual(['a', 'b']);
});

it('persists updates and isolates references by model', () => {
  const data = new Map<string,string>();
  const storage = { getItem: (k:string) => data.get(k) ?? null, setItem: (k:string,v:string) => { data.set(k,v); } };
  const registry = new ReferenceRegistry('m',storage);
  registry.create('A','Start >> C');
  expect(() => registry.create('A','Start >> C')).toThrow();
  registry.update('A','Finish >> C');
  expect(new ReferenceRegistry('m',storage).resolve('A').processAlgebra).toBe('Finish >> C');
  expect(new ReferenceRegistry('other',storage).list()).toEqual([]);
});
