import { describe, expect, it } from 'vitest';
import sample from '../../fixtures/rs-order-conversion.smd.json';
import { convertDiagram, type ConvertibleDiagramKind } from '../../src/conversion/convertDiagram';
import { backend } from '../../src/editor/backend';
import { readProcessAlgebra } from '../../src/conversion/source';
import { detectDiagramKind } from '../../src/shared/diagramContract';
import { parseImportedJson } from '../../src/sequence/persistence/storage.js';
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

describe('Process Algebra in the unified workspace', () => {
  it.each(directions)('renders strict order, choices, references, hierarchy and termination from %s to %s', (from, to) => {
    const render = (source: string) => JSON.parse(convertDiagram({ ...project, source }, from, to).file);
    const strict = render('System = i1 strict i2 strict i3 . C');
    expect(interactions(strict, to)).toEqual(['i1', 'i2', 'i3']);

    for (const alternative of [
      '((guard[ok], -, behavior[i1]) . C) alt ((guard[retry], -, behavior[i2]) . C)',
      '((guard[ok], -, behavior[i1]) . C) alt C',
    ]) {
      const choice = render(`System = (${alternative}) >> (i3 . C)`);
      expect(interactions(choice, to).filter((name) => name === 'i3')).toHaveLength(1);
      if (to === 'sequence') {
        const fragment = choice.fragments.find(({ type }: { type: string }) => ['alt', 'opt'].includes(type));
        expect(fragment.operands[0].guard).toBe('ok');
      } else {
        expect(choice.edges).toContainEqual(expect.objectContaining({ guard: 'ok' }));
      }
    }

    const referenced = render('Prepare = i1 . C\nSystem = ref Prepare >> (i3 . C)');
    if (to === 'sequence') expect(referenced.references).toContainEqual(expect.objectContaining({ label: 'Prepare' }));
    else expect(referenced.nodes).toContainEqual(expect.objectContaining({ label: 'Prepare' }));
    expect(interactions(referenced, to)).not.toContain('i1');

    const nested = render('System = (["Review"]: (["Check"]: i1 . C)) >> (i3 . C)');
    const groups = to === 'sequence' ? nested.fragments.map(({ headerNote }: { headerNote?: string }) => headerNote)
      : nested.regions.map(({ label }: { label?: string }) => label);
    expect(groups).toEqual(expect.arrayContaining(['Review', 'Check']));
    expect(interactions(render('System = (i1 . C) >> (i3 . C)'), to)).toEqual(['i1', 'i3']);
    expect(interactions(render('System = (i1 . 0) >> (i3 . C)'), to)).toEqual(['i1']);
  });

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

  it('routes a guarded first interaction through a choice and preserves the current wrapper mapping', () => {
    const source = 'System = (guard[allowed], pre["setup"] post["cleanup"], name[i1]) . C';
    const output = JSON.parse(convertDiagram({ ...project, source }, 'activity', 'state-machine').file);
    const choice = output.nodes.find(({ pseudostateKind }: { pseudostateKind?: string }) => pseudostateKind === 'choice');
    const actions = output.nodes.filter(({ umlKind }: { umlKind: string }) => umlKind === 'state');
    expect(actions).toHaveLength(1);
    expect(actions[0].behaviors).toMatchObject({ entry: ['setup'], exit: ['cleanup'] });
    expect(output.edges).toContainEqual(expect.objectContaining({ source: choice.id, target: actions[0].id, guard: 'allowed' }));
    expect(backend.validateUmlDocument(output)).toEqual([]);
    const activity = JSON.parse(convertDiagram({ ...project, source }, 'state-machine', 'activity').file);
    expect(activity.notes).toContainEqual(expect.objectContaining({ text: 'pre: setup\npost: cleanup' }));
  });

  it('keeps a named process as a reference and places it before its continuation', () => {
    const source = 'Prepare = i1 . C\nOrderPreparation = ref Prepare >> (i3 . C)';
    const result = JSON.parse(convertDiagram({ ...project, source }, 'state-machine', 'sequence').file);
    expect(result.messages.map(({ interaction }: { interaction: string }) => interaction)).toEqual(['i3']);
    expect(result.references).toHaveLength(1);
    expect(result.references[0].label).toBe('Prepare');
    expect(result.references[0].y + result.references[0].height).toBeLessThan(result.messages[0].y);
  });

  it('never draws a continuation after termination', () => {
    const source = 'System = (i1 . 0) >> (i2 . C)';
    const result = JSON.parse(convertDiagram({ ...project, source }, 'state-machine', 'activity').file);
    expect(result.nodes.map(({ type }: { type: string }) => type)).toEqual(['initial', 'action', 'flowFinal']);
    expect(result.nodes.some(({ interaction }: { interaction: string }) => interaction === 'i2')).toBe(false);
  });

  it('keeps the explicit optional bypass and the guard of its action', () => {
    const source = 'System = ((guard[ok], -, name[i1], behavior[i1]) alt C) >> (i3 . C)';
    const ad = JSON.parse(convertDiagram({ ...project, source }, 'state-machine', 'activity').file);
    const decision = ad.nodes.find(({ type }: { type: string }) => type === 'decision');
    const merge = ad.nodes.find(({ type }: { type: string }) => type === 'merge');
    expect(ad.edges).toContainEqual(expect.objectContaining({ from: decision.id, to: merge.id }));
    expect(ad.edges).toContainEqual(expect.objectContaining({ from: decision.id, guard: 'ok' }));
    const sd = JSON.parse(convertDiagram({ ...project, source }, 'state-machine', 'sequence').file);
    expect(sd.fragments).toContainEqual(expect.objectContaining({ type: 'opt', operands: [expect.objectContaining({ guard: 'ok' })] }));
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
