import { describe, expect, it } from 'vitest';
import sample from '../../fixtures/rs-order-conversion.smd.json';
import { convertDiagram, generateProcessDiagram, type ConvertibleDiagramKind, type DiagramConversion } from '../../src/conversion/convertDiagram';
import { backend } from '../../src/editor/backend';
import { formatTransitionLabel } from '../../src/editor/umlGeometry';
import { loadActivityLib } from '../activity/loadActivityLib.js';
import { readProcessAlgebra } from '../../src/conversion/source';
import { splitProcessEquations } from '../../src/conversion/processDocument';
import { detectDiagramKind } from '../../src/shared/diagramContract';
import { parseImportedJson, serializeLayout } from '../../src/sequence/persistence/storage.js';
import { computeInitialLayout } from '../../src/sequence/layout/layoutEngine.js';

const project = readProcessAlgebra('Order preparation', sample.meta)!;
const kinds: ConvertibleDiagramKind[] = ['state-machine', 'sequence', 'activity'];
const directions = kinds.flatMap((from) => kinds.filter((to) => to !== from).map((to) => [from, to] as const));
const sourceFor = (kind: ConvertibleDiagramKind) => kind === 'activity'
  ? { ...project, source: 'OrderPreparation = fork(i1 . C, i2 . C) >> join >> (i3 . C)' } : project;

type DiagramInteractions = { interaction?: string }[];
function interactions(document: { nodes?: DiagramInteractions; messages?: DiagramInteractions }, target: ConvertibleDiagramKind): string[] {
  const entries = (target === 'sequence' ? document.messages : document.nodes) ?? [];
  return entries.flatMap(({ interaction }) => interaction === undefined ? [] : [interaction]);
}

const guarded = 'System = (((guard[ok], -, behavior[i1]) . C) alt ((guard[retry], -, behavior[i2]) . C)) >> (i3 . C)';
const optional = 'System = (((guard[ok], -, behavior[i1]) . C) alt C) >> (i3 . C)';
const namedReference = 'Prepare = i1 . C\nSystem = ref Prepare >> (i3 . C)';
const hierarchy = 'System = (["Review"]: (["Check"]: i1 . C)) >> (i3 . C)';

function reopenDocument(conversion: DiagramConversion) {
  let saved;
  if (conversion.kind === 'state-machine') {
    saved = JSON.parse(backend.exportDocument(backend.loadSavedDocument(conversion.file)));
  } else if (conversion.kind === 'sequence') {
    const { model } = parseImportedJson(conversion.file, computeInitialLayout);
    saved = JSON.parse(serializeLayout(model));
  } else {
    const activity = loadActivityLib('model.js');
    saved = activity.serialize(activity.prepare(JSON.parse(conversion.file)).doc);
  }
  return saved;
}

function reopenSource(conversion: DiagramConversion) {
  const source = readProcessAlgebra(conversion.name, reopenDocument(conversion).meta);
  expect(source).not.toBeNull();
  return source!;
}

describe('Process Algebra in the unified workspace', () => {
  it.each(kinds)('previews all three guarded alternatives in %s', (kind) => {
    const source = 'i1 alt[g1,g2] i2 alt[g3] i3';
    const output = reopenDocument(generateProcessDiagram({ ...project, source }, kind));
    if (kind === 'state-machine') {
      expect(output.edges.flatMap((edge: { sourceInteractionId?: string }) => edge.sourceInteractionId ? [edge.sourceInteractionId] : []))
        .toEqual(['i1', 'i2', 'i3']);
    } else expect(interactions(output, kind)).toEqual(['i1', 'i2', 'i3']);
    if (kind === 'sequence') {
      expect(output.fragments.find((fragment: { type: string }) => fragment.type === 'alt')?.operands)
        .toEqual(output.messages.map(({ id }: { id: string }, i: number) => expect.objectContaining({
          guard: `g${i + 1}`, messageIds: [id],
        })));
    } else {
      const decision = output.nodes.find((node: { pseudostateKind?: string; type?: string }) =>
        node.pseudostateKind === 'choice' || node.type === 'decision');
      const edges = output.edges.filter((edge: { source?: string; from?: string }) =>
        (edge.source ?? edge.from) === decision.id);
      expect(edges.map((edge: { guard?: string; label?: string; target?: string; to?: string; sourceInteractionId?: string }) => [
        edge.guard ?? edge.label,
        kind === 'state-machine' ? edge.sourceInteractionId : output.nodes.find((node: { id: string }) => node.id === (edge.target ?? edge.to))?.interaction,
      ])).toEqual([['g1', 'i1'], ['g2', 'i2'], ['g3', 'i3']]);
    }
  });

  it.each(kinds)('resolves a context definition in the %s preview', (kind) => {
    const definitionKind = { 'state-machine': 'SMD', sequence: 'SD', activity: 'AD' }[kind];
    const input = {
      ...project, source: 'ref Prepare',
      context: { ...project.context, definitions: { Prepare: { kind: definitionKind, source: 'i1 . C' } } },
    };
    const before = structuredClone(input);
    const output = reopenDocument(generateProcessDiagram(input, kind));
    if (kind === 'sequence') {
      expect(output.references).toEqual([expect.objectContaining({ targetDiagramId: 'Prepare' })]);
      expect(output.interactionDefinitions.Prepare.messages).toEqual([expect.objectContaining({ interaction: 'i1' })]);
    } else if (kind === 'state-machine') {
      expect(output.nodes).toContainEqual(expect.objectContaining({ submachine: expect.objectContaining({ id: 'Prepare' }) }));
    } else {
      expect(output.nodes).toContainEqual(expect.objectContaining({ type: 'call', ref: 'Prepare' }));
    }
    expect(input).toEqual(before);
  });

  const definitionKind = (kind: ConvertibleDiagramKind) =>
    ({ 'state-machine': 'SMD', sequence: 'SD', activity: 'AD' } as const)[kind];

  function namedUses(document: ReturnType<typeof reopenDocument>, kind: ConvertibleDiagramKind, name: string) {
    if (kind === 'sequence') return document.references.filter((ref: { targetDiagramId: string }) => ref.targetDiagramId === name);
    if (kind === 'state-machine') return document.nodes.filter((node: { submachine?: { id: string } }) => node.submachine?.id === name);
    return document.nodes.filter((node: { type: string; ref?: string }) => node.type === 'call' && node.ref === name);
  }

  function expectNamedDefinition(conversion: DiagramConversion, kind: ConvertibleDiagramKind) {
    const saved = reopenDocument(conversion);
    expect(detectDiagramKind(saved)).toBe(kind);
    expect(namedUses(saved, kind, 'Prepare')).toHaveLength(1);
    if (kind === 'sequence') {
      expect(saved.interactionDefinitions.Prepare.messages).toEqual([expect.objectContaining({ interaction: 'i1' })]);
      expect(interactions(saved, kind)).not.toContain('i1');
    }
    const reopened = readProcessAlgebra(conversion.name, saved.meta)!;
    expect(reopened).not.toBeNull();
    const equations = splitProcessEquations(reopened.source);
    expect(equations.filter(eq => eq.name === 'Prepare')).toHaveLength(1);
    expect(equations.find(eq => eq.name === 'Prepare')?.body).toContain('i1');
    return reopened;
  }

  it.each(directions)('resolves a context-only reference from %s to %s and back', (from, to) => {
    const input = {
      ...project, source: 'ref Prepare',
      context: { ...project.context, definitions: { Prepare: { kind: definitionKind(from), source: 'i1 . C' } } },
    };
    const before = structuredClone(input);
    const reopened = expectNamedDefinition(convertDiagram(input, from, to), to);
    expectNamedDefinition(convertDiagram(reopened, to, from), from);
    expect(input).toEqual(before);
  });

  it.each(directions)('resolves only reachable nested definitions and avoids entry collisions from %s to %s', (from, to) => {
    const kind = definitionKind(from);
    const input = {
      ...project, source: '(ref Process) >> (ref Process) >> (i3 . C)',
      context: { ...project.context, definitions: {
        Process: { kind, source: 'ref Prepare >> (i2 . C)' },
        Prepare: { kind, source: 'i1 . C' },
        Unused: { kind, source: 'ref Missing' },
      } },
    };
    const before = structuredClone(input);
    const converted = convertDiagram(input, from, to);
    const saved = reopenDocument(converted);
    expect(namedUses(saved, to, 'Process')).toHaveLength(2);
    const equations = splitProcessEquations(readProcessAlgebra(converted.name, saved.meta)!.source);
    expect(equations.map(eq => eq.name)).toEqual(['Process_', 'Process', 'Prepare']);
    expect(equations[1].body).toContain('ref Prepare');
    expect(equations[2].body).toContain('i1');
    if (to === 'sequence') {
      expect(Object.keys(saved.interactionDefinitions).sort()).toEqual(['Prepare', 'Process']);
      expect(saved.interactionDefinitions.Process.references[0].targetDiagramId).toBe('Prepare');
    }
    expect(input).toEqual(before);
  });

  it.each(directions)('prefers an explicit definition and still rejects a truly missing reference from %s to %s', (from, to) => {
    const context = { ...project.context, definitions: { Prepare: { kind: definitionKind(from), source: 'ref Missing' } } };
    expectNamedDefinition(convertDiagram({ ...project, source: 'System = ref Prepare\nPrepare = i1 . C', context }, from, to), to);
    expect(() => convertDiagram({ ...project, source: 'ref Missing', context }, from, to)).toThrow(/SEMANTIC_UNDEFINED_REFERENCE/);
  });
  it.each(directions)('keeps a context-only ref definition through Convert To (%s → %s)', (from, to) => {
    const input = {
      ...project,
      source: 'ref Prepare',
      context: {
        ...project.context,
        definitions: { Prepare: { kind: 'SD', source: 'i1 . C' } },
      },
    };
    const output = JSON.parse(convertDiagram(input, from, to).file);

    if (to === 'sequence') {
      expect(output.references).toContainEqual(expect.objectContaining({ targetDiagramId: 'Prepare' }));
      expect(output.interactionDefinitions.Prepare.messages).toContainEqual(expect.objectContaining({ interaction: 'i1' }));
    } else if (to === 'state-machine') {
      expect(output.nodes).toContainEqual(expect.objectContaining({ submachine: expect.objectContaining({ id: 'Prepare' }) }));
    } else {
      expect(output.nodes).toContainEqual(expect.objectContaining({ type: 'call', ref: 'Prepare' }));
    }
  });

  it('keeps only the explicit guard when other alternatives omit theirs or use a dash', () => {
    const source = 'i1 alt i2 alt[g3] i3 alt[-] i1';
    const output = reopenDocument(generateProcessDiagram({ ...project, source }, 'sequence'));
    const operands = output.fragments.find((fragment: { type: string }) => fragment.type === 'alt').operands;
    expect(operands.map((operand: { guard?: string }) => operand.guard || undefined))
      .toEqual([undefined, undefined, 'g3', undefined]);
  });

  it('keeps the preview entry separate from nested context definitions named Process', () => {
    const input = {
      ...project, source: 'ref Process >> (i3 . C)',
      context: {
        ...project.context,
        definitions: {
          Process: { kind: 'SD', source: 'ref Prepare >> (i2 . C)' },
          Prepare: { kind: 'SD', source: 'i1 . C' },
          Unused: { kind: 'SD', source: 'ref Missing' },
        },
      },
    };
    const output = reopenDocument(generateProcessDiagram(input, 'sequence'));
    expect(output.references).toEqual([expect.objectContaining({ targetDiagramId: 'Process' })]);
    expect(output.messages).toEqual([expect.objectContaining({ interaction: 'i3' })]);
    expect(output.interactionDefinitions).toMatchObject({
      Process: { references: [{ targetDiagramId: 'Prepare' }], messages: [{ interaction: 'i2' }] },
      Prepare: { messages: [{ interaction: 'i1' }] },
    });
    expect(Object.keys(output.interactionDefinitions).sort()).toEqual(['Prepare', 'Process']);
  });

  it('projects explicit SMD pseudostate expressions without inferring replacement initial or choice vertices', () => {
    const source = 'System = pseudo(initial: i1 . C) . pseudo(choice: i2 . C, i3 . C) . pseudo(junction: i1 . C, i2 . C) . pseudo(fork: i2 . C, i3 . C) . pseudo(join: i3 . C) . pseudo(shallowH: i1 . C) . pseudo(deepH: i2 . C) . pseudo(entryP: i3 . C) . pseudo(exitP: i1 . C) . pseudo(terminate)';
    const converted = generateProcessDiagram({ ...project, source }, 'state-machine');
    const output = backend.loadSavedDocument(converted.file);
    const projectedKinds = output.nodes.map(({ pseudostateKind }) => pseudostateKind).filter(Boolean);
    expect(projectedKinds).toEqual([
      'initial', 'choice', 'junction', 'fork', 'join', 'shallowHistory', 'deepHistory', 'entryPoint', 'exitPoint', 'terminate',
    ]);
    expect(output.nodes.filter(({ pseudostateKind }) => pseudostateKind === 'initial')).toHaveLength(1);
    expect(output.nodes.filter(({ pseudostateKind }) => pseudostateKind === 'choice')).toHaveLength(1);
    expect(output.nodes.find(({ pseudostateKind }) => pseudostateKind === 'fork')).toBeDefined();
    expect(output.nodes.find(({ pseudostateKind }) => pseudostateKind === 'join')).toBeDefined();
    expect(output.nodes.find(({ pseudostateKind }) => pseudostateKind === 'terminate')).toBeDefined();
  });

  it('projects named region, deferred events and invariant from an accepted SMD region expression', () => {
    const source = 'System = (["Running", defer[start, stop], invariant[ready && count > 0]]: i1 . C)';
    const output = backend.loadSavedDocument(generateProcessDiagram({ ...project, source }, 'state-machine').file);
    expect(output.regions).toContainEqual(expect.objectContaining({
      label: 'Running',
      behaviors: { defer: ['start', 'stop'], invariant: 'ready && count > 0' },
    }));
    const transition = output.edges.find(({ sourceInteractionId }) => sourceInteractionId === 'i1')!;
    const state = output.nodes.find(({ id }) => id === transition.target)!;
    expect(state.regionId).toBe(output.regions.find(({ label }) => label === 'Running')?.id);
    expect(state.label).toBe('');
    expect(state.interaction).toBeUndefined();
  });

  it('attaches entry, compound do and exit expressions to the state resolved from their owner process', () => {
    const source = 'System = entry((i1 >> i2) : i3) . do((i2 >> i1) : i3) . exit(i2 : i3) . i3 . C';
    const output = backend.loadSavedDocument(generateProcessDiagram({ ...project, source }, 'state-machine').file);
    const owner = output.nodes.find(({ umlKind }) => umlKind === 'state')!;
    expect(owner).toBeDefined();
    expect(owner.behaviors).toEqual({ entry: ['i1 >> i2'], do: ['i2 >> i1'], exit: ['i2'] });
    expect(owner.label).toBe('');
    expect(owner.interaction).toBeUndefined();
    expect(output.nodes.filter(({ umlKind }) => umlKind === 'state')).toHaveLength(1);
    expect(output.edges.every(({ sourceInteractionId }) => sourceInteractionId === undefined)).toBe(true);
    expect(output.edges.some(({ target }) => target === owner.id)).toBe(true);
    expect(output.edges.some(({ source }) => source === owner.id)).toBe(true);
    expect(output.edges.some(({ source, target }) => source === owner.id && target === owner.id)).toBe(false);
  });

  it('projects guarded alternatives directly into one shared anonymous destination without a merge placeholder', () => {
    const source = 'System = (((i1 . C) alt[accepted, retry] (i2 . C)) >> (i3 . C))';
    const output = backend.loadSavedDocument(generateProcessDiagram({ ...project, source }, 'state-machine').file);
    const continuation = output.edges.filter(({ sourceInteractionId }) => sourceInteractionId === 'i3');
    expect(continuation).toHaveLength(2);
    expect(new Set(continuation.map(({ target }) => target)).size).toBe(1);
    const destination = output.nodes.find(({ id }) => id === continuation[0].target)!;
    const incoming = output.edges.filter(({ target }) => target === destination.id);
    const branchStates = ['i1', 'i2'].map((interaction) => output.nodes.find((node) => node.id === output.edges.find(({ sourceInteractionId }) => sourceInteractionId === interaction)?.target)!);
    const branchTransitions = output.edges.filter(({ target }) => branchStates.some((node) => node.id === target));
    expect(destination.label).toBe('');
    expect(destination.interaction).toBeUndefined();
    expect(incoming).toHaveLength(2);
    expect(output.nodes.some(({ pseudostateKind }) => pseudostateKind === 'junction')).toBe(false);
    expect(new Set(incoming.map(({ source }) => source)).size).toBe(2);
    expect(branchTransitions.map(({ guard }) => guard).sort()).toEqual(['accepted', 'retry']);
    expect(incoming.every(({ guard }) => guard === undefined)).toBe(true);
  });

  it.each(directions)('reopens native parallel elements from %s to %s exactly once', (from, to) => {
    const conversion = convertDiagram(sourceFor(from), from, to);
    const saved = reopenDocument(conversion);
    expect(interactions(saved, to)).toEqual(['i1', 'i2', 'i3']);
    if (to === 'sequence') {
      const [a, b] = saved.messages;
      expect(saved.fragments).toContainEqual(expect.objectContaining({
        type: 'par', messageIds: [a.id, b.id],
        operands: [expect.objectContaining({ messageIds: [a.id] }), expect.objectContaining({ messageIds: [b.id] })],
      }));
    } else if (to === 'state-machine') {
      const regions = saved.regions.filter((r: { role: string }) => r.role === 'orthogonal-region');
      expect(regions).toHaveLength(2);
      const branchIds = ['i1', 'i2'].map(key =>
        saved.nodes.find((n: { interaction?: string }) => n.interaction === key).regionId);
      expect(new Set(branchIds)).toEqual(new Set(regions.map((r: { id: string }) => r.id)));
      expect(backend.validateUmlDocument(saved)).toEqual([]);
    } else {
      const nodes: { id: string; type: string; interaction?: string }[] = saved.nodes;
      const edges: { from: string; to: string }[] = saved.edges;
      const fork = nodes.filter(n => n.type === 'fork');
      const join = nodes.filter(n => n.type === 'join');
      expect(fork).toHaveLength(1);
      expect(join).toHaveLength(1);
      const targets = (id: string) => edges.filter(e => e.from === id).map(e => e.to);
      const [a, b, tail] = ['i1', 'i2', 'i3'].map(key => nodes.find(n => n.interaction === key)!.id);
      expect(targets(fork[0].id).sort()).toEqual([a, b].sort());
      expect(targets(a)).toEqual([join[0].id]);
      expect(targets(b)).toEqual([join[0].id]);
      expect(targets(join[0].id)).toEqual([tail]);
    }
  });

  it.each(directions)('rejects an unresolved reference from %s to %s atomically', (from, to) => {
    const input = structuredClone({ ...project, source: 'System = ref Missing' });
    const before = structuredClone(input);
    expect(() => convertDiagram(input, from, to)).toThrow(/undefined|missing/i);
    expect(input).toEqual(before);
  });

  it.each(directions)('renders strict order, choices, references, hierarchy and termination from %s to %s', (from, to) => {
    const render = (source: string) => JSON.parse(convertDiagram({ ...project, source }, from, to).file);
    const strict = render('System = i1 strict i2 strict i3 . C');
    expect(interactions(strict, to)).toEqual(['i1', 'i2', 'i3']);

    const referenced = render(namedReference);
    if (to === 'sequence') expect(referenced.references).toContainEqual(expect.objectContaining({ label: 'Prepare' }));
    else expect(referenced.nodes).toContainEqual(expect.objectContaining({ label: 'Prepare' }));
    expect(interactions(referenced, to)).not.toContain('i1');

    const nested = render(hierarchy);
    const groups = to === 'sequence' ? nested.fragments.map(({ headerNote }: { headerNote?: string }) => headerNote)
      : nested.regions.map(({ label }: { label?: string }) => label);
    expect(groups).toEqual(expect.arrayContaining(['Review', 'Check']));
    expect(interactions(render('System = (i1 . C) >> (i3 . C)'), to)).toEqual(['i1', 'i3']);
    expect(interactions(render('System = (i1 . 0) >> (i3 . C)'), to)).toEqual(['i1']);
  });

  it.each(directions)('preserves both guarded branches and the optional bypass from %s to %s', (from, to) => {
    const choice = JSON.parse(convertDiagram({ ...project, source: guarded }, from, to).file);
    const bypass = JSON.parse(convertDiagram({ ...project, source: optional }, from, to).file);
    expect(interactions(choice, to)).toEqual(['i1', 'i2', 'i3']);
    expect(interactions(bypass, to)).toEqual(['i1', 'i3']);

    if (to === 'sequence') {
      const [first, second, tail] = choice.messages;
      const alt = choice.fragments.find(({ type }: { type: string }) => type === 'alt');
      expect(alt.operands).toEqual([
        expect.objectContaining({ guard: 'ok', messageIds: [first.id] }),
        expect.objectContaining({ guard: 'retry', messageIds: [second.id] }),
      ]);
      expect(alt.messageIds).not.toContain(tail.id);
      const opt = bypass.fragments.find(({ type }: { type: string }) => type === 'opt');
      expect(opt.operands).toEqual([
        expect.objectContaining({ guard: 'ok', messageIds: [bypass.messages[0].id] }),
      ]);
      expect(opt.messageIds).not.toContain(bypass.messages[1].id);
    } else {
      const endpoints = to === 'activity' ? ['from', 'to'] : ['source', 'target'];
      const [start, end] = endpoints;
      const fork: Record<string, string> = to === 'activity' ? { type: 'decision' } : { pseudostateKind: 'choice' };
      const join: Record<string, string> = to === 'activity' ? { type: 'merge' } : { pseudostateKind: 'junction' };
      const nodeId = (document: typeof choice, fields: Record<string, string>) =>
        document.nodes.find((node: Record<string, unknown>) => Object.entries(fields).every(([key, value]) => node[key] === value)).id;

      for (const [document, branches] of [[choice, [['i1', 'ok'], ['i2', 'retry']]], [bypass, [['i1', 'ok']]]] as const) {
        const decision = nodeId(document, fork);
        const merge = nodeId(document, join);
        for (const [name, guard] of branches) {
          const target = nodeId(document, { interaction: name });
          expect(document.edges).toContainEqual(expect.objectContaining({ [start]: decision, [end]: target, guard }));
          expect(document.edges).toContainEqual(expect.objectContaining({ [start]: target, [end]: merge }));
        }
        expect(document.edges).toContainEqual(expect.objectContaining({ [start]: merge, [end]: nodeId(document, { interaction: 'i3' }) }));
      }
      const skip = bypass.edges.find((edge: Record<string, unknown>) => edge[start] === nodeId(bypass, fork) && edge[end] === nodeId(bypass, join));
      expect(skip).toBeDefined();
      expect(skip.guard).toBeUndefined();
    }
  });

  const roundTripCases = [
    ['strict sequence', 'System = i1 strict i2 strict i3 . C'],
    ['guarded alternative', guarded],
    ['optional behavior', optional],
    ['named reference', namedReference],
    ['nested regions', hierarchy],
  ] as const;
  const roundTripPaths = [['state-machine', 'activity'], ['sequence', 'state-machine']] as const;
  it.each(roundTripCases.flatMap(([label, source]) => roundTripPaths.map(([from, via]) => [label, from, via, source] as const)))(
    'round-trips %s through %s → %s and back using native persistence', (_label, from, via, source) => {
      const start = convertDiagram({ ...project, source }, via, from);
      const middle = convertDiagram(reopenSource(start), from, via);
      const result = convertDiagram(reopenSource(middle), via, from);
      expect(JSON.parse(result.file)).toEqual(JSON.parse(start.file));
    },
  );

  it.each([['state-machine', 'activity'], ['sequence', 'state-machine']] as const)(
    'round-trips a parallel document through %s and %s', (from, via) => {
      const first = convertDiagram(project, from, via);
      const middle = readProcessAlgebra(project.name, JSON.parse(first.file).meta)!;
      const result = JSON.parse(convertDiagram(middle, via, from).file);
      expect(interactions(result, from)).toEqual(['i1', 'i2', 'i3']);
      expect(result.meta.source).toBe(project.source);
    },
  );
  it.each(directions)('converts %s to the native %s document', (from, to) => {
    const converted = convertDiagram(sourceFor(from), from, to);
    const document = JSON.parse(converted.file);
    expect(detectDiagramKind(document)).toBe(to);
    expect(readProcessAlgebra(converted.name, document.meta)?.source).toContain('OrderPreparation = ');
    if (to === 'activity') {
      expect(document.nodes.map((node: { type: string }) => node.type)).toEqual(['initial', 'fork', 'action', 'action', 'join', 'action', 'connector']);
      expect(document.nodes.filter((node: { interaction: string }) => node.interaction === 'i3')).toHaveLength(1);
    } else if (to === 'state-machine') {
      expect(document.layoutApplied).toBe(true);
      expect(document.regions.filter((region: { role: string }) => region.role === 'orthogonal-region')).toHaveLength(2);
      expect(document.nodes.filter(({ umlKind }: { umlKind: string }) => umlKind === 'state')).toHaveLength(3);
      expect(document.nodes.filter(({ pseudostateKind }: { pseudostateKind?: string }) => pseudostateKind === 'initial')).toHaveLength(3);
      expect(backend.validateUmlDocument(document)).toEqual([]);
      expect(document.nodes.filter((node: { interaction: string }) => node.interaction === 'i3')).toHaveLength(1);
    } else {
      const { model } = parseImportedJson(converted.file, computeInitialLayout);
      expect(model.messages.map(({ interaction }) => interaction)).toEqual(['i1', 'i2', 'i3']);
      expect(model.fragments.find(({ type }) => type === 'par')?.operands).toHaveLength(2);
    }
  });

  it('Test 7: preserves the guard and wrapper through SMD → AD → SMD', () => {
    const source = 'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate]) . C';
    const activity = JSON.parse(convertDiagram({ ...project, source }, 'state-machine', 'activity').file);
    const action = activity.nodes.find((node: { label?: string }) => node.label === 'Calculate');
    expect(activity.edges).toContainEqual(expect.objectContaining({ to: action.id, guard: 'i < 3' }));
    expect(activity.notes).toContainEqual(expect.objectContaining({ attachTo: action.id, text: 'pre: i = 0\npost: i++' }));

    const activityModel = loadActivityLib('model.js');
    const savedActivity = activityModel.serialize(activityModel.prepare(activity).doc);
    const reopened = readProcessAlgebra(project.name, savedActivity.meta)!;
    const converted = convertDiagram(reopened, 'activity', 'state-machine');
    const output = backend.loadSavedDocument(converted.file);
    const choice = output.nodes.find((node) => node.pseudostateKind === 'choice')!;
    const calculate = output.nodes.find((node) => node.label === 'Calculate')!;
    const final = output.nodes.find((node) => node.umlKind === 'final')!;
    expect(calculate.behaviors?.entry).toBeUndefined();
    expect(calculate.behaviors?.exit).toBeUndefined();
    const incoming = output.edges.find((edge) => edge.source === choice.id && edge.target === calculate.id)!;
    expect(formatTransitionLabel(incoming)).toBe('[i < 3] / i = 0');
    const outgoing = output.edges.find((edge) => edge.source === calculate.id && edge.target === final.id)!;
    expect(formatTransitionLabel(outgoing)).toBe('/ i++');
    expect(backend.validateUmlDocument(output)).toEqual([]);
  });

  it('orders the outgoing action post before the incoming action pre on a shared transition', () => {
    const source = 'System = (-, post["finish();"], name[First]) . (guard[allowed], pre["prepare()"], name[Second]) . C';
    const converted = convertDiagram({ ...project, source }, 'activity', 'state-machine');
    const output = backend.loadSavedDocument(converted.file);
    const first = output.nodes.find((node) => node.label === 'First')!;
    const second = output.nodes.find((node) => node.label === 'Second')!;
    const shared = output.edges.find((edge) => edge.source === first.id && edge.target === second.id)!;
    expect(shared).toMatchObject({ guard: 'allowed', effect: 'finish(); prepare()' });
  });

  const firstWrapped = '(-, pre["prepareFirst()"] post["finishFirst()"], name[First])';
  const secondWrapped = '(-, pre["prepareSecond()"] post["finishSecond()"], name[Second])';
  it.each([
    ['guarded alternatives', `System = ((guard[ok], pre["prepareFirst()"] post["finishFirst()"], name[First]) . C) alt ((guard[retry], pre["prepareSecond()"] post["finishSecond()"], name[Second]) . C)`, 'choice', 'junction', ['ok', 'retry']],
    ['orthogonal branches', `System = ((${firstWrapped} . C) par (${secondWrapped} . C)) >> (i3 . C)`, 'initial', 'final', [undefined, undefined]],
    ['before termination', `System = ${firstWrapped} . 0`, 'initial', 'terminate', [undefined]],
    ['named reference', 'Prepare = i1 . C\nSystem = (-, pre["prepareFirst()"] post["finishFirst()"], name[First], behavior[ref Prepare]) . C', 'initial', 'final', [undefined]],
  ] as const)('preserves pre/post transition effects for %s', (label, source, entry, exit, guards) => {
    const converted = convertDiagram({ ...project, source }, 'activity', 'state-machine');
    const diagram = backend.loadSavedDocument(converted.file);
    guards.forEach((guard, index) => {
      const name = index === 0 ? 'First' : 'Second';
      const action = diagram.nodes.find((node) => node.label === name)!;
      expect(action).toBeDefined();
      expect(action.behaviors?.entry).toBeUndefined();
      expect(action.behaviors?.exit).toBeUndefined();
      const incoming = diagram.edges.filter((edge) => edge.target === action.id);
      const outgoing = diagram.edges.filter((edge) => edge.source === action.id);
      expect(incoming).toEqual([expect.objectContaining({ effect: `prepare${name}()` })]);
      expect(incoming[0].guard).toBe(guard);
      expect(outgoing).toEqual([expect.objectContaining({ effect: `finish${name}()` })]);
      const predecessor = diagram.nodes.find((node) => node.id === incoming[0].source)!;
      const successor = diagram.nodes.find((node) => node.id === outgoing[0].target)!;
      expect(predecessor.pseudostateKind).toBe(entry);
      expect(successor.pseudostateKind ?? successor.umlKind).toBe(exit);
      if (label === 'orthogonal branches') {
        expect(action.regionId).not.toBeNull();
        expect(predecessor.regionId).toBe(action.regionId);
        expect(successor.regionId).toBe(action.regionId);
      }
      if (label === 'named reference') expect(action.submachine?.id).toBe('Prepare');
    });
    expect(backend.validateUmlDocument(diagram)).toEqual([]);
  });

it('keeps the next pre outside a trailing line comment in the previous post', () => {
    const source = 'System = (-, post["completed++ // record completion;"], name[First]) . (-, pre["started++"], name[Second]) . C';
    const converted = convertDiagram({ ...project, source }, 'activity', 'state-machine');
    const output = backend.loadSavedDocument(converted.file);
    const reopened = backend.loadSavedDocument(backend.exportDocument(output));
    const first = reopened.nodes.find((node) => node.label === 'First')!;
    const second = reopened.nodes.find((node) => node.label === 'Second')!;
    const shared = reopened.edges.find((edge) => edge.source === first.id && edge.target === second.id)!;
    expect(shared.effect).toBe('completed++ // record completion;\n; started++');
  });

  it('retains the post of a terminating submachine without adding a continuation', () => {
    const source = 'StopWork = DoWork . 0\nSystem = (-, pre["begin()"] post["finish()"], name[StopCall], behavior[ref StopWork]) . C';
    const converted = convertDiagram({ ...project, source }, 'activity', 'state-machine');
    const output = backend.loadSavedDocument(converted.file);
    const call = output.nodes.find((node) => node.label === 'StopCall')!;
    expect(call).toMatchObject({ umlKind: 'submachine', behaviors: { exit: ['finish()'] } });
    expect(output.edges).toContainEqual(expect.objectContaining({ target: call.id, effect: 'begin()' }));
    expect(output.edges.some((edge) => edge.source === call.id)).toBe(false);
  });

  it('keeps a named process as a reference and places it before its continuation', () => {
    const source = 'Prepare = i1 . C\nOrderPreparation = ref Prepare >> (i3 . C)';
    const result = JSON.parse(convertDiagram({ ...project, source }, 'state-machine', 'sequence').file);
    expect(result.messages.map(({ interaction }: { interaction: string }) => interaction)).toEqual(['i3']);
    expect(result.references).toHaveLength(1);
    expect(result.references[0].label).toBe('Prepare');
    expect(result.references[0].targetDiagramId).toBe('Prepare');
    expect(result.interactionDefinitions.Prepare.messages.map(({ interaction }: { interaction: string }) => interaction)).toEqual(['i1']);
    expect(result.references[0].y + result.references[0].height).toBeLessThan(result.messages[0].y);
  });

  it('never draws a continuation after termination', () => {
    const source = 'System = (i1 . 0) >> (i2 . C)';
    const result = JSON.parse(convertDiagram({ ...project, source }, 'state-machine', 'activity').file);
    expect(result.nodes.map(({ type }: { type: string }) => type)).toEqual(['initial', 'action', 'flowFinal']);
    expect(result.nodes.some(({ interaction }: { interaction: string }) => interaction === 'i2')).toBe(false);
  });

  it('converts the built-in Activity T3 example and keeps both guards and action labels', () => {
    const nativeT3 = {
      ...project,
      source: '(i1 . C) alt [approved, rejected] (i2 . C)',
      context: { interactions: { i1: 'Approve Request', i2: 'Reject Request' } },
    };
    const smd = JSON.parse(convertDiagram(nativeT3, 'activity', 'state-machine').file);
    const choice = smd.nodes.find(({ pseudostateKind }: { pseudostateKind?: string }) => pseudostateKind === 'choice');
    expect(smd.edges.filter(({ source }: { source: string }) => source === choice.id))
      .toEqual([['approved', 'Approve Request'], ['rejected', 'Reject Request']].map(([guard, label]) =>
        expect.objectContaining({ guard, target: smd.nodes.find((node: { label?: string }) => node.label === label)?.id })));

    const sd = JSON.parse(convertDiagram({ ...nativeT3, context: project.context }, 'activity', 'sequence').file);
    expect(sd.fragments.find(({ type }: { type: string }) => type === 'alt').operands)
      .toEqual([expect.objectContaining({ guard: 'approved' }), expect.objectContaining({ guard: 'rejected' })]);
  });

  it('preserves commas within a guard expression and rejects an incomplete guard list', () => {
    const source = '(i1 . C) alt [allowed(i1, i2), rejected] (i2 . C)';
    const output = JSON.parse(convertDiagram({ ...project, source }, 'activity', 'state-machine').file);
    expect(output.edges).toContainEqual(expect.objectContaining({ guard: 'allowed ( i1 , i2 )' }));
    expect(() => convertDiagram({ ...project, source: '(i1 . C) alt [approved] (i2 . C)' }, 'activity', 'state-machine'))
      .toThrow(/requires exactly two guards/);
  });

  it('surfaces a shared syntax diagnostic when converting State Machine metadata', () => {
    const source = 'System = i1 .\nDone = i2 . C';
    const imported = readProcessAlgebra(project.name, { ...sample.meta, source })!;
    expect(() => convertDiagram(imported, 'state-machine', 'activity'))
      .toThrow(/^SMD → AD: PARSE_MISSING_OPERAND \(System\): An operand is missing after '\.'/);
  });

  it('refuses incomplete behavior, absent sequence endpoints, stale metadata and object flows', () => {
    expect(() => convertDiagram({ ...project, source: 'System = ref Missing' }, 'state-machine', 'activity')).toThrow(/undefined|missing/i);
    expect(() => convertDiagram({ ...project, context: {} }, 'state-machine', 'sequence')).toThrow(/sender and receiver/);
    expect(() => readProcessAlgebra(project.name, { ...sample.meta, sourceStale: true })).toThrow(/changed since/);
    expect(() => convertDiagram({ ...project, context: { objectFlows: [{}] } }, 'activity', 'state-machine')).toThrow(/object flows/i);
  });

  it('rejects open or terminating parallel branches even when the target accepts par syntax', () => {
    for (const source of ['System = (i1 par i2) >> (i3 . C)', 'System = ((i1 . 0) par (i2 . C)) >> (i3 . C)']) {
      expect(() => convertDiagram({ ...project, source }, 'sequence', 'state-machine')).toThrow(/explicit completion/i);
    }
  });
});
