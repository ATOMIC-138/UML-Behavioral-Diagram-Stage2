import { expect, it, vi } from 'vitest';
import { loadActivityEngine } from '../../src/activity/loadActivityEngine';
import { loadActivityLib } from './loadActivityLib';

it('installs both dependencies even when the editor is already mounted', async () => {
  const host = { mountActivityEditor() {} };
  vi.stubGlobal('window', host);
  try {
    await loadActivityEngine();
    expect(host).toHaveProperty('PrettyAD.processAlgebraSyntax');
    expect(host).toHaveProperty('UMLLayoutCore.rankDag');
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([undefined, 'duplicate'])('preserves cyclic ranks with edge ID %s', id => {
  for (const name of ['text', 'symbols', 'model', 'geometry', 'layout']) {
    loadActivityLib('pad/' + name + '.js');
  }
  const nodes = ['a', 'b', 'c'].map(key => ({ id: key, kind: 'action', label: key }));
  const edges = nodes.map(({ id: source }, index) => ({
    ...(id ? { id } : {}), source, target: nodes[(index + 1) % nodes.length].id, kind: 'control',
  }));
  const result = globalThis.PrettyAD.layoutDiagram({ nodes, edges });
  const [a, b, c] = result.nodes;
  expect(a.y).toBeLessThan(b.y);
  expect(b.y).toBeLessThan(c.y);
  expect(result.edges.map(e => [e.source, e.target])).toEqual([['a', 'b'], ['b', 'c'], ['c', 'a']]);
});
