/**
 * Stage 2 integration of Group L transition labels
 * (shibawei0115/dynamic-sequence-diagrams, branch feat/merged-transition-label @ d92c82c).
 */
import { describe, expect, it } from 'vitest';
import { updateEdge } from '../src/editor/editorActions';
import { drawEdges } from '../src/editor/geometry';
import { textWidth } from '../src/editor/umlGeometry';
import {
  computeAugmentedLabelLayout,
  computeLabelWorldPosition,
  projectToPolyline,
  wrapLabelLines,
} from '../src/editor/transitionLabelGeometry';
import {
  DEFAULT_LABEL_STYLE,
  formatTransitionLabelLines,
  formatTransitionLabelText,
  hasAugmentedLabel,
  resolveInteraction,
  syncInteractionWithUml,
} from '../src/model/interactionLabel';
import { exportDocument, loadSavedDocument } from '../src/model/serialization';
import { projectVisibleGraph } from '../src/model/visibleProjection';
import type { StateMachineDocument, TransitionEdge } from '../src/types/graph';
import { sampleDoc } from './editor/sampleDoc';

const base = { source: 's1', target: 's2', waypoints: [] };

describe('Group L labels read Stage 2 transition fields', () => {
  it('derives the interaction from triggers / guard / effect', () => {
    const edge: TransitionEdge = { id: 'e', ...base, triggers: ['evt'], guard: 'x > 0', effect: 'act()' };
    expect(resolveInteraction(edge)).toEqual({
      condition: { triggers: ['evt'], localGuard: 'x > 0' },
      wrapper: {},
      behavior: { name: 'act()' },
    });
    expect(formatTransitionLabelText(edge)).toBe('evt [x > 0] / act()');
  });

  it('prints a plain label once (no "foo / foo")', () => {
    expect(formatTransitionLabelText({ label: 'foo' })).toBe('foo');
    expect(formatTransitionLabelText({ label: 'e [g] / a' })).toBe('e [g] / a');
  });

  it('an explicit interaction wins over Stage 2 fields', () => {
    const edge: TransitionEdge = {
      id: 'e',
      ...base,
      triggers: ['old'],
      interaction: { condition: { triggers: ['new'] }, wrapper: {}, behavior: {} },
    };
    expect(formatTransitionLabelText(edge)).toBe('new');
  });

  it('only edges carrying Group L fields switch to the Group L renderer', () => {
    expect(hasAugmentedLabel({})).toBe(false);
    expect(hasAugmentedLabel({ labelStyle: { fontSize: 14 } })).toBe(true);
    expect(hasAugmentedLabel({ labelAnchor: { t: 0.5, normalOffset: -16 } })).toBe(true);
  });
});

describe('Group L label fields survive save → load', () => {
  it('round-trips interaction, display mode, style and anchor without re-layout', () => {
    const doc: StateMachineDocument = sampleDoc();
    doc.edges[0] = {
      ...doc.edges[0],
      interaction: {
        condition: { triggers: ['start'], localGuard: 'i < 3', inheritedGuards: ['ready'] },
        wrapper: { precode: 'i = 0', postcode: 'i++' },
        behavior: { name: 'ProcessOrder', signature: 'Order.process()', attributes: { transitionKind: 'external' } },
      },
      labelDisplayMode: 'signature',
      labelStyle: { ...DEFAULT_LABEL_STYLE, fontSize: 14, fontWeight: 'bold', textAlign: 'center' },
      labelAnchor: { t: 0.3, normalOffset: 20 },
    };
    const reloaded = loadSavedDocument(exportDocument(doc));
    const edge = reloaded.edges.find((e) => e.id === doc.edges[0].id)!;
    expect(edge.interaction).toEqual(doc.edges[0].interaction);
    expect(edge.labelDisplayMode).toBe('signature');
    expect(edge.labelStyle).toEqual(doc.edges[0].labelStyle);
    expect(edge.labelAnchor).toEqual({ t: 0.3, normalOffset: 20 });
    // Untouched edges stay free of Group L fields.
    expect(hasAugmentedLabel(reloaded.edges[1])).toBe(false);
  });

  it('rejects an unknown labelDisplayMode', () => {
    const json = JSON.parse(exportDocument(sampleDoc()));
    json.edges[0].labelDisplayMode = 'bogus';
    expect(() => loadSavedDocument(JSON.stringify(json))).toThrow();
  });
});

describe('Group L labels are laid out by drawEdges', () => {
  it('leaves Stage 2 labels alone and styles Group L labels', () => {
    const doc = sampleDoc();
    doc.edges[0] = { ...doc.edges[0], triggers: ['go'] };
    doc.edges[1] = { ...doc.edges[1], triggers: ['next'], labelStyle: { boxWidth: 180, fontSize: 13 } };
    const drawn = drawEdges(projectVisibleGraph(doc));
    const plain = drawn.find((d) => d.edge.id === doc.edges[0].id)!;
    const styled = drawn.find((d) => d.edge.id === doc.edges[1].id)!;
    expect(plain.labelStyle).toBeUndefined();
    expect(plain.labelLines).toEqual(['go']);
    expect(styled.labelStyle?.fontSize).toBe(13);
    expect(styled.labelBox?.width).toBe(180);
    expect(styled.labelLines).toEqual(['next']);
  });

  it('places the label at the anchor along the polyline', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    expect(computeLabelWorldPosition(pts, 0.5, 0)).toEqual({ x: 50, y: 0 });
    expect(computeLabelWorldPosition(pts, 0.5, -16)).toEqual({ x: 50, y: -16 });
  });
});

/* ---- Features from Group L's standalone label page (transition_label_subsystem.js) ---- */

describe('dragging a label along its transition', () => {
  const bent = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ];

  it('projection is the inverse of label placement', () => {
    for (const anchor of [
      { t: 0.25, normalOffset: -20 },
      { t: 0.5, normalOffset: 0 },
      { t: 0.8, normalOffset: 30 },
    ]) {
      const p = computeLabelWorldPosition(bent, anchor.t, anchor.normalOffset);
      const back = projectToPolyline(bent, p);
      expect(back.t).toBeCloseTo(anchor.t, 6);
      expect(back.normalOffset).toBeCloseTo(anchor.normalOffset, 6);
    }
  });

  it('keeps the label near the line and away from the ends', () => {
    const far = projectToPolyline(bent, { x: -500, y: -500 });
    expect(far.t).toBe(0.05);
    expect(Math.abs(far.normalOffset)).toBeLessThanOrEqual(90);
  });
});

describe('manual line breaks', () => {
  const edge = {
    interaction: {
      condition: { triggers: ['start'], localGuard: 'ok' },
      wrapper: { precode: 'i = 0', postcode: 'i++' },
      behavior: { name: 'Run' },
    },
  };

  it('without labelLineBreaks keeps the Group L React layout', () => {
    expect(formatTransitionLabelLines(edge)).toEqual(['start [ok] / i = 0', '    Run', '    post: i++']);
  });

  it('with an empty list joins the actions with " ; " (standalone page default)', () => {
    expect(formatTransitionLabelLines({ ...edge, labelLineBreaks: [] })).toEqual(['start [ok] / i = 0 ; Run ; post: i++']);
  });

  it('breaks only where asked', () => {
    expect(formatTransitionLabelLines({ ...edge, labelLineBreaks: ['afterCondition', 'afterBehavior'] })).toEqual([
      'start [ok] /',
      'i = 0 ; Run',
      'post: i++',
    ]);
    expect(formatTransitionLabelLines({ ...edge, labelLineBreaks: ['afterPre'] })).toEqual(['start [ok] / i = 0', 'Run ; post: i++']);
  });

  it('survives save → load and rejects unknown break kinds', () => {
    const doc = sampleDoc();
    doc.edges[0] = { ...doc.edges[0], triggers: ['go'], labelLineBreaks: ['afterCondition'] };
    expect(loadSavedDocument(exportDocument(doc)).edges[0].labelLineBreaks).toEqual(['afterCondition']);
    const json = JSON.parse(exportDocument(doc));
    json.edges[0].labelLineBreaks = ['sideways'];
    expect(() => loadSavedDocument(JSON.stringify(json))).toThrow();
  });
});

describe('a dragged Stage 2 label', () => {
  it('fits its text instead of jumping to the 220px default box', () => {
    const doc = sampleDoc();
    doc.edges[0] = { ...doc.edges[0], triggers: ['go'], labelAnchor: { t: 0.5, normalOffset: -16 } };
    const graph = projectVisibleGraph(doc);
    const drawn = drawEdges(graph).find((d) => d.edge.id === doc.edges[0].id)!;
    expect(drawn.labelLines).toEqual(['go']);
    expect(drawn.labelBox!.width).toBeLessThan(80);
    const layout = computeAugmentedLabelLayout(graph.edges[0], drawn.points)!;
    expect(layout.box).toEqual(drawn.labelBox);
  });
});

/* ---- Review of PR #6 (OoltaeroO): three reported cases ---- */

describe('review 1: Inspector and canvas show the same condition', () => {
  const withGuard = (): StateMachineDocument => {
    const doc = sampleDoc();
    // As saved by Group L: only the structured interaction.
    const json = JSON.parse(exportDocument(doc));
    json.edges[0].interaction = { condition: { triggers: ['go'], localGuard: 'before' }, wrapper: {}, behavior: { name: 'run' } };
    return loadSavedDocument(JSON.stringify(json));
  };
  /** What the workspace does after any change: Inspector edit, then sync. */
  const inspect = (doc: StateMachineDocument, patch: Parameters<typeof updateEdge>[2]) => {
    const next = updateEdge(doc, doc.edges[0].id, patch);
    return { ...next, edges: next.edges.map((e) => syncInteractionWithUml(e)) };
  };

  it('a loaded interaction is mirrored into triggers / guard / effect for the Inspector', () => {
    expect(withGuard().edges[0]).toMatchObject({ triggers: ['go'], guard: 'before', effect: 'run' });
  });

  it('changing the Guard in the Inspector changes the label, also after save and reopen', () => {
    const edited = inspect(withGuard(), { guard: 'after' });
    expect(formatTransitionLabelText(edited.edges[0])).toBe('go [after] / run');
    const reopened = loadSavedDocument(exportDocument(edited));
    expect(formatTransitionLabelText(reopened.edges[0])).toBe('go [after] / run');
  });

  it('clearing the Guard removes it from the label, also after save and reopen', () => {
    const cleared = inspect(withGuard(), { guard: undefined });
    expect(formatTransitionLabelText(cleared.edges[0])).toBe('go / run');
    const reopened = loadSavedDocument(exportDocument(cleared));
    expect(formatTransitionLabelText(reopened.edges[0])).toBe('go / run');
  });

  it('clearing everything in the Inspector clears the label parts too', () => {
    const cleared = inspect(withGuard(), { triggers: undefined, guard: undefined, effect: undefined });
    expect(formatTransitionLabelLines(cleared.edges[0])).toEqual([]);
  });

  it('keeps inherited guards, pre/postcode and signature when the Inspector edits a part', () => {
    const edge: TransitionEdge = {
      id: 'e', source: 'a', target: 'b', waypoints: [], triggers: ['go'], guard: 'g', effect: 'run',
      interaction: {
        condition: { triggers: ['go'], localGuard: 'g', inheritedGuards: ['ready'] },
        wrapper: { precode: 'i = 0' },
        behavior: { name: 'run', signature: 'A.run()' },
      },
    };
    const synced = syncInteractionWithUml({ ...edge, guard: 'h' });
    expect(synced.interaction).toEqual({
      condition: { triggers: ['go'], localGuard: 'h', inheritedGuards: ['ready'] },
      wrapper: { precode: 'i = 0' },
      behavior: { name: 'run', signature: 'A.run()' },
    });
    expect(syncInteractionWithUml(edge)).toBe(edge);
  });
});

describe('review 2: formatting a label keeps the imported original text', () => {
  it('shows sourceText after only the font size is changed', () => {
    const doc = sampleDoc();
    doc.edges[0] = { ...doc.edges[0], sourceText: '自訂中文標籤', triggers: ['start'], effect: 'run', labelStyle: { fontSize: 16 } };
    const drawn = drawEdges(projectVisibleGraph(doc)).find((d) => d.edge.id === doc.edges[0].id)!;
    expect(drawn.labelStyle?.fontSize).toBe(16);
    expect(drawn.labelLines).toEqual(['自訂中文標籤']);
  });
});

describe('review 3: CJK labels wrap inside the box', () => {
  it('wraps by measured width', () => {
    const lines = wrapLabelLines(['一二三四五六七八九十'], 90, 22);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(textWidth(line, 22)).toBeLessThanOrEqual(90 - 12);
    expect(lines.join('')).toBe('一二三四五六七八九十');
  });

  it('prefers breaking at spaces and keeps indentation', () => {
    expect(wrapLabelLines(['alpha beta gamma'], 100, 12)).toEqual(['alpha beta', 'gamma']);
    expect(wrapLabelLines(['    Run'], 220, 12)).toEqual(['    Run']);
  });
});
