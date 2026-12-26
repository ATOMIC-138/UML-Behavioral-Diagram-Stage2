import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { editData } from '../../src/activity/semanticData';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const samples = uml.examples().filter(s => !/^Invalid/.test(s.category));
const generate = (sample, layout) => generateActivityProjection({
  source: sample.pa, context: sample.context, name: sample.name,
}, layout, uml);

it.each([
  [22, 'T11 Process reference', 'data'],
  [23, 'Accept, send, call, time event', 'data'],
  [27, 'Exception handlers (two exceptions)', 'handlers'],
  [29, 'Interrupt around a loop', 'handlers'],
  [30, 'Notes attached to actions', 'data'],
])('rebuilds sample %i %s from the edited semantics', (number, name, route) => {
  const sample = samples[number-1];
  expect(sample.name).toBe(name);
  const { input, projection } = generate(sample, 'smart');
  expect(projection.path).toBe(route);
  const { doc } = model.prepare(input);
  const edge = doc.edges.find(e => e.kind === 'control');
  edge.weight = '3';
  const edited = structuredClone(projection);
  if (route === 'handlers') {
    if (number === 27) expect(doc.edges.filter(e => e.handler?.kind === 'catch')).toHaveLength(2);
    if (number === 29) {
      const loop = doc.edges.find(e => e.loopBounds);
      const exit = doc.edges.find(e => e.handler?.kind === 'interrupt');
      expect(exit.handler.protectedNodes).toEqual(expect.arrayContaining([loop.from, loop.to]));
      loop.loopBounds = { min: 2, max: 4 };
      edited.graph.edges.find(e => e.id === loop.id).loopBounds = { ...loop.loopBounds };
    }
    edited.graph.edges.find(e => e.id === edge.id).weight = edge.weight;
  } else {
    if (number === 30) expect(doc.notes).toHaveLength(2);
    else expect(doc.nodes.find(n => n.type === 'call').ref).toBe(sample.context.externalProcesses[0]);
    edited.graph = editData(projection, doc).graph;
  }
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited)));
  const restored = restoreActivity(saved, uml);
  expect(restored.path).toBe(route);
  const invalid = structuredClone(saved);
  delete invalid.edges.find(e => e.id === edge.id).weight;
  expect(() => restoreActivity(invalid, uml)).toThrow();
  for (const layout of ['smart','structured']) {
    const { doc: fresh } = model.prepare(freshActivity(restored, layout, uml));
    verifyActivityPreview(fresh, edited);
    expect(fresh.edges.find(e => e.id === edge.id).weight).toBe('3');
    if (number === 29) expect(fresh.edges.find(e => e.loopBounds).loopBounds).toEqual({ min: 2, max: 4 });
    expect(fresh.nodes.map(n => [n.id,n.type,n.ref,n.label])).toEqual(doc.nodes.map(n => [n.id,n.type,n.ref,n.label]));
    expect(fresh.edges.map(e => [e.id,e.from,e.to,e.kind,e.targetPin,e.label,e.handler]))
      .toEqual(doc.edges.map(e => [e.id,e.from,e.to,e.kind,e.targetPin,e.label,e.handler]));
    expect(fresh.notes.map(n => [n.text,n.attachTo])).toEqual(doc.notes.map(n => [n.text,n.attachTo]));
    expect(uml.exportSVG(model.toDrawing(fresh))).not.toMatch(/NaN|Infinity/);
  }
});

it('refuses invalid bounds and an altered loop exit even when the drawing and handler records agree', () => {
  const { input, projection } = generate(samples[28], 'structured');
  const { doc } = model.prepare(input);
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), projection)));
  for (const change of [
    edges => { edges.find(e => e.loopBounds).loopBounds = { min: 5, max: 2 }; },
    edges => { edges.find(e => e.label === '[else]').to = edges.find(e => e.loopBounds).to; },
    edges => { edges.find(e => e.handler).handler.protectedNodes = []; },
  ]) {
    const bad = structuredClone(saved);
    change(bad.edges);
    change(bad.activityHandlers.graph.edges);
    expect(() => restoreActivity(bad, uml)).toThrow();
    expect(restoreActivity(saved, uml).path).toBe('handlers');
  }
});

it('does not invent an external definition or extend the handler path to a mixed branch', () => {
  const { input } = generate(samples[21], 'smart');
  expect(input.nodes.find(n => n.ref).targetProcessId).toBeUndefined();
  expect(() => generate({ ...samples[21], context: {} }, 'smart')).toThrow(/PaymentProcess/);
  const mixed = { ...samples[28], pa: samples[28].pa.replace('i2 . C', '((i2 . C) alt (i6 . C))') };
  expect(generate(mixed, 'smart').projection.path).toBe('legacy');
});
