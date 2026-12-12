import { transitionLabelFields } from '../../src/model/transitionLabelFields';
import { describe, expect, it } from 'vitest';
import { behaviorInspection, renameInteraction } from '../../src/editor/behaviorMenuModel';
import { openPreset, presets } from '../../src/editor/presets';
import { backend } from '../../src/editor/backend';
import { openSavedDocument } from '../../src/editor/session';
import type { TransitionEdge } from '../../src/types/graph';

function loadDemo() {
  const preset = presets.find(
    p => p.name === 'group-c-hover-inspection.json'
  )!;
  return openPreset(preset).doc;
}

describe('Group C behavior context menu', () => {
  it('reads the same interaction data as hover inspection', () => {
    const doc = loadDemo();
    const edge = doc.edges.find(
      e => e.interaction?.behavior?.name === 'checkRequest'
    )!;

    expect(edge).toBeDefined();
    expect(behaviorInspection(edge)).toMatchObject({
      name: 'checkRequest',
      behavior: 'validate(request)',
    });
  });

  it('displays all four action fields', () => {
    const edge: TransitionEdge = {
      id: 'test',
      source: 's1',
      target: 's2',
      waypoints: [],
      interaction: {
        condition: { triggers: [] },
        wrapper: { precode: 'prepare()', postcode: 'finish()' },
        behavior: { name: 'checkRequest', signature: 'validate(request)' },
      },
    };

    expect(behaviorInspection(edge)).toMatchObject({
      precode: 'prepare()',
      name: 'checkRequest',
      behavior: 'validate(request)',
      postcode: 'finish()',
    });
  });

  it('renames the interaction without changing other fields', () => {
    const doc = loadDemo();
    const edge = doc.edges.find(
      e => e.interaction?.behavior?.name === 'checkRequest'
    )!;

    const updated = renameInteraction(doc, edge.id, 'New Request');
    const changed = updated.edges.find(e => e.id === edge.id)!;

    expect(changed.interaction).toEqual({
      ...edge.interaction,
      behavior: {
        ...edge.interaction?.behavior,
        name: 'New Request',
      },
    });

    expect(behaviorInspection(changed).name).toBe('New Request');
    expect(edge.interaction?.behavior?.name).toBe('checkRequest');
  });

  it('preserves the renamed interaction after saving and reopening', () => {
    const doc = loadDemo();
    const edge = doc.edges.find(
      e => e.interaction?.behavior?.name === 'checkRequest'
    )!;

    const updated = renameInteraction(doc, edge.id, 'Saved Request');
    const json = backend.exportDocument(updated);
    const reopened = openSavedDocument(json).doc;
    const restored = reopened.edges.find(e => e.id === edge.id)!;

    expect(restored.interaction?.behavior?.name).toBe('Saved Request');
    expect(behaviorInspection(restored).name).toBe('Saved Request');
  });

  it('preserves compatibility with legacy reference definitions', () => {
    const edge: TransitionEdge = {
      id: 'reference-test',
      source: 's1',
      target: 's2',
      waypoints: [],
      ...transitionLabelFields({ augmentedInteraction: {
        behavior: {
          name: 'Check',
          definition: {
            kind: 'reference',
            value: 'ValidateOrder',
          },
        },
      } }),
    };

    expect(behaviorInspection(edge)).toMatchObject({
      name: 'Check',
      behavior: 'ref ValidateOrder',
      referencedProcess: 'ValidateOrder',
    });
  });
});
