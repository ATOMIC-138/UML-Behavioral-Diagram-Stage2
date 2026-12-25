import { describe, expect, it } from 'vitest';
import {
  getActivityOccurrence, readActivitySemantics, validateActivitySemantics, writeActivitySemantics,
} from '../../src/activity/semanticDocument';
import { applyActivityTransaction } from '../../src/activity/semanticEditing';
import { contextIdentity, drawSemanticActivity, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity, readActivityPayload, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const switchExit = { type: 'rebind-interrupt', bindingId: 'binding', exitEdgeId: 'normal' };

// Synthetic GHIP test data only. Usage IDs do not represent an official IUT schema.
function scenarioA() {
  const work = (id, usageId) => ({ id, kind: 'action', occurrence: { interactionId: 'iWork', usageId } });
  const flow = (id, source, target) => ({ id, kind: 'control', source: { nodeId: source }, target: { nodeId: target } });
  return {
    format: 'ghip-activity-semantic', version: 1, processId: 'fixture-A', conditions: [],
    interactions: [{ id: 'iWork', name: 'Work' }],
    nodes: [
      work('first', 'u1'), work('second', 'u2'),
      { id: 'continue', kind: 'connector' },
      { id: 'recover', kind: 'call', processReference: { processId: 'Recover', label: 'Recover' } },
    ],
    edges: [flow('internal', 'first', 'second'), flow('normal', 'second', 'continue'), flow('cancel', 'second', 'recover')],
    interruptibleRegions: [{ id: 'protected', memberNodeIds: ['first', 'second'] }],
    interruptBindings: [{
      id: 'binding', regionId: 'protected', triggerUsageId: 'u2', observedUsageId: 'u1',
      exitEdgeId: 'cancel', handlerNodeId: 'recover',
    }],
  };
}

describe('Scenario A semantic interrupt records', () => {
  it('preserves the second usage, independent observation and both existing exits across semantic JSON', () => {
    const doc = scenarioA();
    doc.nodes.reverse();
    const restored = readActivitySemantics(writeActivitySemantics(doc));
    expect(restored).toEqual(doc);
    const [binding] = restored.interruptBindings;
    expect(getActivityOccurrence(restored, binding.triggerUsageId).id).toBe('second');
    expect(getActivityOccurrence(restored, binding.observedUsageId).id).toBe('first');
    expect(restored.edges.filter(e => e.source.nodeId === 'second').map(e => e.id)).toEqual(['normal', 'cancel']);
  });

  it('keeps existing v1 documents unchanged', () => {
    const doc = scenarioA();
    delete doc.interruptibleRegions;
    delete doc.interruptBindings;
    expect(readActivitySemantics(writeActivitySemantics(doc))).toEqual(doc);
  });

  it('adds a region and binding to existing nodes and edges in one transaction', () => {
    const { interruptibleRegions, interruptBindings, ...base } = scenarioA();
    const result = applyActivityTransaction(base, [
      { type: 'create-interruptible-region', region: interruptibleRegions[0] },
      { type: 'bind-interrupt', binding: interruptBindings[0] },
    ]);
    expect(result).toEqual({ ok: true, document: scenarioA() });
    expect(base.interruptBindings).toBeUndefined();
  });

  it('can change the trigger without changing the observed usage or exit', () => {
    const doc = scenarioA();
    const edit = { ...switchExit, exitEdgeId: 'cancel', triggerUsageId: 'u1' };
    const result = applyActivityTransaction(doc, [edit]);
    expect(result.ok).toBe(true);
    expect(result.document.interruptBindings).toEqual([{ ...doc.interruptBindings[0], triggerUsageId: 'u1' }]);
    expect(doc).toEqual(scenarioA());
  });

  it.each(['smart', 'structured'])('projects a single existing exit before and after rebinding (%s)', layout => {
    const doc = scenarioA();
    doc.conditions.push({ id: 'guard', expression: 'ready' });
    Object.assign(doc.edges[1], { conditionId: 'guard', name: 'Continue', constraint: 'once' });
    const result = applyActivityTransaction(doc, [switchExit]);
    expect(result.ok).toBe(true);
    expect(result.document.interruptBindings).toEqual([
      { ...scenarioA().interruptBindings[0], exitEdgeId: 'normal', handlerNodeId: 'continue' },
    ]);
    for (const [document, exit] of [[doc, 'cancel'], [result.document, 'normal']]) {
      const input = drawSemanticActivity(document, 'fixture', {}, layout, uml);
      const projection = { path: 'semantic', document, source: 'fixture', contextKey: contextIdentity({}) };
      verifyActivityPreview(input, projection);
      expect(input.nodes.map(n => n.id).sort()).toEqual(doc.nodes.map(n => n.id).sort());
      expect(input.edges.find(e => e.id === 'normal')).toMatchObject({
        label: '[ready]', conditionId: 'guard', name: 'Continue', constraint: 'once',
      });
      const drawing = model.toDrawing(model.prepare(input).doc);
      expect(drawing.edges).toHaveLength(3);
      const routed = uml.PrettyAD.renderer.complete(drawing);
      const marked = routed.edges.filter(edge => edge.lightning);
      expect(marked.map(edge => edge.id)).toEqual([exit]);
      const [x, y] = marked[0].lightning;
      const box = routed.regions.find(region => region.id === 'protected');
      expect(Math.min(Math.abs(x - box.x), Math.abs(x - box.x - box.w),
        Math.abs(y - box.y), Math.abs(y - box.y - box.h))).toBeCloseTo(0);
      for (const edge of doc.edges) {
        const projected = drawing.edges.find(e => e.id === edge.id);
        expect(projected).toMatchObject({ source: edge.source.nodeId, target: edge.target.nodeId,
          kind: edge.id === exit ? 'interrupt' : 'control' });
        expect(projected.interruptRegionId).toBe(edge.id === exit ? 'protected' : undefined);
      }
      input.edges.find(e => e.id === exit).interruptRegionId = 'wrong';
      expect(() => verifyActivityPreview(input, projection)).toThrow();
    }
  });

  it.each([
    { ...switchExit, triggerUsageId: 'missing' },
    { ...switchExit, bindingId: 'unknown' },
    { ...switchExit, exitEdgeId: 'unknown' },
    { ...switchExit, exitEdgeId: 'internal' },
    { type: 'delete-edge', edgeId: 'cancel' },
  ])('rolls back invalid edits %j', edit => {
    const doc = scenarioA();
    const result = applyActivityTransaction(doc, [edit]);
    expect(result.ok).toBe(false);
    expect(result.document).toBe(doc);
    expect(doc).toEqual(scenarioA());
  });

  it.each([
    ['unknown trigger', d => d.interruptBindings[0].triggerUsageId = 'iWork', 'INVALID_TRIGGER'],
    ['external trigger', d => d.interruptibleRegions[0].memberNodeIds = ['first'], 'INVALID_TRIGGER'],
    ['unknown observation', d => d.interruptBindings[0].observedUsageId = 'missing', 'UNKNOWN_OBSERVATION'],
    ['unknown region', d => d.interruptBindings[0].regionId = 'other', 'UNKNOWN_REGION'],
    ['unknown exit', d => d.interruptBindings[0].exitEdgeId = 'missing', 'INVALID_EXIT'],
    ['internal edge', d => d.interruptBindings[0].exitEdgeId = 'internal', 'INVALID_EXIT'],
    ['outside source', d => d.edges[2].source.nodeId = 'continue', 'INVALID_EXIT'],
    ['internal handler', d => d.interruptibleRegions[0].memberNodeIds.push('recover'), 'INVALID_EXIT'],
    ['wrong handler', d => d.interruptBindings[0].handlerNodeId = 'continue', 'INVALID_HANDLER'],
    ['unknown member', d => d.interruptibleRegions[0].memberNodeIds.push('missing'), 'UNKNOWN_MEMBER'],
    ['duplicate member', d => d.interruptibleRegions[0].memberNodeIds.push('first'), 'DUPLICATE_ID'],
    ['duplicate exit', d => d.interruptBindings.push({ ...d.interruptBindings[0], id: 'another' }), 'DUPLICATE_ID'],
    ['ID collision', d => d.interruptBindings[0].id = 'first', 'DUPLICATE_ID'],
    ['retired region', d => d.retiredIds = { elements: ['protected'], usages: [] }, 'RETIRED_ID'],
    ['invalid collection', d => d.interruptBindings = null, 'INVALID_COLLECTION'],
  ])('rejects %s', (_, mutate, code) => {
    const doc = scenarioA();
    mutate(doc);
    expect(() => validateActivitySemantics(doc)).toThrowError(expect.objectContaining({ code }));
  });
});

function savedInterrupt() {
  const result = applyActivityTransaction(scenarioA(), [switchExit]);
  const projection = {
    path: 'semantic', source: 'iWork . iWork . C', contextKey: contextIdentity({}),
    document: result.document, structuralEdits: true, stale: false,
    bindings: ['u1', 'u2'].map((usageId, i) => ({
      usageId, symbol: 'iWork', interactionId: 'iWork', sourceOffset: i * 8,
    })),
  };
  const layout = model.serialize(model.prepare(freshActivity(projection, 'smart', uml)).doc);
  return JSON.parse(JSON.stringify(saveActivity(layout, projection)));
}

describe('Scenario A persistence', () => {
  it.each(['smart', 'structured'])('regenerates from the semantic payload alone (%s)', layout => {
    const saved = savedInterrupt();
    const restored = restoreActivity(saved);
    const detached = readActivityPayload(saved.activitySemantic, saved.meta.source);
    expect(detached).toEqual(restored);
    expect(JSON.stringify(detached.document)).not.toMatch(/"(x|y|waypoints|points|lightning|manual|sourcePort|targetPort)":/);
    const rebuilt = model.prepare(freshActivity(detached, layout, uml)).doc;
    const again = saveActivity(model.serialize(rebuilt), detached);
    expect(again.activitySemantic).toEqual(saved.activitySemantic);
    const drawing = uml.PrettyAD.renderer.complete(model.toDrawing(rebuilt));
    expect(drawing.edges.filter(e => e.lightning).map(e => e.id)).toEqual(['normal']);
    expect(restoreActivity(again)).toEqual(restored);
  });

  it.each([
    ['extra region', s => s.regions.push({ ...s.regions[0], id: 'extra' })],
    ['missing member', s => s.regions[0].members.pop()],
    ['unsupported region pin', s => s.regions[0].pins = [{ id: 'p' }]],
    ['wrong exit region', s => s.edges.find(e => e.kind === 'interrupt').interruptRegionId = 'other'],
    ['invalid trigger', s => s.activitySemantic.document.interruptBindings[0].triggerUsageId = 'missing'],
    ['wrong exit', s => s.activitySemantic.document.interruptBindings[0].exitEdgeId = 'internal'],
  ])('rejects %s on reopen', (_, corrupt) => {
    const saved = savedInterrupt();
    corrupt(saved);
    expect(() => restoreActivity(saved)).toThrow();
  });
});

it('retires just the interrupt role and keeps both original exits and the resized membership',()=>{
  const before=scenarioA();
  const result=applyActivityTransaction(before,[{type:'unbind-interrupt',bindingId:'binding'}]);
  expect(result.ok).toBe(true);
  expect(result.document.interruptBindings).toEqual([]);
  expect(result.document.edges).toEqual(before.edges);
  expect(result.document.retiredIds.elements).toContain('binding');
  const doc=model.prepare(drawSemanticActivity(result.document,'iWork . iWork . C',{},'smart',uml)).doc;
  const region=doc.regions[0], box=uml.regionBox(doc,region);
  model.updateRegion(doc,region.id,{padding:6});
  expect(uml.regionBox(doc,region).width).toBeCloseTo(box.width+12);
  expect(region.members).toEqual(['first','second']);
});
