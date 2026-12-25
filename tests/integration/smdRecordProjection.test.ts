import { describe, expect, it } from 'vitest';
import { convertDiagram, generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { readProcessAlgebra } from '../../src/conversion/source';
import { diagramCheckOptions, processGenerationContext } from '../../src/conversion/processDocument';
import { openSmdDefinition } from '../../src/conversion/smdDefinitions';
import { synchronizeSmdRecords } from '../../src/conversion/smdRecords';
import { sequenceReferenceGraph } from '../../src/editor/sequenceReferenceGraph';
import { backend } from '../../src/editor/backend';
import { exportSvg } from '../../src/editor/exportSvg';
import { formatTransitionLabelLines, getAvailableBehaviorModes } from '../../src/model/interactionLabel';
import { collectBehaviorEvidence } from '../../src/ui/mns/behaviorEvidence';
import { createState, createTransition, createVertex, deleteElement, updateEdge, updateNode } from '../../src/editor/editorActions';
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

  it('retains a compound state behavior reference independently of the displayed compartment text', () => {
    const p = structuredClone(project);
    p.source = 'System = do((ref Work >> i2) : i1) >> i1 . C';
    p.context.definitions = { Work: { kind: 'SMD', source: 'i3 . C' } };
    const doc = generate(p);
    const state = doc.nodes.find(({ id }) => id === 'state:a')!;
    expect(state.behaviors?.do).toEqual(['ref Work >> i2']);
    expect(state.behaviors?.processReferences?.do).toEqual(['Work']);
    const { fresh } = roundTrip(doc, updateNode(doc, state.id, { behaviors: { ...state.behaviors, do: ['Short label'] } }, 'LR'));
    expect(fresh.nodes.find(({ id }) => id === state.id)?.behaviors).toMatchObject({ do: ['Short label'], processReferences: { do: ['Work'] } });
  });

  it('projects compound entry with a sequence owner, preserving its continuation and edits', () => {
    const p = structuredClone(project);
    p.source = 'entry(i1 >> i2 : i3 . C)';
    const doc = generate(p);
    const owner = doc.nodes.find(n => n.id === 'state:review')!;
    expect(owner.behaviors?.entry).toEqual(['i1 >> i2']);
    expect(doc.edges.some(e => e.source === owner.id && e.target === 'final:root')).toBe(true);
    expect(doc.nodes.some(n => n.id === 'state:a' || n.id === 'state:b')).toBe(false);
    const { fresh } = roundTrip(doc, updateNode(doc, owner.id, { behaviors: { ...owner.behaviors, entry: ['edited entry'] } }, 'LR'));
    expect(fresh.nodes.find(n => n.id === owner.id)?.behaviors?.entry).toEqual(['edited entry']);
    expect(fresh.edges.some(e => e.source === owner.id && e.target === 'final:root')).toBe(true);
  });

  it('projects a compound owner tail using occurrence-specific bindings and retains behavior reference identity', () => {
    const p = structuredClone(project);
    p.source = 'System = do((ref Work >> i2) : (i1 >> i2 . C))';
    p.context.definitions = { Work: { kind: 'SMD', source: 'i3 . C' } };
    const records = p.context.smdRecords as any;
    records.usages.root = { state: 'review' };
    records.usages['root/owner/1'] = { state: 'b', interaction: 'i2' };
    const doc = generate(p);
    const owner = doc.nodes.find(n => n.id === 'state:review')!;
    expect(owner.behaviors?.do).toEqual(['ref Work >> i2']);
    expect(owner.behaviors?.processReferences?.do).toEqual(['Work']);
    expect(doc.edges.some(e => e.source === owner.id && e.target === 'state:b')).toBe(true);
    expect(doc.edges.some(e => e.source === 'state:b' && e.target === 'final:root' && e.sourceInteractionId === 'i2')).toBe(true);
    expect(doc.nodes.some(n => n.id === 'state:a')).toBe(false);
    const { fresh } = roundTrip(doc, updateNode(doc, owner.id, { behaviors: { ...owner.behaviors, do: ['edited do'] } }, 'LR'));
    expect(fresh.nodes.find(n => n.id === owner.id)?.behaviors).toMatchObject({ do: ['edited do'], processReferences: { do: ['Work'] } });
    expect(fresh.edges.some(e => e.source === owner.id && e.target === 'state:b')).toBe(true);
  });

  it('keeps a complete three-way guarded record-backed alternative through semantic edit and fresh projection', () => {
    const p = structuredClone(project);
    p.source = 'i1 alt[g1,g2] i2 alt[g3] i3';
    const doc = generate(p);
    const choice = doc.nodes.find(n => n.pseudostateKind === 'choice')!;
    expect(doc.edges.filter(e => e.source === choice.id).map(e => e.target).sort()).toEqual(['state:a', 'state:b', 'state:review']);
    const branches = doc.edges.filter(e => e.sourceInteractionId);
    expect(branches.map(e => [e.sourceInteractionId, e.guard, e.target]).sort()).toEqual([
      ['i1', 'g1', 'final:root'], ['i2', 'g2', 'final:root'], ['i3', 'g3', 'final:root'],
    ]);
    const third = branches.find(e => e.sourceInteractionId === 'i3')!;
    const { fresh } = roundTrip(doc, updateEdge(doc, third.id, { guard: 'g3-edited' }));
    expect(fresh.edges.filter(e => e.sourceInteractionId).map(e => [e.sourceInteractionId, e.guard]).sort()).toEqual([
      ['i1', 'g1'], ['i2', 'g2'], ['i3', 'g3-edited'],
    ]);
    expect(fresh.edges.filter(e => e.source === choice.id)).toHaveLength(3);
  });

  it('preserves explicit revised guards when a branch starts with a history pseudostate', () => {
    const p = structuredClone(project);
    p.source = 'i1 alt[g1,g2] pseudo(deepH:i2 . C) alt[g3] i3';
    const doc = generate(p);
    const choice = doc.nodes.find(n => n.pseudostateKind === 'choice')!;
    expect(doc.edges.filter(e => e.source === choice.id).map(e => e.guard)).toEqual(['g1', 'g2', 'g3']);
    const history = doc.nodes.find(n => n.pseudostateKind === 'deepHistory')!;
    expect(doc.edges.some(e => e.source === choice.id && e.target === history.id && e.guard === 'g2')).toBe(true);
    expect(doc.edges.filter(e => e.source === choice.id)).toHaveLength(3);
  });

  it('preserves complete nested definitions at the Inspector generation boundary and through round trips', () => {
    const p = structuredClone(project);
    p.source = 'System = ref Shared >> ref Shared >> C';
    const nested = { kind: 'SMD', source: 'i3 . C', context: {
      smdRecords: { version: 1, states: { inner: { label: 'Inside' } }, usages: { i3: { state: 'inner' } } },
    } };
    p.context.definitions = { Shared: nested };
    const records = p.context.smdRecords as any;
    records.states.a = { label: 'First', umlKind: 'submachine', submachine: { id: 'Shared', entryPointBindings: { in: 'p1' } } };
    records.states.b = { label: 'Second', umlKind: 'submachine', submachine: { id: 'Shared', entryPointBindings: { in: 'p2' } } };
    records.usages = { 'root/0': { state: 'a', kind: 'state' }, 'root/1': { state: 'b', kind: 'state' } };
    const options = diagramCheckOptions(p);
    expect(options.definitions?.Shared).not.toHaveProperty('context');
    const catalog = processGenerationContext(p.context, options);
    expect(catalog.definitions).toEqual({ Shared: nested });
    const doc = generate({ ...p, context: catalog });
    const first = doc.nodes.find(n => n.id === 'state:a')!;
    const { fresh } = roundTrip(doc, updateNode(doc, first.id, { submachine: { ...first.submachine!, entryPointBindings: { in: 'p5' } } }, 'LR'));
    expect(fresh.nodes.find(n => n.id === 'state:a')?.submachine?.entryPointBindings).toEqual({ in: 'p5' });
    expect(fresh.nodes.find(n => n.id === 'state:b')?.submachine?.entryPointBindings).toEqual({ in: 'p2' });
    expect(openSmdDefinition(fresh.meta?.context, 'Shared')?.nodes.find(n => n.id === 'state:inner')?.label).toBe('Inside');
    // Library-only definitions must also retain their records; document-local definitions have priority.
    const libraryDefinition = { ...nested, context: { ...nested.context,
      smdRecords: { ...nested.context.smdRecords, states: { inner: { label: 'Library edit' } } } } };
    const libraryContext = { ...p.context }; delete libraryContext.definitions;
    const nextContext = processGenerationContext(libraryContext, options, { Shared: libraryDefinition });
    expect(openSmdDefinition(generate({ ...p, context: nextContext }).meta?.context, 'Shared')?.nodes.find(n => n.id === 'state:inner')?.label).toBe('Library edit');
    expect(processGenerationContext(p.context, options, { Shared: libraryDefinition }).definitions).toEqual({ Shared: nested });
  });

  it('resolves shared condition and Structure Library references by identity', () => {
    const p = structuredClone(project);
    p.source = 'System = i1 >> i2 >> C';
    p.context.structureLibrary = { version: 2, definitions: [{ id: 'sig', kind: 'signal', name: 'tick' }],
      features: [{ id: 'op', kind: 'operation', name: 'tick' }] };
    (p.context.interactions as any).i1 = { operationRefId: 'op', signalRefId: 'sig' };
    (p.context.smdRecords as any).conditions = { ready: { guard: 'enabled' } };
    (p.context.smdRecords as any).usages.i1.condition = 'ready';
    const doc = generate(p);
    const transition = doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')!;
    expect(transition.guard).toBe('enabled');
    expect(transition.triggerEvents).toEqual([
      { kind: 'call', name: 'tick', operationRefId: 'op' },
      { kind: 'signal', name: 'tick', signalRefId: 'sig' },
    ]);
    const { fresh } = roundTrip(doc, updateEdge(doc, transition.id, { guard: 'changed' }));
    expect(fresh.edges.find(({ id }) => id === transition.id)?.guard).toBe('changed');
    expect((fresh.meta?.context?.smdRecords as any).conditions.ready.guard).toBe('enabled');
    (p.context.interactions as any).i1.operationRefId = 'sig';
    expect(() => generate(p)).toThrow(/Unknown operation definition/);
  });

  it('retains two independent uses of a shared submachine and per-use point bindings', () => {
    const p = structuredClone(project);
    p.source = 'System = ref Shared >> ref Shared >> C';
    p.context.definitions = { Shared: { kind: 'SMD', source: 'i3 . C', context: {
      smdRecords: { version: 1, states: { inside: { label: 'Shared definition' } }, usages: { i3: { state: 'inside' } } },
    } } };
    const records = p.context.smdRecords as any;
    records.states.a = { label: 'First', umlKind: 'submachine', submachine: { id: 'Shared', entryPointBindings: { in: 'p1' }, exitPointBindings: { out: 'p2' } } };
    records.states.b = { label: 'Second', umlKind: 'submachine', submachine: { id: 'Shared', entryPointBindings: { in: 'p3' }, exitPointBindings: { out: 'p4' } } };
    records.usages = { 'root/0': { state: 'a', kind: 'state' }, 'root/1': { state: 'b', kind: 'state' } };
    const doc = generate(p);
    const a = doc.nodes.find(({ id }) => id === 'state:a')!;
    const edited = updateNode(doc, a.id, { submachine: { ...a.submachine!, entryPointBindings: { in: 'p5' } } }, 'LR');
    const { fresh } = roundTrip(doc, edited);
    expect(fresh.nodes.find(({ id }) => id === a.id)?.submachine?.entryPointBindings).toEqual({ in: 'p5' });
    expect(fresh.nodes.find(({ id }) => id === 'state:b')?.submachine).toEqual(records.states.b.submachine);
    const definition = openSmdDefinition(fresh.meta?.context, 'Shared')!;
    expect(definition.nodes.find(({ id }) => id === 'state:inside')?.label).toBe('Shared definition');
    expect(definition.nodes.some(({ id }) => id === 'state:a' || id === 'state:b')).toBe(false);
    expect(definition.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i3')).toBeDefined();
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

  it('projects nested history default paths and boundary ports without changing their owners', () => {
    const p = structuredClone(project);
    p.source = 'System = i1 >> (["Running"]: pseudo(entryP: i2 . C) . pseudo(shallowH: i2 . C) . pseudo(deepH: i2 . C) . pseudo(exitP: C)) >> i3 . C';
    const doc = generate(p);
    const region = doc.regions.find(({ label }) => label === 'Running')!;
    const history = doc.nodes.filter(node => node.pseudostateKind === 'shallowHistory' || node.pseudostateKind === 'deepHistory');
    expect(history).toHaveLength(2);
    for (const node of history) {
      expect(node.regionId).toBe(region.id);
      expect(doc.edges.filter(edge => edge.source === node.id).map(edge => edge.target)).toEqual(['state:b']);
    }
    for (const kind of ['entryPoint', 'exitPoint']) {
      const node = doc.nodes.find(item => item.pseudostateKind === kind)!;
      expect(node.regionId).toBe(region.id);
      const center = node.x + node.width / 2;
      expect(Math.min(Math.abs(center - region.x), Math.abs(center - region.x - region.width))).toBeLessThan(1);
    }
    const exit = doc.nodes.find(node => node.pseudostateKind === 'exitPoint')!;
    expect(doc.edges.find(edge => edge.source === exit.id)?.target).toBe('state:review');
    const collapsed = backend.toggleRegionCollapse(doc, region.id, true);
    const restored = backend.toggleRegionCollapse(collapsed, region.id, false);
    expect(restored.edges.map(({ source, target }) => [source, target])).toEqual(doc.edges.map(({ source, target }) => [source, target]));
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

  it('authors accepted PA after reconnecting, preserving all other transition endpoints', () => {
    const doc = generate(project);
    const edge = doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')!;
    const next = { ...doc, edges: doc.edges.map((e) => e.id === edge.id ? { ...e, target: 'state:b' } : e) };
    const { reopened, fresh } = roundTrip(doc, next);
    expect(fresh.edges.map(({ id, source, target }) => [id, source, target]).sort()).toEqual(next.edges.map(({ id, source, target }) => [id, source, target]).sort());
    const model = reopened.meta?.context?.smdRecords as any;
    expect(model.original.source).toBe(project.source);
    expect(model.mode).toBe('authoredPaths');
    expect(reopened.meta?.source).toContain('AuthoredMachine');
    expect(Object.values(model.usages).some((usage: any) => 'target' in usage || 'x' in usage)).toBe(false);
    expect(() => convertDiagram(readProcessAlgebra('Edited', reopened.meta)!, 'state-machine', 'activity')).toThrow(/behavioral PA/);
  });

  it('can start from an empty authored PA, create a single vertex and delete it again', () => {
    const empty = generate({ name: 'Empty', source: 'AuthoredMachine = C', context: { smdRecords: { version: 1, mode: 'authoredPaths', states: {}, usages: {} } } });
    expect(empty.nodes).toEqual([]);
    const created = createState(empty, { x: 150, y: 150 });
    const { reopened } = roundTrip(empty, created.doc);
    const { fresh } = roundTrip(reopened, deleteElement(reopened, 'node', created.id));
    expect(fresh.nodes).toEqual([]);
    expect(fresh.edges).toEqual([]);
  });

  it('authors manual states, pseudostates and transitions including a self-loop, then preserves deletion', () => {
    const doc = generate(project);
    const state = createState(doc, { x: 900, y: 700 });
    const { reopened: authored, fresh } = roundTrip(doc, state.doc);
    expect(fresh.nodes.find(({ id }) => id === state.id)?.label).toBe('State 1');
    const pseudo = createVertex(authored, { x: 1100, y: 700 }, 'shallowHistory');
    const { reopened: second } = roundTrip(authored, pseudo.doc);
    const transition = createTransition(second, state.id, pseudo.id);
    const { reopened: third } = roundTrip(second, transition.doc);
    const loop = createTransition(third, state.id, state.id);
    const changed = updateEdge(loop.doc, loop.id, { triggerEvents: [{ kind: 'signal', name: 'restart', signalRefId: 'sig-restart' }], effect: 'retry()' });
    const { reopened: fourth, fresh: graph } = roundTrip(third, changed);
    expect(graph.edges.find(({ id }) => id === loop.id)).toMatchObject({ source: state.id, target: state.id, effect: 'retry()', triggerEvents: [{ kind: 'signal', name: 'restart', signalRefId: 'sig-restart' }] });
    expect(graph.nodes.find(({ id }) => id === pseudo.id)?.pseudostateKind).toBe('shallowHistory');
    const deleted = deleteElement(fourth, 'node', pseudo.id);
    const { fresh: regenerated } = roundTrip(fourth, deleted);
    expect(regenerated.nodes.some(({ id }) => id === pseudo.id)).toBe(false);
    expect(regenerated.edges.some(({ id }) => id === transition.id)).toBe(false);
    expect(regenerated.edges.some(({ id }) => id === loop.id)).toBe(true);
  });

  it('rejects proposed operations and non-v2 Structure Libraries when resolving SMD references', () => {
    const p = structuredClone(project);
    p.source = 'System = i1 >> C';
    p.context.structureLibrary = {
      version: 2,
      definitions: [{ id: 'sig-1', kind: 'signal', name: 'tick' }],
      features: [{ id: 'op-proposed', kind: 'operation', name: 'tick', state: 'proposed' }],
    };
    (p.context.interactions as any).i1 = { operationRefId: 'op-proposed' };
    expect(() => generate(p)).toThrow(/Proposed operation definition op-proposed is not confirmed/);

    p.context.structureLibrary = { version: 1, definitions: [], features: [] };
    expect(() => generate(p)).toThrow(/Unsupported Structure Library version/);
  });

  it('resolves forward-referenced compositeRegion across alternative branches', () => {
    const p: DiagramProcessAlgebra = {
      name: 'Forward region',
      source: 'System = (i1 . C) alt (["Running"]: i2 . C)',
      context: {
        interactions: { i1: 'restart', i2: 'work' },
        smdRecords: {
          version: 1,
          states: {
            running: { label: 'Running', compositeRegion: 'root/1' },
            active: { label: 'Active' },
          },
          usages: {
            i1: { state: 'running', kind: 'local' },
            i2: { state: 'active' },
          },
        },
      },
    };
    const doc = generate(p);
    const region = doc.regions.find(({ label }) => label === 'Running')!;
    const localEdge = doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')!;
    expect(localEdge.source).toBe(region.id);
    expect(localEdge.transitionKind).toBe('local');
  });

  it('preserves semantics through authored topology edits and clears defer/invariant/protocol fields cleanly', () => {
    const p = structuredClone(project);
    p.source = 'System = do((ref Work >> i2) : i1) >> i1 >> i3 . C';
    p.context.protocol = true;
    p.context.definitions = { Work: { kind: 'SMD', source: 'i3 . C' } };
    const records = p.context.smdRecords as any;
    records.states.a.behaviors = { defer: ['retry'], invariant: 'x > 0' };
    records.states.b = { label: 'Sub', umlKind: 'submachine', submachine: { id: 'Work', entryPointBindings: { in: 'p1' }, exitPointBindings: { out: 'p2' } } };
    records.usages.i1.transition = {
      transitionKind: 'external',
      triggerEvents: [{ kind: 'call', name: 'run', operationRefId: 'op-run' }],
      protocolContract: { operation: 'run', precondition: 'ready', postcondition: 'done' },
      effect: 'doRun()',
    };
    const doc = generate(p);
    const stateA = doc.nodes.find(({ id }) => id === 'state:a')!;
    const edge1 = doc.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')!;

    // Clear defer, invariant, and protocolContract postcondition
    const edited = updateEdge(
      updateNode(doc, stateA.id, { behaviors: { ...stateA.behaviors, defer: undefined, invariant: undefined } }, 'LR'),
      edge1.id,
      { protocolContract: { ...edge1.protocolContract, postcondition: undefined } },
    );
    const { fresh: cleared } = roundTrip(doc, edited);
    expect(cleared.nodes.find(({ id }) => id === stateA.id)?.behaviors?.defer).toBeUndefined();
    expect(cleared.nodes.find(({ id }) => id === stateA.id)?.behaviors?.invariant).toBeUndefined();
    expect(cleared.nodes.find(({ id }) => id === stateA.id)?.behaviors?.processReferences?.do).toEqual(['Work']);
    expect(cleared.edges.find(({ id }) => id === edge1.id)?.protocolContract).toEqual({ operation: 'run', precondition: 'ready' });

    // Create a new state -> enters authoredPaths while retaining processReferences and contracts
    const created = createState(cleared, { x: 800, y: 400 });
    const { reopened, fresh: authored } = roundTrip(cleared, created.doc);
    expect(authored.nodes.find(({ id }) => id === stateA.id)?.behaviors?.processReferences?.do).toEqual(['Work']);
    expect(authored.edges.find(({ id }) => id === edge1.id)?.protocolContract).toEqual({ operation: 'run', precondition: 'ready' });
    expect(() => convertDiagram(readProcessAlgebra('Edited', reopened.meta)!, 'state-machine', 'sequence')).toThrow(/behavioral PA/);

    // Cross-group behaviorEvidence compatibility (M/N/S reads SMD interaction library)
    const evidence = collectBehaviorEvidence({
      'state-machine': {
        importJsonText() {},
        fitToView() {},
        getProcessAlgebra: () => readProcessAlgebra('SMD', reopened.meta),
      },
    });
    expect(evidence.some((item) => item.workspace === 'state-machine' && item.interactionId === 'i1')).toBe(true);
  });

  it('preserves orthogonal region completion final/initial vertices and distinct anonymous states', () => {
    const p: DiagramProcessAlgebra = {
      name: 'Orthogonal completion',
      source: 'System = (i1 . C) par (i2 . C)',
      context: {
        interactions: { i1: 'runA', i2: 'runB' },
        smdRecords: {
          version: 1,
          states: {
            a: { anonymous: true },
            b: { anonymous: true },
            doneA: { umlKind: 'final' },
          },
          usages: { i1: { state: 'a' }, i2: { state: 'b' } },
          regions: {
            'root/0/lane': { label: 'Lane A', completionState: 'doneA' },
            'root/1/lane': { label: 'Lane B' },
          },
        },
      },
    };
    const doc = generate(p);
    const laneA = doc.regions.find(({ label }) => label === 'Lane A')!;
    const laneB = doc.regions.find(({ label }) => label === 'Lane B')!;
    expect(laneA).toBeDefined();
    expect(laneB).toBeDefined();
    const anonA = doc.nodes.find(({ id }) => id === 'state:a')!;
    const anonB = doc.nodes.find(({ id }) => id === 'state:b')!;
    expect(anonA.anonymous).toBe(true);
    expect(anonB.anonymous).toBe(true);
    expect(anonA.id).not.toBe(anonB.id);
    const laneFinal = doc.nodes.find(({ id }) => id === 'state:doneA')!;
    expect(laneFinal.umlKind).toBe('final');
    expect(laneFinal.regionId).toBe(laneA.id);
    expect(doc.nodes.some(({ pseudostateKind, regionId }) => pseudostateKind === 'initial' && regionId === laneA.id)).toBe(true);
  });

  it('selects semantic entry equation and joins trailing C branches in sequenceReferenceGraph', () => {
    const multi = JSON.parse(
      sequenceReferenceGraph({ name: 'Multi', processAlgebra: 'Helper = i1 >> C\nMain = ref Helper >> C' }, 'm1'),
    ) as { edges: Array<{ label?: string }> };
    expect(multi.edges.map((e) => e.label)).toEqual(['ref Helper']);

    const alt = JSON.parse(
      sequenceReferenceGraph({ name: 'Branch', processAlgebra: '(i1 >> C) alt (i2 >> C)' }, 'm1'),
    ) as { edges: Array<{ source: string; target: string; label?: string }> };
    expect(alt.edges).toHaveLength(2);
    expect(alt.edges[0].source).toBe(alt.edges[1].source);
    expect(alt.edges[0].target).toBe(alt.edges[1].target);
    expect(alt.edges.map((e) => e.label)).toEqual(['i1', 'i2']);
  });
});
