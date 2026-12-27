import { describe, expect, it } from 'vitest';
import stationJson from '../../fixtures/integration/station.json';
import allFeaturesJson from '../../fixtures/integration/all-features.json';
import * as B from '../../src/bdd/integration.mjs';
import * as M from '../../src/bdd/structureModel.mjs';
import { runTests } from '../integration/cases.mjs';

interface BoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ScaleMetrics {
  blockCount: number;
  totalDefinitions: number;
  totalRelationships: number;
  overlaps: number;
  elapsedMs: number;
  svgBytes: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

function countPairwiseOverlaps(boxes: Record<string, BoxRect>): number {
  const list = Object.values(boxes);
  let overlaps = 0;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y
      ) {
        overlaps++;
      }
    }
  }
  return overlaps;
}

function extractRelationshipGroup(svg: string, relId: string): string {
  const escapedId = relId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = svg.match(new RegExp(`<g data-bdd-relationship="${escapedId}"[^>]*>.*?</g>`));
  return match?.[0] ?? '';
}

function buildLargeScaleBddLibrary(blockCount: number) {
  const packages = [
    { id: 'pkg0', name: 'Core' },
    { id: 'pkg1', name: 'Sensors' },
    { id: 'pkg2', name: 'Control' },
    { id: 'pkg3', name: 'Actuators' },
  ];
  const definitions: Array<Record<string, unknown>> = [
    { id: 'V_Freq', name: 'Frequency', kind: 'valueType', ownerId: 'pkg0' },
    { id: 'I_Bus', name: 'DataBus', kind: 'interfaceBlock', ownerId: 'pkg0' },
  ];
  const features: Array<Record<string, unknown>> = [];
  const relationships: Array<Record<string, unknown>> = [];

  for (let i = 0; i < blockCount; i++) {
    const id = `B${i}`;
    const pkgId = `pkg${i % 4}`;
    definitions.push({
      id,
      name: `Subsystem_${String(i).padStart(3, '0')}`,
      kind: 'block',
      ownerId: pkgId,
      ...(i % 15 === 0 ? { abstract: true } : {}),
    });

    features.push({
      id: `val_${i}`,
      ownerId: id,
      name: `metric_${i}`,
      kind: 'value',
      typeId: 'V_Freq',
      lower: 1,
      upper: 1,
    });

    if (i % 3 === 0) {
      features.push({
        id: `op_${i}`,
        ownerId: id,
        name: `compute_${i}`,
        kind: 'operation',
      });
    }

    if (i % 4 === 0) {
      features.push({
        id: `port_${i}_out`,
        ownerId: id,
        name: `tx_${i}`,
        kind: 'proxyPort',
        typeId: 'I_Bus',
      });
      if (i % 8 === 0) {
        features.push({
          id: `port_${i}_in`,
          ownerId: id,
          name: `rx_${i}`,
          kind: 'proxyPort',
          typeId: 'I_Bus',
          conjugated: true,
        });
      }
    }
  }

  // Multi-level generalization forest
  for (let i = 1; i < blockCount; i++) {
    if (i % 5 !== 0) {
      const parentIdx = Math.floor((i - 1) / 3);
      relationships.push({
        id: `gen_${i}`,
        kind: 'generalization',
        sourceId: `B${i}`,
        targetId: `B${parentIdx}`,
      });
    }
  }

  // Composition chains & part properties
  for (let i = 0; i + 5 < blockCount; i += 5) {
    const partId = `part_${i}`;
    features.push({
      id: partId,
      ownerId: `B${i}`,
      name: `child_${i + 5}`,
      kind: 'part',
      typeId: `B${i + 5}`,
      lower: 1,
      upper: 1,
    });
    relationships.push({
      id: `comp_${i}`,
      kind: 'composition',
      sourceId: `B${i}`,
      targetId: `B${i + 5}`,
      ends: [
        { id: `comp_${i}:whole`, typeId: `B${i}` },
        {
          id: `comp_${i}:part`,
          typeId: `B${i + 5}`,
          propertyId: partId,
          role: `child_${i + 5}`,
          ownerId: `B${i}`,
          lower: 1,
          upper: 1,
        },
      ],
    });
  }

  // Aggregations
  for (let i = 1; i + 7 < blockCount; i += 9) {
    relationships.push({
      id: `agg_${i}`,
      kind: 'aggregation',
      sourceId: `B${i}`,
      targetId: `B${i + 7}`,
    });
  }

  // Cross-package dependencies including deliberate feedback cycles
  for (let i = 2; i < blockCount; i += 6) {
    const targetIdx = (i + 11) % blockCount;
    if (targetIdx !== i) {
      relationships.push({
        id: `dep_${i}`,
        kind: 'dependency',
        sourceId: `B${i}`,
        targetId: `B${targetIdx}`,
        stereotype: 'use',
      });
    }
  }

  // Associations and reflexive associations
  for (let i = 0; i < blockCount; i += 10) {
    const peerIdx = (i + 3) % blockCount;
    relationships.push({
      id: `assoc_${i}`,
      kind: 'association',
      sourceId: `B${i}`,
      targetId: `B${peerIdx}`,
      ends: [
        { id: `assoc_${i}:s`, typeId: `B${i}`, role: 'src', lower: 0, upper: 1 },
        { id: `assoc_${i}:t`, typeId: `B${peerIdx}`, role: 'dst', lower: 0, upper: '*' },
      ],
    });
    if (i % 20 === 0) {
      relationships.push({
        id: `reflex_${i}`,
        kind: 'association',
        sourceId: `B${i}`,
        targetId: `B${i}`,
        ends: [
          { id: `reflex_${i}:s`, typeId: `B${i}`, role: 'parent', lower: 0, upper: 1 },
          { id: `reflex_${i}:t`, typeId: `B${i}`, role: 'next', lower: 0, upper: '*' },
        ],
      });
    }
  }

  const lib = {
    format: 'block-definition-diagram',
    version: 2,
    packages,
    definitions,
    features,
    relationships,
    views: [
      {
        id: 'view',
        name: `Scale Benchmark ${blockCount}`,
        scope: { kind: 'all' },
        geometry: {},
      },
    ],
  };

  return B.validateIntegrated(lib);
}

describe('BDD SysML v1.6 SVG notation fidelity', () => {
  it('renders BDD frame, all classifier stereotypes, abstract styling, tags, ports, and conjugation', () => {
    const allFeatures = B.read(JSON.stringify(allFeaturesJson));
    const svg = B.svg(allFeatures, 'view');

    // Frame header & outer border
    expect(svg).toContain('bdd [model] Station BDD [Station BDD]');
    expect(svg).toContain('fill="none" stroke="#26374a"');

    // Classifier stereotypes present in all-features.json
    const expectedStereotypes = [
      '«block»',
      '«quantityKind»',
      '«unit»',
      '«valueType»',
      '«dataType»',
      '«signal»',
      '«interfaceBlock»',
      '«primitiveType»',
      '«enumeration»',
      '«constraintBlock»',
      '«associationBlock»',
      '«instanceSpecification»',
      '«interface»',
    ];
    for (const stereo of expectedStereotypes) {
      expect(svg, `Missing stereotype ${stereo}`).toContain(stereo);
    }

    // Abstract italic header, {abstract} line, custom stereotype, tag, qualified name
    expect(svg).toContain('font-style="italic">Sensor</text>');
    expect(svg).toContain('{abstract}');
    expect(svg).toContain('«device»');
    expect(svg).toContain('rated = 5');
    expect(svg).toContain('qualified: System::Station');

    // Boundary ports (normal & conjugated ~)
    expect(svg).toContain('data-bdd-port="P1"');
    expect(svg).toContain('<rect x="-5" y="-5" width="10" height="10"');
    expect(svg).toContain('data: SampleLink');
    expect(svg).toContain('leftIn: ~SampleLink');
    expect(svg).toContain('rightIn: ~SampleLink');
  });

  it('renders all 9 relationship notations, markers, dashes, ownership dot, association tether, gen-sets, and item flows', () => {
    const allFeatures = B.read(JSON.stringify(allFeaturesJson));
    const svg = B.svg(allFeatures, 'view');

    // Marker definitions
    for (const markerId of [
      's-bdd-filled',
      's-bdd-hollow',
      's-bdd-plus',
      's-bdd-triangle',
      's-bdd-arrow',
      's-bdd-cross',
      's-bdd-circle',
      's-bdd-socket',
    ]) {
      expect(svg, `Missing marker def ${markerId}`).toContain(`id="${markerId}"`);
    }

    // 1. Composition (branched trunk uses filled diamond)
    expect(svg).toContain('data-bdd-branch="branch"');
    expect(svg).toContain('marker-start="url(#s-bdd-filled)"');

    // Also verify standalone unbranched composition marker
    const station = B.read(JSON.stringify(stationJson));
    const stationSvg = B.svg(station, 'view');
    expect(extractRelationshipGroup(stationSvg, 'C1')).toContain('marker-start="url(#s-bdd-filled)"');

    // 2. Aggregation (hollow diamond)
    expect(extractRelationshipGroup(svg, 'Agg')).toContain('marker-start="url(#s-bdd-hollow)"');

    // 3. Containment (plus-in-circle)
    expect(extractRelationshipGroup(svg, 'Contain')).toContain('marker-start="url(#s-bdd-plus)"');

    // 4. Generalization (solid hollow triangle)
    const g1 = extractRelationshipGroup(svg, 'G1');
    expect(g1).toContain('marker-end="url(#s-bdd-triangle)"');
    expect(g1).not.toContain('stroke-dasharray');

    // 5. Realization (dashed hollow triangle)
    const realize = extractRelationshipGroup(svg, 'Realize');
    expect(realize).toContain('marker-end="url(#s-bdd-triangle)"');
    expect(realize).toContain('stroke-dasharray="6 4"');

    // 6. Dependency (dashed open arrow + stereotype)
    const dep = extractRelationshipGroup(svg, 'Dep');
    expect(dep).toContain('marker-end="url(#s-bdd-arrow)"');
    expect(dep).toContain('stroke-dasharray="6 4"');
    expect(svg).toContain('«use»');

    // 7. Reflexive association (navigable arrow, non-navigable cross, ownership dot, tether, item flow, labels)
    const assoc = extractRelationshipGroup(svg, 'A');
    expect(assoc).toContain('marker-start="url(#s-bdd-cross)"');
    expect(assoc).toContain('marker-end="url(#s-bdd-arrow)"');
    expect(assoc).toContain('stroke-dasharray="3 3"');
    expect(svg).toContain('r="3" fill="#26374a"');
    expect(svg).toContain('parent');
    expect(svg).toContain('children');
    expect(svg).toContain('0..1');
    expect(svg).toContain('0..*');
    expect(svg).toContain('▶ Sample');

    // 8. Required interface (dashed socket)
    const req = extractRelationshipGroup(svg, 'Required');
    expect(req).toContain('marker-end="url(#s-bdd-socket)"');
    expect(req).toContain('stroke-dasharray="6 4"');

    // 9. Provided interface (circle lollipop)
    const prov = extractRelationshipGroup(svg, 'Provided');
    expect(prov).toContain('marker-end="url(#s-bdd-circle)"');

    // Generalization set constraint label
    expect(svg).toContain('Variants {disjoint, incomplete}');
  });

  it('produces clean export SVG with proper XML escaping and zero editor handles or invalid numbers', () => {
    const base = B.read(JSON.stringify(stationJson));
    const mutated = B.transact(base, [
      {
        op: 'update',
        collection: 'definitions',
        id: 'B2',
        patch: { name: 'Sensor <A&B> "Pro"' },
      },
    ]);
    const svg = B.svg(mutated, 'view');

    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('Sensor &lt;A&amp;B&gt; &quot;Pro&quot;');
    expect(svg).not.toContain('Sensor <A&B>');
    expect(svg).not.toContain('data-editor-handle');
    expect(svg).not.toContain('NaN');
    expect(svg).not.toContain('undefined');
  });
});

describe('BDD large-scale layout scalability & zero-overlap benchmarks', () => {
  for (const blockCount of [60, 100]) {
    it(`lays out ${blockCount}-block multi-package model with 0 pairwise overlaps in <2000ms`, () => {
      const lib = buildLargeScaleBddLibrary(blockCount);
      const t0 = performance.now();
      const laidOut = B.editRelationship(lib, 'view', {
        type: 'regenerate',
        discardGeometry: true,
      });
      const elapsedMs = performance.now() - t0;

      const s = B.projectS(laidOut, 'view');
      const boxes = s.view.boxes as Record<string, BoxRect>;
      expect(Object.keys(boxes)).toHaveLength(lib.definitions.length);

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const box of Object.values(boxes)) {
        expect(Number.isFinite(box.x)).toBe(true);
        expect(Number.isFinite(box.y)).toBe(true);
        expect(Number.isFinite(box.width) && box.width > 0).toBe(true);
        expect(Number.isFinite(box.height) && box.height > 0).toBe(true);
        minX = Math.min(minX, box.x);
        minY = Math.min(minY, box.y);
        maxX = Math.max(maxX, box.x + box.width);
        maxY = Math.max(maxY, box.y + box.height);
      }

      const overlaps = countPairwiseOverlaps(boxes);
      const svgOut = B.svg(laidOut, 'view');

      const metrics: ScaleMetrics = {
        blockCount,
        totalDefinitions: lib.definitions.length,
        totalRelationships: lib.relationships.length,
        overlaps,
        elapsedMs: Math.round(elapsedMs * 100) / 100,
        svgBytes: svgOut.length,
        bounds: {
          minX: Math.round(minX),
          minY: Math.round(minY),
          maxX: Math.round(maxX),
          maxY: Math.round(maxY),
        },
      };
      console.info('[BDD Scale Benchmark]', JSON.stringify(metrics));

      expect(overlaps).toBe(0);
      expect(elapsedMs).toBeLessThan(2000);
      expect(svgOut.startsWith('<svg ')).toBe(true);
      expect(svgOut.endsWith('</svg>')).toBe(true);
      expect(svgOut).not.toContain('NaN');
      expect(svgOut).not.toContain('undefined');

      for (let i = 0; i < blockCount; i++) {
        expect(svgOut).toContain(`data-bdd-block="B${i}"`);
      }
      for (const rel of lib.relationships) {
        expect(svgOut).toContain(`data-bdd-relationship="${rel.id}"`);
      }
    });
  }
});

describe('BDD T01-T06 acceptance bridge (tests/integration/cases.mjs)', () => {
  it('preserves external behavior identities and labels them using the active Process Library', () => {
    const behaviorId = 'sensor-acquire-process';
    const linked = B.editFeature(structuredClone(allFeaturesJson), {
      type: 'update', id: 'Behavior', patch: { behaviorId },
    });
    const restored = B.read(B.write(linked));
    expect(restored.features.find((feature: { id: string }) => feature.id === 'Behavior')).toMatchObject({ behaviorId });
    expect(restored.definitions).toEqual(linked.definitions);
    expect(B.svg(restored, 'view')).toContain(behaviorId);
    expect(B.svg(restored, 'view', new Map([[behaviorId, 'AcquireSensorReading']]))).toContain('AcquireSensorReading');
  });

  it('passes all 10 canonical acceptance scenarios in default Vitest CI', () => {
    const results = runTests(B, M, structuredClone(stationJson)) as Array<{
      name: string;
      pass: boolean;
      error?: string;
    }>;
    expect(results).toHaveLength(10);
    for (const r of results) {
      expect(r.pass, `${r.name}: ${r.error ?? ''}`).toBe(true);
    }
  });
});
