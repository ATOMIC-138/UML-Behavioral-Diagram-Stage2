import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import fixture from './fixtures/pqt-route-obstacle.json';

const model = loadActivityLib('model.js');
const layout = loadActivityLib('layout-engine.js');

const edgeById = (doc, id) => doc.edges.find(edge => edge.id === id);
function intersects(doc, edge, node) {
  const path = model.edgePoints(doc, edge);
  return path.some((point, i) => i > 0 && layout.segmentHitsBox(path[i - 1], point, node));
}

function setup(change = () => {}) {
  const input = structuredClone(fixture);
  change(input);
  return model.prepare(input).doc;
}

afterEach(() => vi.restoreAllMocks());

describe('rerouting automatic edges obstructed by a completed node move', () => {
  it('routes around the unrelated node in the audit fixture and preserves other routes', () => {
    const doc = setup();
    const before = model.serialize(doc);
    const route = vi.spyOn(layout, 'routeEdge');
    const moved = model.moveNode(doc, 'C', 213, 190);
    const obstructed = edgeById(doc, 'ab');
    expect(intersects(doc, obstructed, moved)).toBe(true);
    expect(route).not.toHaveBeenCalled();

    model.rerouteObstructedEdges(doc, before.nodes);

    expect(intersects(doc, obstructed, moved)).toBe(false);
    expect(obstructed).toMatchObject({ id: 'ab', from: 'A', to: 'B', manual: false });
    expect(obstructed.waypoints).toHaveLength(4);
    expect(route).toHaveBeenCalledTimes(1);
    expect(edgeById(doc, 'ef')).toEqual(edgeById(before, 'ef'));
    expect(doc.nodes.filter(node => node.id !== moved.id)).toEqual(before.nodes.filter(node => node.id !== moved.id));
    const restored = model.prepare(model.serialize(doc));
    expect(restored.mode).toBe('restored');
    expect(restored.doc.nodes).toEqual(doc.nodes);
    expect(restored.doc.edges).toEqual(doc.edges);
  });

  it('routes multiple automatic edges and leaves a crossing manual route untouched', () => {
    const doc = setup(input => {
      const edge = input.edges[0];
      input.edges.push({
        ...edge, id: 'second', sourcePort: { side: 'right', ratio: 0.25 }, targetPort: { side: 'left', ratio: 0.25 },
      }, {
        ...edge, id: 'manual', manual: true, waypoints: [{ x: 230, y: 212 }, { x: 325, y: 212 }],
      });
    });
    const before = model.serialize(doc);
    const route = vi.spyOn(layout, 'routeEdge');
    const moved = model.moveNode(doc, 'C', 213, 190);
    model.rerouteObstructedEdges(doc, before.nodes);

    for (const id of ['ab', 'second']) expect(intersects(doc, edgeById(doc, id), moved)).toBe(false);
    expect(route).toHaveBeenCalledTimes(2);
    const manual = edgeById(doc, 'manual');
    expect(intersects(doc, manual, moved)).toBe(true);
    expect(manual).toEqual(edgeById(before, 'manual'));
    expect(edgeById(doc, 'ef')).toEqual(edgeById(before, 'ef'));
  });

  it('uses the final clamped node box next to the destination swimlane boundary', () => {
    const doc = setup(input => {
      Object.assign(input.nodes.find(node => node.id === 'E'), { y: 190 });
      input.edges.push({ ...input.edges[0], id: 'across', to: 'E' });
    });
    const before = model.serialize(doc);
    const moved = model.moveNode(doc, 'C', 510, 190);
    expect(moved).toMatchObject({ x: 544, lane: 'L1' });
    expect(intersects(doc, edgeById(doc, 'across'), moved)).toBe(true);

    model.rerouteObstructedEdges(doc, before.nodes);

    expect(intersects(doc, edgeById(doc, 'across'), moved)).toBe(false);
    expect(edgeById(doc, 'ab')).toEqual(edgeById(before, 'ab'));
    expect(moved).toMatchObject({ x: 544, lane: 'L1' });
  });

  it('reroutes for a nested node without changing its membership or treating its own region as unrelated', () => {
    const doc = setup(input => {
      input.regions = [
        { id: 'inner', kind: 'structured', members: ['C'] },
        { id: 'outer', kind: 'structured', members: ['inner', 'D'] },
      ];
      input.edges.push({ id: 'from-region', from: 'outer', to: 'E', kind: 'control' });
    });
    const before = model.serialize(doc);
    expect(model.regionsOf(doc, 'C')).toEqual(['inner', 'outer']);
    const moved = model.moveNode(doc, 'C', 213, 190);
    const regionEdge = structuredClone(edgeById(doc, 'from-region'));
    model.rerouteObstructedEdges(doc, before.nodes);

    expect(intersects(doc, edgeById(doc, 'ab'), moved)).toBe(false);
    expect(edgeById(doc, 'from-region')).toEqual(regionEdge);
    expect(doc.regions).toEqual(before.regions);
    expect(model.regionsOf(doc, 'C')).toEqual(['inner', 'outer']);
  });

  it('keeps the previous route if the new obstacle covers both endpoints', () => {
    const doc = setup(input => {
      input.nodes.find(node => node.id === 'C').width = 500;
    });
    const before = model.serialize(doc);
    const moved = model.moveNode(doc, 'C', 4, 190);
    const route = vi.spyOn(layout, 'routeEdge');
    model.rerouteObstructedEdges(doc, before.nodes);

    expect(route).toHaveBeenCalledTimes(1);
    expect(intersects(doc, edgeById(doc, 'ab'), moved)).toBe(true);
    expect(edgeById(doc, 'ab')).toEqual(edgeById(before, 'ab'));
    expect(moved).toMatchObject({ x: 4, y: 190 });
  });

  it('leaves a pre-existing intersection alone when it still crosses the same obstacle', () => {
    const doc = setup(input => {
      input.nodes.find(node => node.id === 'C').y = 190;
    });
    const before = model.serialize(doc);
    const moved = model.moveNode(doc, 'C', 230, 191);
    const route = vi.spyOn(layout, 'routeEdge');
    expect(intersects(doc, edgeById(doc, 'ab'), moved)).toBe(true);
    model.rerouteObstructedEdges(doc, before.nodes);

    expect(route).not.toHaveBeenCalled();
    expect(doc.edges).toEqual(before.edges);
  });
});
