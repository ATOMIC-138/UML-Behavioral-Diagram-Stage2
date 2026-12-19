import { describe, expect, it } from 'vitest';
import stationJson from '../../fixtures/integration/station.json';
import allFeaturesJson from '../../fixtures/integration/all-features.json';
import * as B from '../../src/bdd/integration.mjs';
import { engine } from '../../src/bdd/s/relationship-engine.mjs';
import { readDefinition, writeDefinition, fromSmdTransition, toSmdTransition } from '../../src/shared/interaction/adapters';
import type { InteractionDefinition } from '../../src/shared/interaction/types';
import { prepareProject, readProject, serializeProject } from '../../src/shared/projectDocument';
import type { DiagramWorkspaceHandle } from '../../src/shared/diagramContract';
import { definitionFromDraft, draftFromDefinition } from '../../src/ui/interactionDraft';
import { listDeclaredOperations, listDeclaredSignals } from '../../src/ui/mns/structureContext';

describe('MNS BDD P0/P1 regressions and integration contracts', () => {
  it('round-trips BDD structure reference fields across interaction adapters and draft', () => {
    const def: InteractionDefinition = {
      id: 'i1',
      name: 'Read sample',
      caller: 'Station',
      callee: 'Sensor',
      operation: 'read',
      operationRefId: 'O1',
      receiverTypeId: 'B2',
      receiverRoleId: 'R1',
      signature: 'Sensor.read(in channel: Integer): Sample',
      arguments: ['7'],
      returnValue: 'val',
    };
    const sdRaw = writeDefinition(def, 'sd');
    expect(readDefinition('i1', sdRaw)).toEqual(def);

    const smdTransition = toSmdTransition(def);
    const backFromSmd = fromSmdTransition({ ...smdTransition, label: 'Read sample' }, 'i1');
    expect(backFromSmd.operationRefId).toBe('O1');
    expect(backFromSmd.receiverTypeId).toBe('B2');
    expect(backFromSmd.receiverRoleId).toBe('R1');

    const sigDef: InteractionDefinition = {
      id: 'i2',
      name: 'Reset',
      signalRefId: 'T2',
      receiverTypeId: 'B2',
    };
    const draft = draftFromDefinition(sigDef);
    expect(definitionFromDraft(sigDef, draft, 'sd')).toMatchObject({
      signalRefId: 'T2',
      receiverTypeId: 'B2',
    });
  });

  it('persists optional sharedLibraries in projectDocument while preserving legacy format', () => {
    const stub = (snapshot: Record<string, unknown>): DiagramWorkspaceHandle => ({
      importJsonText: () => {},
      fitToView: () => {},
      exportProjectSnapshot: () => snapshot,
      prepareProjectSnapshot: () => () => {},
    });
    const workspaces = {
      'state-machine': stub({ schemaVersion: '1.1', nodes: [], edges: [] }),
      sequence: stub({ lifelines: [], messages: [] }),
      activity: stub({ nodes: [], edges: [] }),
      'block-definition': stub({ format: 'block-definition-diagram', version: 1, blocks: [], relationships: [] }),
      'interaction-overview': stub({ format: 'interaction-overview-diagram', version: 1, nodes: [], flows: [] }),
      'internal-block': stub({ format: 'internal-block-diagram', version: 1, blockName: 'S', parts: [], ports: [], connectors: [] }),
    };

    const legacyJson = JSON.parse(serializeProject(workspaces, 'state-machine'));
    expect(legacyJson.sharedLibraries).toBeUndefined();

    const station = structuredClone(stationJson);
    const withShared = JSON.parse(serializeProject(workspaces, 'block-definition', { structure: station }));
    expect(withShared.sharedLibraries?.structure?.definitions).toHaveLength(station.definitions.length);

    let restoredStructure: unknown = null;
    const prepared = prepareProject(readProject(withShared), workspaces, (shared) => () => {
      restoredStructure = shared?.structure ?? null;
    });
    prepared.restore();
    expect((restoredStructure as { definitions?: unknown[] })?.definitions).toHaveLength(station.definitions.length);
  });

  it('allows reflexive composition, renders boundary ports, and lays out all-features with zero box overlaps', () => {
    const station = B.read(JSON.stringify(stationJson));
    const ops = listDeclaredOperations(station);
    const sigs = listDeclaredSignals(station);
    expect(ops.some((o) => o.id === 'O1' && o.signature.includes('Sensor.read'))).toBe(true);
    expect(sigs.some((s) => s.id === 'T2' && s.name === 'Reset')).toBe(true);

    const reflexive = B.editRelationship(station, 'view', {
      type: 'add',
      record: {
        id: 'self-comp',
        kind: 'composition',
        source: 'B2',
        target: 'B2',
        targetEnd: { role: 'subSensor' },
      },
    });
    const s = B.projectS(reflexive, 'view');
    const engineApi = engine as unknown as {
      route: (rec: unknown, recs: unknown[], view: unknown) => Array<{ x: number; y: number }>;
    };
    const route = engineApi.route(
      s.records.find((r: { id: string }) => r.id === 'self-comp'),
      s.records,
      s.view,
    );
    expect(route.length).toBeGreaterThanOrEqual(5);
    const svg = B.svg(reflexive, 'view');
    expect(svg).toContain('data-bdd-port="P1"');
    expect(svg).toContain('data-bdd-relationship="self-comp"');

    const allFeatures = B.read(JSON.stringify(allFeaturesJson));
    const allView = B.projectS(allFeatures, 'view');
    const boxes = Object.values(allView.view.boxes) as Array<{ x: number; y: number; width: number; height: number }>;
    let overlaps = 0;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y) {
          overlaps++;
        }
      }
    }
    expect(overlaps).toBe(0);
    const ibd = B.projectIBD(allFeatures, 'IBD1');
    expect(ibd.parts.length).toBe(3);
    expect(Math.abs(ibd.parts[1].x - ibd.parts[0].x)).toBeGreaterThan(220);

    const viewWithBend = B.editRelationship(station, 'view', {
      type: 'link-view',
      id: 'C1',
      patch: { bends: [{ x: 200, y: 200 }], labelOffsets: { 'E1:role': { x: 10, y: -5 } } },
    });
    const cleanSvg = B.svg(viewWithBend, 'view');
    expect(cleanSvg).not.toContain('data-editor-handle');
    expect(cleanSvg).not.toContain('data-bdd-label-key');
    expect(cleanSvg).not.toContain('data-bdd-bend-index');
  });
});
