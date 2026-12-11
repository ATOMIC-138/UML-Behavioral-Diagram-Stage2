import { describe, expect, it } from 'vitest';
import { exportSvg } from '../../src/editor/exportSvg';
import { projectSubmachine } from '../../src/editor/submachineOutput';
import { sampleDoc } from './sampleDoc';

describe('Stage 2 submachine output', () => {
  it('preserves authored geometry and region endpoints while excluding cross-boundary transitions', () => {
    const doc = sampleDoc();
    doc.edges.push({ id: 'region-endpoint', source: 'work', target: 'load', label: 'enter work', waypoints: [] });
    const original = structuredClone(doc);
    const { name, graph } = projectSubmachine(doc, 'work');

    expect(name).toBe('Working');
    expect(graph.regions.map((region) => region.id)).toEqual(['work']);
    expect(graph.nodes.map(({ id, x, y }) => [id, x, y])).toEqual([['load', 240, 100], ['save', 420, 100]]);
    expect(graph.edges).toMatchObject([
      { id: 'inner', waypoints: [{ x: 390, y: 90 }] },
      { id: 'region-endpoint', displaySource: 'work', displayTarget: 'load' },
    ]);
    expect(exportSvg(graph)).toContain('data-edge-id="region-endpoint"');
    expect(doc).toEqual(original);
  });

  it('opens only the selected nested region for output, retaining its collapsed descendants', () => {
    const doc = sampleDoc();
    doc.regions.push(
      { id: 'lane', parentId: 'work', role: 'orthogonal-region', x: 220, y: 60, width: 350, height: 140, collapsed: false },
      { id: 'target', parentId: 'lane', x: 230, y: 70, width: 330, height: 120, collapsed: true },
      { id: 'child', parentId: 'target', x: 400, y: 80, width: 150, height: 100, collapsed: true },
    );
    doc.nodes[1].regionId = 'target';
    doc.nodes[2].regionId = 'child';
    const original = structuredClone(doc);
    const { graph } = projectSubmachine(doc, 'target');

    expect(graph.regions).toMatchObject([{ id: 'target', parentId: null, x: 230, y: 70 }]);
    expect(graph.nodes).toMatchObject([{ id: 'child', kind: 'collapsed-region' }, { id: 'load', x: 240, y: 100 }]);
    expect(graph.edges).toMatchObject([{ id: 'inner', displaySource: 'load', displayTarget: 'child' }]);
    expect(doc).toEqual(original);

    const lane = projectSubmachine(doc, 'lane').graph;
    expect(lane.regions).toMatchObject([{ id: 'lane', role: 'orthogonal-region', parentId: null }]);
    expect(lane.nodes).toMatchObject([{ id: 'target', kind: 'collapsed-region' }]);
  });
});
