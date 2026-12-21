import { describe, expect, it } from 'vitest';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { readProcessAlgebra } from '../../src/conversion/source';
import { synchronizeSmdRecords } from '../../src/conversion/smdRecords';
import { backend } from '../../src/editor/backend';
import { exportSvg } from '../../src/editor/exportSvg';
import { formatTransitionLabelLines, getAvailableBehaviorModes } from '../../src/model/interactionLabel';
import { updateEdge, updateNode } from '../../src/editor/editorActions';
import type { DiagramProcessAlgebra } from '../../src/shared/diagramContract';
import type { StateMachineDocument } from '../../src/types/graph';

const source = 'System = (((i1 . C) alt[accepted, retry] (i2 . C)) >> (i3 . C))';
const project: DiagramProcessAlgebra = {
  name: 'Record-backed review', source,
  context: {
    interactions: {
      i1: { label: 'Accept', from: 'Client', to: 'Server' },
      i2: { label: 'Retry' },
      i3: { label: 'Finish', operation: 'finish', operationRefId: 'op-finish' },
    },
    smdRecords: {
      version: 1,
      states: { a: { label: 'Pending' }, b: { label: 'Retrying' }, review: { label: 'Review' } },
      usages: { i1: { state: 'a' }, i2: { state: 'b' }, i3: { state: 'review' } },
    },
  },
};
const generate = (p: DiagramProcessAlgebra) => backend.loadSavedDocument(generateProcessDiagram(p, 'state-machine').file);
function roundTrip(old: StateMachineDocument, edited: StateMachineDocument) {
  const synchronized = synchronizeSmdRecords(old, edited);
  expect(synchronized).toBeDefined();
  const reopened = backend.loadSavedDocument(backend.exportDocument(synchronized!));
  const fresh = generate(readProcessAlgebra('Reopened', reopened.meta)!);
  return { reopened, fresh };
}

describe('SMD record-backed projection', () => {
  it('uses PA continuations and a stable shared target, not SD participants or interaction states', () => {
    const doc = generate(project);
    const incoming = doc.edges.filter(({ target }) => target === 'state:review');
    expect(incoming.map(({ source, guard }) => [source, guard]).sort()).toEqual([['state:a', 'accepted'], ['state:b', 'retry']]);
    expect(incoming.map(({ sourceInteractionId }) => sourceInteractionId).sort()).toEqual(['i1', 'i2']);
    expect(doc.nodes.filter(({ id }) => id === 'state:review')).toHaveLength(1);
    expect(doc.nodes.some(({ label }) => label === 'Client' || label === 'Server' || label === 'Accept')).toBe(false);
    expect(doc.nodes.some(({ pseudostateKind }) => pseudostateKind === 'junction')).toBe(false);
    const edited = updateNode(doc, 'state:review', { label: 'Approved' }, 'LR');
    const { fresh } = roundTrip(doc, edited);
    expect(fresh.nodes.find(({ id }) => id === 'state:review')?.label).toBe('Approved');
    expect(fresh.edges.filter(({ target }) => target === 'state:review')).toHaveLength(2);
  });

  it('preserves state contents and independent typed event/protocol overrides across saves', () => {
    const p = structuredClone(project);
    p.source = 'System = i1 . C >> i3 . C';
    p.context.protocol = true;
    (p.context.interactions as any).i1.signature = 'Client.tick()';
    (p.context.interactions as any).i1.reference = 'TickProcess';
    (p.context.interactions as any).i1.expression = 'i2 >> C';
    const records = p.context.smdRecords as any;
    records.states.a.behaviors = { entry: ['start'], do: ['i1 >> i2'], exit: ['stop'], defer: ['later', 'retry'], invariant: 'ready' };
    records.states.a.internalTransitions = [{ id: 'internal', triggerEvents: [{ kind: 'signal', name: 'retry', signalRefId: 'sig-retry' }], effect: 'count++' }];
    records.usages.i1.transition = {
      triggerEvents: [{ kind: 'call', name: 'tick', operationRefId: 'op-tick' }, { kind: 'signal', name: 'tick', signalRefId: 'sig-tick' }, { kind: 'after', expression: '5', unit: 's' }, { kind: 'at', expression: '12:00' }, { kind: 'when', expression: 'ready' }],
      guard: 'else', protocolContract: { operation: 'tick', operationRefId: 'op-tick', precondition: 'ready', postcondition: 'done' }, effect: 'log()',
    };
    records.usages.i3.transition = { triggerEvents: [{ kind: 'completion' }] };
    const doc = generate(p);
    const node = doc.nodes.find(({ id }) => id === 'state:a')!;
    const edge = doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')!;
    const editNode = updateNode(doc, node.id, { behaviors: { ...node.behaviors, defer: ['later', 'wait'] } }, 'LR');
    const editEdge = updateEdge(editNode, edge.id, { protocolContract: { ...edge.protocolContract, postcondition: 'approved' }, guard: undefined });
    const { reopened, fresh } = roundTrip(doc, editEdge);
    expect(fresh.nodes.find(({ id }) => id === node.id)?.behaviors).toEqual({ ...node.behaviors, defer: ['later', 'wait'] });
    expect(fresh.nodes.find(({ id }) => id === node.id)?.internalTransitions).toEqual(node.internalTransitions);
    const tr = fresh.edges.find(({ id }) => id === edge.id)!;
    expect(tr.triggerEvents).toEqual(edge.triggerEvents);
    expect(tr.guard).toBeUndefined();
    expect(tr.protocolContract).toEqual({ ...edge.protocolContract, postcondition: 'approved' });
    expect(tr.effect).toBe('log()');
    expect(getAvailableBehaviorModes(tr.interaction)).toEqual(['name', 'signature', 'paRef', 'paExpression']);
    for (const labelDisplayMode of getAvailableBehaviorModes(tr.interaction)) {
      const label = formatTransitionLabelLines({ ...tr, labelDisplayMode }).join(' ');
      expect(label).toContain('call tick');
      expect(label).toContain('signal tick');
      expect(label).toContain('approved');
    }
    expect(fresh.meta?.protocol).toBe(true);
    expect(fresh.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i3')?.triggerEvents).toEqual([{ kind: 'completion' }]);
    const svg = exportSvg(backend.projectVisibleGraph(reopened), undefined, { name: 'Protocol', protocol: true });
    expect(svg).toContain('approved');
    expect(svg).toContain('call tick');
    expect(svg).toContain('signal tick');
  });

  it('retains two independent uses of a shared submachine and per-use point bindings', () => {
    const p = structuredClone(project);
    p.source = 'System = i1 >> i2 >> C';
    const records = p.context.smdRecords as any;
    records.states.a = { label: 'First', umlKind: 'submachine', submachine: { id: 'Shared', entryPointBindings: { in: 'p1' }, exitPointBindings: { out: 'p2' } } };
    records.states.b = { label: 'Second', umlKind: 'submachine', submachine: { id: 'Shared', entryPointBindings: { in: 'p3' }, exitPointBindings: { out: 'p4' } } };
    records.usages.i1.kind = records.usages.i2.kind = 'state';
    const doc = generate(p);
    const a = doc.nodes.find(({ id }) => id === 'state:a')!;
    const edited = updateNode(doc, a.id, { submachine: { ...a.submachine!, entryPointBindings: { in: 'p5' } } }, 'LR');
    const { fresh } = roundTrip(doc, edited);
    expect(fresh.nodes.find(({ id }) => id === a.id)?.submachine?.entryPointBindings).toEqual({ in: 'p5' });
    expect(fresh.nodes.find(({ id }) => id === 'state:b')?.submachine).toEqual(records.states.b.submachine);
  });

  it('projects external self, internal and local nested transitions from usage records', () => {
    const p: DiagramProcessAlgebra = {
      name: 'Running', source: 'System = i1 >> i2 >> i3 >> (["Running"]: i4 . C)',
      context: {
        interactions: { i1: 'restart', i2: 'tick', i3: 'activate', i4: 'finish' },
        smdRecords: {
          version: 1,
          states: {
            running: { label: 'Running', compositeRegion: 'root/3' },
            active: { label: 'Active' },
          },
          usages: {
            i1: { state: 'running', kind: 'external' },
            i2: { state: 'running', kind: 'internal', transition: { triggers: ['tick'], effect: 'count++' } },
            i3: { state: 'running', kind: 'local' },
            i4: { state: 'active' },
          },
        },
      },
    };
    const doc = generate(p);
    const region = doc.regions.find(({ label }) => label === 'Running')!;
    const local = doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i3')!;
    expect(doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')).toMatchObject({ source: region.id, target: region.id, transitionKind: 'external' });
    expect(local).toMatchObject({ source: region.id, target: 'state:active', transitionKind: 'local' });
    expect(doc.nodes.find(({ id }) => id === 'state:active')?.regionId).toBe(region.id);
    expect(region.internalTransitions?.[0]).toMatchObject({ triggers: ['tick'], effect: 'count++' });
    const edited = updateEdge(doc, local.id, { effect: 'enter()' });
    const collapsed = backend.toggleRegionCollapse(edited, region.id, true);
    const { reopened, fresh } = roundTrip(doc, collapsed);
    expect(reopened.regions.find(({ id }) => id === region.id)?.collapsed).toBe(true);
    expect(fresh.edges.find(({ id }) => id === local.id)).toMatchObject({ transitionKind: 'local', effect: 'enter()' });
    expect(fresh.regions.find(({ id }) => id === region.id)?.internalTransitions).toEqual(region.internalTransitions);
  });

  it('keeps ten explicit pseudostates in a record-backed process', () => {
    const p = structuredClone(project);
    p.source = 'System = pseudo(initial: i1 . C) . pseudo(choice: i2 . C, i3 . C) . pseudo(junction: i1 . C, i2 . C) . pseudo(fork: i2 . C, i3 . C) . pseudo(join: i3 . C) . pseudo(shallowH: i1 . C) . pseudo(deepH: i2 . C) . pseudo(entryP: i3 . C) . pseudo(exitP: i1 . C) . pseudo(terminate)';
    const doc = generate(p);
    expect(doc.nodes.map(({ pseudostateKind }) => pseudostateKind).filter(Boolean).sort()).toEqual(
      ['initial','choice','junction','fork','join','shallowHistory','deepHistory','entryPoint','exitPoint','terminate'].sort(),
    );
    expect(doc.nodes.some(({ umlKind }) => umlKind === 'final')).toBe(false);
    const first = doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')!;
    const { fresh } = roundTrip(doc, updateEdge(doc, first.id, { guard: 'changed' }));
    expect(fresh.nodes.map(({ pseudostateKind }) => pseudostateKind).filter(Boolean).sort()).toEqual(doc.nodes.map(({ pseudostateKind }) => pseudostateKind).filter(Boolean).sort());
    expect(fresh.edges.find(({ id }) => id === first.id)?.guard).toBe('changed');
    expect(fresh.edges.filter(({ sourceInteractionId }) => sourceInteractionId === 'i1').filter(({ guard }) => guard === 'changed')).toHaveLength(1);
  });

  it('keeps explicit fork/join bars alongside orthogonal regions', () => {
    const p = structuredClone(project);
    p.source = 'System = fork(i1 . C, i2 . C) >> join >> (i3 . C)';
    const doc = generate(p);
    expect(doc.regions.filter(({ role }) => role === 'orthogonal-region')).toHaveLength(2);
    expect(doc.nodes.filter(({ pseudostateKind }) => pseudostateKind === 'fork')).toHaveLength(1);
    expect(doc.nodes.filter(({ pseudostateKind }) => pseudostateKind === 'join')).toHaveLength(1);
    expect(doc.nodes.find(({ id }) => id === 'state:a')?.regionId).not.toBe(doc.nodes.find(({ id }) => id === 'state:b')?.regionId);
  });

  it('keeps regional completion separate from a terminate vertex', () => {
    const p: DiagramProcessAlgebra = {
      name: 'Regional completion', source: 'System = (["Work"]: i1 . C) >> pseudo(terminate)',
      context: {
        interactions: { i1: 'finish' },
        smdRecords: { version: 1, states: { working: { label: 'Working' }, done: { umlKind: 'final' } },
          usages: { i1: { state: 'working' } }, regions: { 'root/0': { completionState: 'done' } } },
      },
    };
    const doc = generate(p);
    const final = doc.nodes.find(({ umlKind }) => umlKind === 'final')!;
    expect(final.regionId).toBe(doc.regions[0].id);
    expect(doc.edges.some(({ source }) => source === final.id)).toBe(false);
    expect(doc.nodes.some(({ pseudostateKind }) => pseudostateKind === 'terminate')).toBe(true);
    expect(doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')?.target).toBe(final.id);
  });

  it('keeps a manually added internal transition through the authoritative state record', () => {
    const doc = generate(project);
    const owner = doc.nodes.find(({ id }) => id === 'state:review')!;
    const manual = { id: 'manual-internal', triggers: ['retry'], guard: 'ready', effect: 'attempts++' };
    const { fresh } = roundTrip(doc, updateNode(doc, owner.id, { internalTransitions: [manual] }, 'LR'));
    expect(fresh.nodes.find(({ id }) => id === owner.id)?.internalTransitions).toEqual([manual]);
  });

  it('does not pretend unsupported topology edits are synchronized', () => {
    const doc = generate(project);
    const edge = doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')!;
    const next = { ...doc, edges: doc.edges.map((e) => e.id === edge.id ? { ...e, target: 'state:b' } : e) };
    expect(synchronizeSmdRecords(doc, next)).toBeUndefined();
  });
});
