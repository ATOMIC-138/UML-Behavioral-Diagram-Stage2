import { describe, expect, it } from 'vitest';
import orderSample from '../../fixtures/rs-order-conversion.smd.json';
import control from '../../fixtures/rsd/s/pure-control-flow.json';
import objectFlow from '../../fixtures/rsd/s/object-flow-pair.json';
import { convertDiagram, type ConvertibleDiagramKind } from '../../src/conversion/convertDiagram';
import { backend } from '../../src/editor/backend';
import { readProcessAlgebra } from '../../src/conversion/source';
import { loadActivityLib } from '../activity/loadActivityLib.js';

type Project = typeof control;
type FlowTarget = Exclude<ConvertibleDiagramKind, 'sequence'>;
type Diagram = Record<string, any>;
function projectFor(from: ConvertibleDiagramKind): Project {
  if (from === 'activity') return control;
  return { ...control, source: control.source.replace('fork(i3 . C, i4 . C) >> join', '((i3 . C) par (i4 . C))') };
}
const orderProject = readProcessAlgebra('OrderPreparation', orderSample.meta)!;
const graphDirections = [
  ['activity', 'state-machine'], ['state-machine', 'activity'],
  ['sequence', 'state-machine'], ['sequence', 'activity'],
] as const satisfies readonly (readonly [ConvertibleDiagramKind, ConvertibleDiagramKind])[];

function reopen(kind: FlowTarget, file: string): Diagram {
  if (kind === 'state-machine') return JSON.parse(backend.exportDocument(backend.loadSavedDocument(file))) as Diagram;
  const activity = loadActivityLib('model.js');
  return activity.serialize(activity.prepare(JSON.parse(file)).doc) as Diagram;
}

function edgesFor(document: Diagram, kind: FlowTarget): { from: string; to: string; guard?: string }[] {
  // The native AD serializer stores guards in label, whereas SMD keeps guard.
  return document.edges.map((edge: Diagram) => kind === 'activity'
    ? { from: edge.from, to: edge.to, guard: edge.label }
    : { from: edge.source, to: edge.target, guard: edge.guard });
}

describe('S flow document sharing and Object Flow boundary', () => {
  it('uses the existing order conversion fixture as the SMD/AD parallel baseline', () => {
    const activity = JSON.parse(convertDiagram(orderProject, 'state-machine', 'activity').file) as Diagram;
    expect(activity.nodes.filter((node: Diagram) => ['i1', 'i2', 'i3'].includes(node.interaction)).map((node: Diagram) => node.interaction))
      .toEqual(['i1', 'i2', 'i3']);
    expect(activity.nodes.filter((node: Diagram) => node.type === 'fork' || node.type === 'join').map((node: Diagram) => node.type))
      .toEqual(['fork', 'join']);
    const reopened = reopen('activity', JSON.stringify(activity));
    const stateMachine = JSON.parse(convertDiagram(readProcessAlgebra(orderProject.name, reopened.meta)!, 'activity', 'state-machine').file) as Diagram;
    expect(stateMachine.nodes.filter((node: Diagram) => node.interaction === 'i3')).toHaveLength(1);
    expect(stateMachine.regions.filter((region: Diagram) => region.role === 'orthogonal-region')).toHaveLength(2);
    expect(backend.validateUmlDocument(backend.loadSavedDocument(JSON.stringify(stateMachine)))).toEqual([]);
  });

  it.each(graphDirections)('preserves reachable guarded branches, parallel branches, order, and single continuation: %s → %s', (from, to) => {
    const project = projectFor(from);
    const conversion = convertDiagram(project, from, to);
    expect(conversion).toMatchObject({ kind: to, name: project.name, file: expect.any(String) });
    const opened = reopen(to, conversion.file);
    expect(readProcessAlgebra(conversion.name, opened.meta)?.source).toContain('FlowBoundary =');

    const nodeIds = new Set([
      ...(opened.nodes ?? []).map((node: Diagram) => node.id),
      ...(opened.regions ?? []).map((region: Diagram) => region.id),
    ]);
    const graphEdges = edgesFor(opened, to);
    expect(graphEdges.length).toBeGreaterThan(0);
    for (const edge of graphEdges) {
      expect(nodeIds.has(edge.from)).toBe(true);
      expect(nodeIds.has(edge.to)).toBe(true);
    }
    const named = (name: string) => opened.nodes.find((node: Diagram) => node.interaction === name)?.id;
    for (const interaction of ['i1', 'i2', 'i3', 'i4', 'i5']) expect(named(interaction)).toBeDefined();
    const start = opened.nodes.find((node: Diagram) => to === 'activity' ? node.type === 'initial' : node.pseudostateKind === 'initial')?.id;
    const reachable = new Set<string>();
    const pending = [start].filter((id): id is string => Boolean(id));
    while (pending.length) {
      const current = pending.pop()!;
      if (reachable.has(current)) continue;
      reachable.add(current);
      for (const edge of graphEdges) if (edge.from === current && !reachable.has(edge.to)) pending.push(edge.to);
      // Entering a composite SMD region starts each contained orthogonal region
      // at its initial pseudostate; containment is implicit in the edge list.
      const childRegions = (opened.regions ?? []).filter((region: Diagram) => region.parentId === current && region.role === 'orthogonal-region');
      for (const child of childRegions) {
        for (const entry of opened.nodes.filter((node: Diagram) => node.regionId === child.id && node.pseudostateKind === 'initial')) {
          if (!reachable.has(entry.id)) pending.push(entry.id);
        }
      }
    }
    for (const interaction of ['i1', 'i2', 'i3', 'i4', 'i5']) expect(reachable.has(named(interaction))).toBe(true);
    const branches = opened.nodes.filter((node: Diagram) => ['i1', 'i2'].includes(node.interaction));
    const guarded = graphEdges.filter((edge) => branches.some((node: Diagram) => node.id === edge.to));
    expect(guarded).toHaveLength(2);
    expect(guarded).toContainEqual(expect.objectContaining({ to: named('i1'), guard: 'ready' }));
    expect(guarded).toContainEqual(expect.objectContaining({ to: named('i2'), guard: 'retry' }));
    expect(opened.nodes.filter((node: Diagram) => node.interaction === 'i5')).toHaveLength(1);
    const continuation = opened.nodes.find((node: Diagram) => node.interaction === 'i5');
    expect(continuation.label).toBe('Finish once');
    const synchronizer = to === 'activity'
      ? opened.nodes.find((node: Diagram) => node.type === 'join')?.id
      : opened.regions.find((region: Diagram) => region.label === 'Parallel')?.id;
    expect(synchronizer).toBeDefined();
    expect(graphEdges.filter((edge) => edge.from === synchronizer && edge.to === continuation.id)).toHaveLength(1);

    if (to === 'state-machine') {
      expect(opened.nodes.some((node: Diagram) => node.pseudostateKind === 'choice')).toBe(true);
      expect(opened.nodes.some((node: Diagram) => node.pseudostateKind === 'junction')).toBe(true);
      expect(backend.validateUmlDocument(backend.loadSavedDocument(JSON.stringify(opened)))).toEqual([]);
    }
    if (to === 'activity') {
      expect(opened.nodes.some((node: Diagram) => node.type === 'decision')).toBe(true);
      expect(opened.nodes.some((node: Diagram) => node.type === 'merge')).toBe(true);
    }
  });

  it.each(graphDirections)('rejects object-flow pair before conversion and leaves source metadata unchanged: %s → %s', (from, to) => {
    const input = structuredClone({ ...objectFlow, source: projectFor(from).source });
    const before = structuredClone(input);
    const kinds = { activity: 'AD', 'state-machine': 'SMD', sequence: 'SD' };
    const legacy = 'Object flows are outside the supported cross-diagram conversion scope.';
    const diagnostic = `${kinds[from]} → ${kinds[to]}: Object flows cannot be represented by the current cross-diagram conversion.`;
    let failure: unknown;
    try {
      convertDiagram(input, from, to);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(Error);
    expect([legacy, diagnostic]).toContain((failure as Error).message);
    expect(input).toEqual(before);
  });

  it('records the equivalent control-only case and confirms Object Flow adds data semantics', () => {
    expect(control.source).toBe(objectFlow.source);
    expect(control.context.interactions).toEqual(objectFlow.context.interactions);
    expect(control.context).not.toHaveProperty('objectFlows');
    expect(objectFlow.context.objectFlows).toHaveLength(1);
  });

  it.each([
    ['state-machine', 'SMD'],
    ['sequence', 'SD'],
  ] as const)('rejects native Activity object flows targeting %s without context entries', (to, targetType) => {
    const input = { ...control, hasNativeObjectFlows: true };
    expect(() => convertDiagram(input, 'activity', to))
      .toThrow('AD → ' + targetType + ': Object flows cannot be represented by the current cross-diagram conversion.');
  });

  it('retains the shared flow builder target-specific pseudostate mapping', () => {
    // flowDocument uses one node/edge traversal, then maps decision/merge to
    // SMD choice/junction or AD decision/merge at the serialization boundary.
    const smd = JSON.parse(convertDiagram(projectFor('sequence'), 'sequence', 'state-machine').file);
    const ad = JSON.parse(convertDiagram(projectFor('sequence'), 'sequence', 'activity').file);
    expect(smd.nodes.map((node: Diagram) => node.pseudostateKind).filter(Boolean)).toContain('choice');
    expect(smd.nodes.map((node: Diagram) => node.pseudostateKind).filter(Boolean)).toContain('junction');
    expect(ad.nodes.map((node: Diagram) => node.type)).toContain('decision');
    expect(ad.nodes.map((node: Diagram) => node.type)).toContain('merge');
  });
});
