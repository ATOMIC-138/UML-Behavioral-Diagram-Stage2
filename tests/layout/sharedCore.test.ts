import { optimizeLifelineOrder } from '../../src/sequence/layout/ordering.js';
import { describe, expect, it } from 'vitest';
import { adjacentSwapGain, barycenter, centeredStarts, containsInterior, countLayerCrossings,
  expandRect, findFeedbackEdges, MinHeap, packedSpan, rankDag, unionRect, visitPermutations } from '../../src/shared/layout/core.js';

describe('KN shared layout primitives', () => {
  it('removes feedback edges without modifying semantic edges and ranks the DAG', () => {
    const ids = ['a', 'b', 'c', 'isolated'];
    const edges = [{id:'ab',source:'a',target:'b'}, {id:'bc',source:'b',target:'c'},
      {id:'ca',source:'c',target:'a'}, {id:'self',source:'a',target:'a'}];
    const original = structuredClone(edges);
    const feedback = findFeedbackEdges(ids, edges);
    expect([...feedback]).toEqual(['ca']);
    const {ranks} = rankDag(ids, edges.filter(e => !feedback.has(e.id)));
    expect(ids.map(id => ranks.get(id))).toEqual([0,1,2,0]);
    expect(edges).toEqual(original);
    expect(() => rankDag(ids, edges)).toThrow('acyclic');
  });
  it('counts crossings without counting shared endpoints or encoding positions in fixed-width integers', () => {
    expect(countLayerCrossings([[2,0],[1]],3)).toBe(1);
    expect(countLayerCrossings([[2,0]],3)).toBe(0);
    expect(countLayerCrossings([[1],[1]],2)).toBe(0);
    expect(countLayerCrossings([[100000],[0]],100001)).toBe(1);
    expect(adjacentSwapGain([2],[0])).toBe(1);
    expect(barycenter([],7)).toBe(7);
  });
  it('enumerates each permutation without changing the caller input', () => {
    const input=['a','b','c'], seen=new Set<string>();
    visitPermutations(input,p=>{seen.add(p.join(''));});
    expect(seen.size).toBe(6);
    expect(input).toEqual(['a','b','c']);
  });
  it('packs differently sized elements and preserves asymmetric container padding', () => {
    expect(packedSpan([10,20,30],[5,6])).toBe(71);
    expect(centeredStarts([10,20],[5],10,55)).toEqual([20,35]);
    const box={x:10,y:10,width:20,height:10};
    expect(containsInterior({x:10,y:15},box)).toBe(false);
    expect(containsInterior({x:10,y:15},box,1)).toBe(true);
    expect(expandRect(box,2,5)).toEqual({x:8,y:5,width:24,height:17});
    expect(unionRect(box,{x:0,y:0,width:2,height:3})).toEqual({x:0,y:0,width:30,height:20});
  });
  it('provides a shared priority queue for grid routing', () => {
    const heap=new MinHeap<string>();
    heap.push(4,'c'); heap.push(1,'a'); heap.push(2,'b');
    expect([heap.pop(),heap.pop(),heap.pop(),heap.pop()]).toEqual(['a','b','c',undefined]);
    expect(heap.size()).toBe(0);
  });
});

it('scores each SD permutation once and keeps the original order on ties', () => {
  const ids = ['a', 'b', 'c'];
  let reads = 0;
  const message = { id: 'm', get sender() { reads++; return 'a'; }, receiver: 'a' };
  const result = optimizeLifelineOrder(ids, [message], []);
  expect(reads).toBe(6);
  expect(result.order).toEqual(ids);
});

it('handles empty graphs and deep cyclic chains without recursive traversal', () => {
  expect(rankDag([], []).order).toEqual([]);
  const ids = Array.from({length: 20000}, (_, i) => i);
  const edges = ids.map(source => ({id: source, source, target: (source + 1) % ids.length}));
  expect(findFeedbackEdges(ids, edges)).toEqual(new Set([ids.length - 1]));
  expect(() => rankDag(ids, edges)).toThrow('acyclic');
  expect(rankDag(ids, edges.slice(0, -1)).ranks.get(ids.length - 1)).toBe(ids.length - 1);
});

it('ranks each node once even if a source ID occurs twice', () => {
  const result = rankDag(['a', 'a', 'b'], [{ source: 'a', target: 'b' }]);
  expect(result.order).toEqual(['a', 'b']);
  expect(result.ranks.get('b')).toBe(1);
});

it('supports uniform spacing and defaults missing gaps to zero', () => {
  const sizes = [10, 20, 30];
  expect(packedSpan(sizes, 5)).toBe(70);
  expect(centeredStarts(sizes, 5, 0, 70)).toEqual([0, 15, 40]);
  expect(packedSpan(sizes, [5])).toBe(65);
  expect(centeredStarts(sizes, [5], 0, 65)).toEqual([0, 15, 35]);
});
