import { expect, it } from 'vitest';
import { applyActivityTransaction } from '../../src/activity/semanticEditing';
import { drawSemanticActivity, generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { editData } from '../../src/activity/semanticData';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { normalizeTransformationSnapshot } from '../../src/activity/semanticTransformation';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const before = { reference: 'decode', sourceType: 'Packet', resultType: 'Message' };
const binding = { ...before, reference: 'decodeV2' };
const otherAnnotations = { selectionBehavior: { id: 'select', reference: 'chooseFirst' },
  weight: 'threshold()', probability: 0, rateKind: 'continuous', rate: '8', units: 'Hz' };
const objectFlow = doc => doc.edges.find(edge => edge.kind === 'object');

function fixture(native, transformationBehavior = before) {
  return {
    name: 'Transformation', source: 'iSource . iSink . C',
    context: {
      interactions: { iSource: { ...(native && { kind: 'send' }), outputs: ['data : Packet'] }, iSink: { inputs: ['value : Message'] } },
      objectFlows: [{ from: 'iSource', fromPin: 'data', to: 'iSink', toPin: 'value', ...otherAnnotations, transformationBehavior }],
    },
  };
}

it.each([['semantic', false], ['data', true]])('keeps transformation and existing annotations through the %s projection', (path, native) => {
  const { input, projection } = generateActivityProjection(fixture(native), 'smart', uml);
  expect(projection.path).toBe(path);
  let { doc } = model.prepare(input);
  const original = objectFlow(doc);
  expect(original).toMatchObject({ ...otherAnnotations, transformationBehavior: before });
  let edited;
  if (native) {
    original.transformationBehavior = binding;
    edited = editData(projection, doc);
  } else {
    const tx = applyActivityTransaction(projection.document, [{ type: 'object-transformation', edgeId: original.id, binding }]);
    expect(tx.ok).toBe(true);
    edited = { ...projection, document: tx.document, structuralEdits: true };
    doc = model.prepare(drawSemanticActivity(tx.document, projection.source, JSON.parse(projection.contextKey), 'smart', uml)).doc;
  }
  const reopened = restoreActivity(JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited))), uml);
  const generatedAgain = generateActivityProjection(fixture(native), 'smart', uml, { previous: reopened });
  expect(objectFlow(generatedAgain.input).transformationBehavior).toEqual(binding);
  for (const mode of ['smart', 'structured']) {
    const { doc: regenerated } = model.prepare(freshActivity(reopened, mode, uml));
    verifyActivityPreview(regenerated, edited);
    expect(objectFlow(regenerated)).toMatchObject({ id: original.id, sourcePin: original.sourcePin, targetPin: original.targetPin,
      ...otherAnnotations, transformationBehavior: binding });
    const drawn = uml.exportSVG(model.toDrawing(regenerated), 'Transformation');
    expect(drawn).toContain(`data-transformation-edge="${original.id}"`);
    expect(drawn).toContain('«transformation» decodeV2 (Packet → Message)');
    expect(drawn).toMatch(/«continuous» 8 Hz/);
  }
});

it('rejects invalid bindings and removes only the transformation on the selected flow', () => {
  const { projection } = generateActivityProjection(fixture(false), 'smart', uml);
  const { document } = projection;
  const flow = objectFlow(document);
  const control = document.edges.find(edge => edge.kind === 'control');
  for (const edit of [
    { type: 'object-transformation', edgeId: control.id, binding },
    { type: 'object-transformation', edgeId: flow.id, binding: { ...binding, resultType: '' } },
  ]) {
    const rejected = applyActivityTransaction(document, [edit]);
    expect(rejected.ok).toBe(false);
    expect(rejected.document).toBe(document);
  }
  const removed = applyActivityTransaction(document, [{ type: 'object-transformation', edgeId: flow.id }]);
  expect(removed.ok).toBe(true);
  const { transformationBehavior, ...expected } = flow;
  expect(objectFlow(removed.document)).toEqual(expected);
  expect(objectFlow(document).transformationBehavior).toEqual(before);
  expect(() => generateActivityProjection(fixture(false, { ...binding, resultType: '' }), 'smart', uml)).toThrow(/both types/);
});

it.each([['semantic', false], ['data', true]])('opens the %s save with C’s transformation fields', (path, native) => {
  const { reference, ...types } = before;
  const project = fixture(native);
  const [definition] = project.context.objectFlows;
  delete definition.transformationBehavior;
  definition.transformation = { ...types, behaviorId: reference };
  const { input, projection } = generateActivityProjection(project, 'smart', uml);
  const canonical = JSON.parse(JSON.stringify(saveActivity(model.serialize(model.prepare(input).doc), projection)));
  const file = structuredClone(canonical);
  const graph = path === 'data' ? file.activityData.graph : file.activitySemantic.document;
  for (const edge of [objectFlow(file), objectFlow(graph)]) {
    delete edge.transformationBehavior;
    edge.transformation = definition.transformation;
  }
  expect(normalizeTransformationSnapshot(file)).toEqual(canonical);
  expect(objectFlow(file).transformation).toBeDefined();
  const restored = restoreActivity(file, uml);
  expect(restored.path).toBe(path);
  for (const layout of ['smart', 'structured']) {
    const { doc } = model.prepare(freshActivity(restored, layout, uml));
    verifyActivityPreview(doc, restored);
    expect(objectFlow(doc)).toMatchObject({ ...otherAnnotations, transformationBehavior: before });
  }
  objectFlow(graph).transformationBehavior = { ...before, reference: 'different' };
  expect(() => restoreActivity(file, uml)).toThrow(/Conflicting transformation/);
  file.edges.find(edge => edge.kind === 'control').transformation = definition.transformation;
  expect(() => restoreActivity({ edges: file.edges, nodes: file.nodes }, uml)).toThrow(/requires an object flow/);
});
