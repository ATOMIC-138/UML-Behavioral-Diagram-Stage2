import { describe, expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { editBranches } from '../../src/activity/semanticBranches';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const source = '((i1 . C) alt (i2 . 0) alt (i3 . C)) >> fork(i4 . C, i5 . C, i6 . 0) >> join[ready] >> ([activityFinal]: i7 . 0)';
const context = { interactions: { i1: { guard: 'yes' }, i2: { guard: 'no' }, i3: { guard: 'else' } } };
function start(layout = 'smart', pa = source, definitions = context) {
  const { input, projection } = generateActivityProjection({ name: 'C', source: pa, context: definitions }, layout, uml);
  const doc = model.prepare(input).doc;
  verifyActivityPreview(doc, projection);
  return { doc, projection };
}
const save = (doc, projection) => JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), projection)));
const ofKind = (doc, kind) => doc.nodes.find(n => n.type === kind);
const choices = doc => doc.edges.filter(e => e.from === ofKind(doc, 'decision').id);

describe('C branch identities', () => {
  it.each(['smart', 'structured'])('persists choices, join and continuing operands (%s)', layout => {
    const { doc, projection } = start(layout);
    expect(projection.path).toBe('branches');
    const [alt, fork] = projection.graph.branches;
    expect(alt.operands.map(o => o.exitIds.length)).toEqual([1, 0, 1]);
    expect(fork.operands.map(o => o.exitIds.length)).toEqual([1, 1, 0]);
    expect(fork.kind).toBe('fork');
    const join = ofKind(doc, 'join');
    const inputs = doc.edges.filter(e => e.to === join.id);
    expect(inputs).toHaveLength(2);
    inputs.forEach((e,i) => { e.name = 'input' + i; });
    join.joinSpec = 'allReady';
    const [first,,last] = choices(doc);
    first.label = '[amended]';
    first.weight = 'count + 1';
    first.probability = 0.75;
    last.probability = 0;
    [first.to, last.to] = [last.to, first.to];
    const changed = editBranches(projection, doc);
    const saved = save(doc, changed);
    const restored = restoreActivity(saved, uml);
    expect(restored.graph).toEqual(changed.graph);
    for (const mode of ['smart', 'structured']) {
      const fresh = model.prepare(freshActivity(restored, mode, uml)).doc;
      verifyActivityPreview(fresh, restored);
      expect(save(fresh, restored).activityBranches).toEqual(saved.activityBranches);
      expect(fresh.edges.find(e => e.id === first.id)).toMatchObject({ to: first.to, label: '[amended]', weight: first.weight });
      expect(fresh.edges.find(e => e.id === last.id).weight).toBeUndefined();
      expect(fresh.edges.find(e => e.id === first.id).probability).toBe(0.75);
      expect(fresh.edges.find(e => e.id === last.id).probability).toBe(0);
      const svg = uml.exportSVG(model.toDrawing(fresh));
      for (const text of ['amended', 'allReady', 'input0', 'input1', '[else]']) expect(svg).toContain(text);
      const finals = fresh.nodes.filter(n => n.type.endsWith('Final'));
      expect(finals.map(n => n.type).sort()).toEqual(['activityFinal','flowFinal','flowFinal']);
      expect(fresh.edges.some(e => finals.some(n => n.id === e.from))).toBe(false);
    }
  });

  it.each(['smart','structured'])('round trips supported library examples including bypass and par (%s)', layout => {
    const seen = new Set();
    for (const ex of uml.examples().filter(ex => !/^Invalid/.test(ex.category))) {
      const { input, projection } = generateActivityProjection({ name: ex.name, source: ex.pa, context: ex.context }, layout, uml);
      if (projection.path !== 'branches') continue;
      const doc = model.prepare(input).doc;
      const restored = restoreActivity(save(doc, projection), uml);
      verifyActivityPreview(model.prepare(freshActivity(restored, layout, uml)).doc, restored);
      for (const g of restored.graph.branches) {
        seen.add(g.kind);
        if (g.operands.some(o => !o.entry)) seen.add('bypass');
      }
    }
    expect([...seen].sort()).toEqual(['alt','bypass','fork','loop','par']);
  });

  it.each([
    ['duplicate else', d => { choices(d)[0].label = '[else]'; }],
    ['missing choice', d => { choices(d)[0].to = choices(d)[1].to; }],
    ['final to merge', d => { d.edges[0].from = ofKind(d, 'flowFinal').id; }],
    ['activity final outgoing', d => { d.edges[0].from = ofKind(d, 'activityFinal').id; }],
    ['merge as join', d => { ofKind(d, 'merge').type = 'join'; }],
    ['terminated fork arm to join', d => { d.edges.find(e => e.to === ofKind(d,'join').id).from = d.nodes.find(n => n.interaction === 'i6').id; }],
    ['reversed incoming edge', d => { d.edges[0].to = d.edges[0].from; }],
    ['deleted control', d => d.edges.pop()],
  ])('rejects %s without mutating the projection', (_, change) => {
    const { doc, projection } = start();
    const before = structuredClone(projection);
    change(doc);
    expect(() => editBranches(projection, doc)).toThrow();
    expect(projection).toEqual(before);
  });

  it('rejects forged membership even if the saved layout is unchanged', () => {
    const { doc, projection } = start();
    const data = save(doc, projection);
    data.activityBranches.graph.branches[0].operands[0].members.push('bogus');
    expect(() => restoreActivity(data, uml)).toThrow();
  });
});
