import { expect, it } from 'vitest';
import { editBranches } from '../../src/activity/semanticBranches';
import { editData } from '../../src/activity/semanticData';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { loadActivityLib } from './loadActivityLib';
import parallelSamples from './parallelSamples.cjs';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const source = '((iAccept . C) alt (iReject . C)) >> ((iClose . C) alt (iReview . C))';
const context = { interactions: { iAccept: { guard: 'accepted' }, iReject: { guard: 'else' },
  iClose: { guard: 'closed' }, iReview: { guard: 'else' } } };
const computation = 'classify(order)';
const decisions = doc => doc.nodes.filter(node => node.type === 'decision');
const save = (doc, projection) => JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), projection)));

it('keeps the edited decision computation and guards independent across save and regeneration', () => {
  const project = { name: 'Decision input', source, context };
  const { input, projection } = generateActivityProjection(project, 'smart', uml);
  expect(projection.path).toBe('branches');
  const { doc } = model.prepare(input);
  const [first, second] = decisions(doc);
  first.decisionInputBehavior = computation;
  const edited = editBranches(projection, doc);
  expect(edited.graph.edges).toEqual(projection.graph.edges);
  expect(edited.graph.branches).toEqual(projection.graph.branches);
  const guard = doc.edges.find(edge => edge.from === first.id && edge.label === '[accepted]');
  guard.label = '[confirmed]';
  const saved = save(doc, editBranches(edited, doc));
  const reopened = restoreActivity(saved, uml);
  for (const mode of ['smart', 'structured']) {
    const regenerated = generateActivityProjection(project, mode, uml, { previous: reopened });
    const { doc: fresh } = model.prepare(freshActivity(reopened, mode, uml));
    expect(regenerated.projection).toEqual(reopened);
    verifyActivityPreview(fresh, reopened);
    expect(fresh.nodes.find(node => node.id === first.id).decisionInputBehavior).toBe(computation);
    expect(fresh.nodes.find(node => node.id === second.id).decisionInputBehavior).toBeUndefined();
    expect(fresh.edges.find(edge => edge.id === guard.id).label).toBe('[confirmed]');
    expect(fresh.edges.map(edge => edge.id).sort()).toEqual(doc.edges.map(edge => edge.id).sort());
    const svg = uml.exportSVG(model.toDrawing(fresh), 'Decision input');
    expect(svg).toContain(`data-decision-input="${first.id}"`);
    expect(svg).toContain('«decisionInput»');
    expect(svg).toContain(computation);
    expect(svg).toContain('[confirmed]');
  }
});

it('retains a decision computation in the same data graph as a transformed object flow', () => {
  const { input, projection } = generateActivityProjection({
    name: 'Decision and transformation', source: 'iSource . iSink . ((iAccept . C) alt (iReject . C))',
    context: {
      interactions: { ...context.interactions, iSource: { outputs: ['data : Packet'] }, iSink: { inputs: ['result : Message'] } },
      objectFlows: [{ from: 'iSource', fromPin: 'data', to: 'iSink', toPin: 'result',
        transformationBehavior: { reference: 'decode', sourceType: 'Packet', resultType: 'Message' } }],
    },
  }, 'structured', uml);
  expect(projection.path).toBe('data');
  const { doc } = model.prepare(input);
  const [decision] = decisions(doc);
  decision.decisionInputBehavior = computation;
  const edited = editData(projection, doc);
  expect(edited.graph.edges).toEqual(projection.graph.edges);
  const reopened = restoreActivity(save(doc, edited), uml);
  for (const mode of ['smart', 'structured']) {
    const { doc: fresh } = model.prepare(freshActivity(reopened, mode, uml));
    verifyActivityPreview(fresh, edited);
    expect(decisions(fresh)[0].decisionInputBehavior).toBe(computation);
  }
});

it('allows clearing and rejects computations on the wrong node or with an invalid type', () => {
  const { input, projection } = generateActivityProjection({ name: 'Decision input', source, context }, 'smart', uml);
  const { doc } = model.prepare(input);
  const [decision] = decisions(doc);
  const action = doc.nodes.find(node => node.type === 'action');
  action.decisionInputBehavior = computation;
  expect(() => editBranches(projection, doc)).toThrow(/Decision node/);
  delete action.decisionInputBehavior;
  decision.decisionInputBehavior = 42;
  expect(() => editBranches(projection, doc)).toThrow(/Decision node/);
  decision.decisionInputBehavior = computation;
  const edited = editBranches(projection, doc);
  delete decision.decisionInputBehavior;
  expect(editBranches(edited, doc)).toEqual(projection);
});

it('preserves the decision computation during B’s parallel member remapping', () => {
  const sample = parallelSamples.find(sample => sample.name === 'guards');
  const { input, projection } = generateActivityProjection(sample, 'structured', uml);
  const { doc } = model.prepare(input);
  const [decision] = decisions(doc);
  decision.decisionInputBehavior = computation;
  const par = projection.graph.branches.find(group => group.kind === 'par');
  const [first, second] = par.operands;
  const swap = { head: par.head, first: first.entry, second: second.entry };
  const edited = editBranches(projection, doc, swap);
  const rebuilt = model.prepare(freshActivity(edited, 'structured', uml)).doc;
  verifyActivityPreview(rebuilt, edited);
  const rebuiltPar = edited.graph.branches.find(group => group.head === par.head);
  expect(rebuiltPar.operands[0].entry).toBe(second.entry);
  expect(rebuilt.nodes.find(node => node.id === decision.id).decisionInputBehavior).toBe(computation);
  expect(rebuilt.edges.filter(edge => edge.from === decision.id).map(edge => edge.label)).toEqual(['[ready]', '[else]']);
});
