/** The sample model in examples/ibd opens, is in canonical form and shows the complete notation. */
import { describe, expect, it } from 'vitest';
import stationLibrary from '../../examples/ibd/station-library.json';
import legacyV1 from '../../examples/ibd/legacy-v1.json';
import * as B from '../../src/bdd/integration.mjs';
import { contextView, toIbdModel } from '../../src/ibd/canonical';
import { generateIbd, sceneCounts } from '../../src/ibd/derived/generate';
import { importV1 } from '../../src/ibd/legacyImport';

describe('IBD sample model', () => {
  const lib: any = B.read(JSON.stringify(stationLibrary));
  const scene = (id: string) => generateIbd(toIbdModel(lib), contextView(lib.ibdContexts.find((c: any) => c.id === id)));

  it('contains the worked example exactly as the task states it', () => {
    expect(sceneCounts(scene('IBD1'))).toEqual({ parts: 3, ports: 4, portDeclarations: 3, connectors: 2, itemFlows: 3 });
  });

  it('contains a view with the remaining notation', () => {
    const s = scene('IBD2');
    expect(s.notes).toHaveLength(1);
    expect(s.parts.some((p) => p.depth === 1)).toBe(true);
    expect(s.parts.some((p) => p.property.boundTo)).toBe(true);
    expect(s.parts.some((p) => p.type?.kind === 'actor')).toBe(true);
    expect(s.connectors.some((c) => c.property)).toBe(true);
    expect(s.connectors.some((c) => c.assemblies.length)).toBe(true);
    expect(s.connectors.some((c) => c.role === 'delegation')).toBe(true);
    expect(s.ports.some((p) => p.symbol)).toBe(true);
  });

  it('the version 1 sample imports', () => {
    expect(importV1(lib, legacyV1).unresolved).toHaveLength(6);
  });
});
