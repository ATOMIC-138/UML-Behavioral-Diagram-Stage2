/**
 * Assignment 1 review follow-up (dynamic SD, Groups J/K/L): benchmark of lifeline ordering.
 *
 * The cost counts the lifelines each message passes over (crossings), fragment width and lifelines a
 * fragment covers without taking part. Up to `exhaustiveLimit` (7) lifelines the optimizer tries every
 * permutation, so it is optimal for the cost. Above that it searches locally; with swaps only, about a
 * third of random 8-lifeline diagrams ended up to 54 % above the optimum. The multi-start search with
 * insertion moves must match the exhaustive optimum on these seeded instances.
 */
import { describe, expect, it } from 'vitest';
import { evaluateOrderingCost } from '../../src/sequence/layout/cost.js';
import { optimizeLifelineOrder } from '../../src/sequence/layout/ordering.js';

function instance(seed, n) {
  let state = seed;
  const rnd = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
  const ids = Array.from({ length: n }, (_, i) => `L${i}`);
  const messages = Array.from({ length: 6 + Math.floor(rnd() * 14) }, (_, i) => {
    const s = Math.floor(rnd() * n);
    let r = Math.floor(rnd() * n);
    if (r === s) r = (r + 1) % n;
    return { id: `m${i}`, sender: ids[s], receiver: ids[r] };
  });
  const fragments = Array.from({ length: Math.floor(rnd() * 3) }, (_, i) => ({
    id: `f${i}`,
    messageIds: messages.filter(() => rnd() < 0.3).map((m) => m.id),
  }));
  return { ids, messages, fragments };
}

describe('SD lifeline ordering benchmark', () => {
  it('local search reaches the exhaustive optimum on seeded 8-lifeline diagrams', () => {
    const gaps = [];
    for (let seed = 1; seed <= 12; seed += 1) {
      const { ids, messages, fragments } = instance(seed, 8);
      const local = optimizeLifelineOrder(ids, messages, fragments, { exhaustiveLimit: 0 });
      const optimum = optimizeLifelineOrder(ids, messages, fragments, { exhaustiveLimit: 99 });
      expect(local.method).toBe('local-search');
      expect(optimum.method).toBe('exhaustive');
      gaps.push(local.cost.total - optimum.cost.total);
    }
    expect(gaps).toEqual(Array(12).fill(0));
  });

  it('keeps the current order when it is already optimal (no needless rearrangement)', () => {
    const ids = Array.from({ length: 9 }, (_, i) => `L${i}`);
    const messages = ids.slice(1).map((id, i) => ({ id: `m${i}`, sender: ids[i], receiver: id }));
    expect(optimizeLifelineOrder(ids, messages, []).order).toEqual(ids);
  });

  it('counts each lifeline a message passes over', () => {
    const order = ['A', 'B', 'C', 'D'];
    const cost = evaluateOrderingCost(order, [{ id: 'm', sender: 'A', receiver: 'D' }], []);
    expect(cost.messageLength - 1).toBe(2); // passes over B and C
  });

  it('stays fast for large diagrams', () => {
    const { ids, messages, fragments } = instance(5, 16);
    const started = Date.now();
    optimizeLifelineOrder(ids, messages, fragments);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
