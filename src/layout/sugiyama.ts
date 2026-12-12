import type { LayoutDirection, Point, TransitionEdge } from '../types/graph';
import { findFeedbackEdges } from './cycleRemoval';
import { rankDag, countLayerCrossings, barycenter, adjacentSwapGain, packedSpan, centeredStarts } from '../shared/layout/core.js';

export interface LayoutBox extends Point {
  width: number;
  height: number;
}

export interface LayoutSettings {
  direction: LayoutDirection;
  layerSpacing: number;
  nodeSpacing: number;
  regionPadding: number;
  sweepIterations: number;
}

interface Vertex {
  width: number;
  height: number;
  order: number;
  rank: number;
  before: Vertex[];
  after: Vertex[];
  box: LayoutBox;
}

function vertex(width: number, height: number): Vertex {
  return { width, height, order: 0, rank: 0, before: [], after: [], box: { x: 0, y: 0, width, height } };
}

function link(source: Vertex, target: Vertex) {
  source.after.push(target);
  target.before.push(source);
}

function updateOrder(layer: Vertex[]) {
  layer.forEach((item, index) => { item.order = index; });
}

function crossings(layers: Vertex[][]): number {
  let count = 0;
  for (let index = 0; index + 1 < layers.length; index++) {
    count += countLayerCrossings(layers[index].map(source => source.after.map(target => target.order)), layers[index + 1].length);
  }
  return count;
}

function swapGain(left: Vertex, right: Vertex): number {
  let gain = 0;
  for (const side of ['before', 'after'] as const) {
    gain += adjacentSwapGain(left[side].map(a => a.order), right[side].map(b => b.order));
  }
  return gain;
}

function reduceCrossings(layers: Vertex[][], limit: number): number {
  let bestScore = crossings(layers);
  let best = layers.map((layer) => [...layer]);
  let iterations = 0;
  for (; iterations < limit && bestScore > 0; iterations++) {
    const forward = iterations % 2 === 0;
    const side = forward ? 'before' : 'after';
    const sweep = forward ? layers.slice(1) : layers.slice(0, -1).reverse();
    for (const layer of sweep) {
      const barycenters = new Map(layer.map((item) => [item, barycenter(item[side].map(neighbor => neighbor.order), item.order)]));
      layer.sort((a, b) => barycenters.get(a)! - barycenters.get(b)! || a.order - b.order);
      updateOrder(layer);
    }
    for (const layer of layers) {
      for (let i = 0; i + 1 < layer.length; i++) {
        if (swapGain(layer[i], layer[i + 1]) > 0) {
          [layer[i], layer[i + 1]] = [layer[i + 1], layer[i]];
          layer[i].order = i;
          layer[i + 1].order = i + 1;
        }
      }
    }
    const score = crossings(layers);
    if (score < bestScore) {
      bestScore = score;
      best = layers.map((layer) => [...layer]);
    }
  }
  best.forEach((layer, index) => { layers[index] = layer; });
  return iterations;
}

export function layoutLayers(
  sizes: ReadonlyMap<string, { width: number; height: number }>,
  edges: readonly TransitionEdge[],
  settings: LayoutSettings,
) {
  const nodes = new Map([...sizes].map(([id, size]) => [id, vertex(size.width, size.height)]));
  const feedback = findFeedbackEdges([...nodes.keys()], edges);
  const oriented = edges.filter(({ source, target }) => source !== target).map((edge) => {
    const reverse = feedback.has(edge.id);
    return { edge, source: nodes.get(reverse ? edge.target : edge.source)!,
      target: nodes.get(reverse ? edge.source : edge.target)! };
  });
  const { ranks } = rankDag([...nodes.values()], oriented);
  for (const [item, rank] of ranks) item.rank = rank;

  const layers: Vertex[][] = [];
  for (const item of nodes.values()) (layers[item.rank] ??= []).push(item);
  const dummyPaths = new Map<string, Vertex[]>();
  let dummyNodeCount = 0;
  for (const { edge, source, target } of oriented) {
    // Feedback edges influence ranks, but their routes run around the layers.
    if (feedback.has(edge.id)) continue;
    const path: Vertex[] = [];
    let previous = source;
    for (let rank = source.rank + 1; rank < target.rank; rank++) {
      const dummy = vertex(0, 0);
      layers[rank].push(dummy);
      path.push(dummy);
      link(previous, dummy);
      previous = dummy;
      dummyNodeCount++;
    }
    link(previous, target);
    dummyPaths.set(edge.id, path);
  }
  layers.forEach(updateOrder);
  const iterationsRun = settings.sweepIterations ? reduceCrossings(layers, settings.sweepIterations) : 0;

  const horizontal = settings.direction === 'LR';
  const depth = (item: Vertex) => horizontal ? item.width : item.height;
  const breadth = (item: Vertex) => horizontal ? item.height : item.width;
  const gapsFor = (layer: Vertex[]) => layer.slice(1).map(() => settings.nodeSpacing);
  const layerBreadths = layers.map(layer => packedSpan(layer.map(breadth), gapsFor(layer)));
  const widest = layerBreadths.reduce((max, size) => Math.max(max, size), 0);
  let primary = 0;
  layers.forEach(layer => {
    const thickness = layer.reduce((max, item) => Math.max(max, depth(item)), 0);
    const starts = centeredStarts(layer.map(breadth), gapsFor(layer), 0, widest);
    for (const [index, item] of layer.entries()) {
      const secondary = starts[index];
      const start = primary + (thickness - depth(item)) / 2;
      item.box.x = horizontal ? start : secondary;
      item.box.y = horizontal ? secondary : start;
    }
    primary += thickness + settings.layerSpacing;
  });
  return {
    boxes: new Map([...nodes].map(([id, item]) => [id, item.box])),
    guides: new Map([...dummyPaths].map(([id, path]) => [id, path.map(({ box }) => ({ x: box.x, y: box.y }))])),
    feedback,
    dummyNodeCount,
    iterationsRun,
    width: horizontal ? Math.max(0, primary - settings.layerSpacing) : widest,
    height: horizontal ? widest : Math.max(0, primary - settings.layerSpacing),
  };
}
