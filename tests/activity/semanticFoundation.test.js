import { describe, expect, it } from 'vitest';
import { checkProcessDocument } from '../../src/conversion/processDocument';
import {
  getActivityOccurrence, readActivitySemantics, updateActivityCondition, writeActivitySemantics,
} from '../../src/activity/semanticDocument';
import { materializeActivitySemantics, projectActivitySemantics } from '../../src/activity/semanticProjection';
import { loadActivityLib } from './loadActivityLib';
import {
  cancellationBindings, cancellationGuard, cancellationSource, secondResultFlow,
} from './fixtures/semanticFoundation';

const uml = loadActivityLib('uml-bridge.js');
const editorModel = loadActivityLib('model.js');

function materialize(source = cancellationSource, options = cancellationBindings, checkOptions) {
  const accepted = checkProcessDocument(source, 'AD', checkOptions);
  expect(accepted.compatible).toBe(true);
  return materializeActivitySemantics(accepted, options, uml.PrettyAD.buildActivityDiagram);
}

function project(document) {
  const input = projectActivitySemantics(document, uml.fromPadModel);
  const prepared = editorModel.prepare(input);
  expect(prepared.mode).toBe('auto');
  expect(prepared.warnings).toEqual([]);
  return prepared.doc;
}

function withCancellationGuard(document) {
  const { source, target } = secondResultFlow;
  const objectFlow = {
    id: secondResultFlow.id, kind: secondResultFlow.kind,
    source: { nodeId: getActivityOccurrence(document, source.usageId).id, pinId: source.pinId },
    target: { nodeId: getActivityOccurrence(document, target.usageId).id, pinId: target.pinId },
  };
  const edge = document.edges.find(edge =>
    edge.kind === 'control' && edge.source.nodeId === objectFlow.source.nodeId && edge.target.nodeId === objectFlow.target.nodeId);
  expect(edge).toBeDefined();
  return {
    ...document,
    conditions: [cancellationGuard],
    edges: [
      ...document.edges.map(flow => flow === edge ? { ...flow, conditionId: cancellationGuard.id } : flow),
      objectFlow,
    ],
  };
}

describe('GHIP Activity semantic foundation', () => {
  it('binds a pin flow to the second explicit occurrence of the same interaction', () => {
    const document = withCancellationGuard(materialize());
    const first = getActivityOccurrence(document, 'usage:first-cancel');
    const second = getActivityOccurrence(document, 'usage:second-cancel');
    expect(first.id).toBe('node:first-cancel');
    expect(second.id).toBe('node:second-cancel');
    expect(first.occurrence.interactionId).toBe(second.occurrence.interactionId);

    const drawing = project(document);
    expect(drawing.nodes.filter(node => node.interaction === 'interaction:cancel')
      .map(node => [node.id, node.usageId, node.label])).toEqual([
      [first.id, 'usage:first-cancel', 'Cancel order'],
      [second.id, 'usage:second-cancel', 'Cancel order'],
    ]);
    const edge = drawing.edges.find(edge => edge.id === secondResultFlow.id);
    expect(edge).toMatchObject({
      kind: 'object', from: second.id, sourcePin: 'pin:second-result',
      to: 'node:check', targetPin: 'pin:check-input',
    });
    expect(drawing.edges.some(edge => edge.kind === 'object' && edge.from === first.id)).toBe(false);
    const svg = uml.exportSVG(editorModel.toDrawing(drawing), 'Duplicate usage');
    expect(svg).toContain('data-edge="flow:second-result" data-kind="object" data-source="node:second-cancel"');
    expect(svg).toContain('data-pin="pin:second-result"');
  });

  it('preserves existing occurrence, node, pin and surviving edge IDs through a local edit, insertion and rename', () => {
    const original = withCancellationGuard(materialize());
    const initial = original.nodes.find(node => node.kind === 'initial');
    const oldEntry = original.edges.find(edge => edge.source.nodeId === initial.id);
    const originalDrawing = project(original);
    const edited = {
      ...original,
      interactions: [
        ...original.interactions.map(definition => definition.id === 'interaction:cancel'
          ? { ...definition, name: 'Cancel request' } : definition),
        { id: 'interaction:prepare', name: 'Prepare' },
      ],
      nodes: [
        { id: 'node:prepare', kind: 'action', occurrence: { usageId: 'usage:prepare', interactionId: 'interaction:prepare' } },
        ...original.nodes.map(node => node.occurrence?.usageId === 'usage:second-cancel'
          ? { ...node, occurrence: { ...node.occurrence, local: { label: 'Retry cancellation' } } } : node),
      ],
      edges: [
        { id: 'flow:entry-prepare', kind: 'control', source: { nodeId: initial.id }, target: { nodeId: 'node:prepare' } },
        { id: 'flow:prepare-cancel', kind: 'control', source: { nodeId: 'node:prepare' }, target: oldEntry.target },
        ...original.edges.filter(edge => edge.id !== oldEntry.id),
      ],
    };
    const localOnly = { ...original, nodes: edited.nodes.slice(1) };
    const localDrawing = project(localOnly);
    expect(localDrawing.nodes.find(node => node.id === 'node:first-cancel').label).toBe('Cancel order');
    expect(localDrawing.nodes.find(node => node.id === 'node:second-cancel').label).toBe('Retry cancellation');
    expect(originalDrawing.nodes.find(node => node.id === 'node:second-cancel').label).toBe('Cancel order');

    const reopened = readActivitySemantics(writeActivitySemantics(edited));
    const fresh = project(reopened);
    expect(fresh.nodes.find(node => node.id === 'node:first-cancel')).toMatchObject({
      usageId: 'usage:first-cancel', label: 'Cancel request', pins: [{ id: 'pin:first-result' }],
    });
    expect(fresh.nodes.find(node => node.id === 'node:second-cancel')).toMatchObject({
      usageId: 'usage:second-cancel', label: 'Retry cancellation', pins: [{ id: 'pin:second-result' }],
    });
    expect(fresh.nodes.find(node => node.id === 'node:check')).toMatchObject({ usageId: 'usage:check' });
    expect(fresh.edges.find(edge => edge.id === 'flow:prepare-cancel')).toMatchObject({
      from: 'node:prepare', to: 'node:first-cancel',
    });
    expect(original.edges.filter(edge => edge.id !== oldEntry.id)
      .every(edge => fresh.edges.some(next => next.id === edge.id))).toBe(true);
    expect(fresh.edges.find(edge => edge.id === secondResultFlow.id).sourcePin).toBe('pin:second-result');
  });

  it('saves the edited condition and freshly projects the changed guard through the bridge and SVG renderer', () => {
    const document = withCancellationGuard(materialize());
    const before = project(document);
    const guard = before.edges.find(edge => edge.conditionId === cancellationGuard.id);
    expect(guard).toMatchObject({ from: 'node:second-cancel', label: '[cancel confirmed]' });
    const updated = updateActivityCondition(document, cancellationGuard.id, 'retry requested');
    expect(document.conditions[0].expression).toBe('cancel confirmed');
    const json = writeActivitySemantics(updated);
    expect(json).not.toMatch(/"(?:x|y|width|height|waypoints|sourcePort|targetPort|meta)"\s*:/);
    const reopened = readActivitySemantics(json);
    expect(reopened.conditions).toEqual([{ id: cancellationGuard.id, expression: 'retry requested' }]);
    const input = projectActivitySemantics(reopened, uml.fromPadModel);
    expect(input.nodes.every(node => !('x' in node) && !('y' in node))).toBe(true);
    const after = project(reopened);
    expect(after.edges.find(edge => edge.id === guard.id)).toMatchObject({
      label: '[retry requested]', conditionId: cancellationGuard.id,
      from: 'node:second-cancel', to: 'node:check',
    });
    const svg = uml.exportSVG(editorModel.toDrawing(after), 'Fresh guard');
    expect(svg).toContain('[retry requested]');
    expect(svg).not.toContain('[cancel confirmed]');
    expect(svg).toContain(`data-edge="${guard.id}"`);
  });

  it('materializes legacy IDs once and preserves them on repeated projection', () => {
    const original = materialize(cancellationSource, {});
    const occurrences = original.nodes.filter(node => node.kind === 'action');
    expect(new Set(occurrences.map(node => node.occurrence.usageId)).size).toBe(3);
    expect(occurrences[0].occurrence.interactionId).toBe(occurrences[1].occurrence.interactionId);
    expect(original.interactions).toHaveLength(2);
    const persisted = readActivitySemantics(writeActivitySemantics(original));
    const first = project(original);
    const next = project(persisted);
    expect(persisted.processId).toBe(original.processId);
    expect(next.nodes.map(node => [node.id, node.usageId])).toEqual(first.nodes.map(node => [node.id, node.usageId]));
    expect(next.edges.map(edge => edge.id)).toEqual(first.edges.map(edge => edge.id));
  });

  it('uses revised source offsets only to locate explicit IDs in a named equation with a prepended action', () => {
    const header = 'Main = ';
    const prefix = 'iPrepare . ';
    const original = materialize();
    const imported = materialize(header + prefix + cancellationSource, {
      ...cancellationBindings,
      interactions: [...cancellationBindings.interactions, { id: 'interaction:prepare', name: 'Prepare' }],
      provisionalUsages: [
        {
          sourceOffset: header.length, symbol: 'iPrepare', usageId: 'usage:prepare',
          interactionId: 'interaction:prepare', nodeId: 'node:prepare',
        },
        ...cancellationBindings.provisionalUsages.map(binding => ({
          ...binding, sourceOffset: header.length + prefix.length + binding.sourceOffset,
        })),
      ],
    });
    for (const { usageId } of cancellationBindings.provisionalUsages) {
      expect(getActivityOccurrence(imported, usageId)).toEqual(getActivityOccurrence(original, usageId));
    }
    const drawing = project(imported);
    expect(drawing.edges.some(edge => edge.from === 'node:prepare' && edge.to === 'node:first-cancel')).toBe(true);
  });

  it('projects a checked compound sequence and keeps a stable target on a process call', () => {
    const source = 'Main = (iStart . C) . (ref Recover >> iFinish)\nRecover = iRecover . C';
    const document = materialize(source, {
      provisionalProcessReferences: { Recover: { processId: 'process:recover', label: 'Recover order' } },
    });
    const drawing = project(readActivitySemantics(writeActivitySemantics(document)));
    const call = drawing.nodes.find(node => node.type === 'call');
    expect(call).toMatchObject({ label: 'Recover order', ref: 'process:recover' });
    expect(drawing.edges.some(edge => edge.to === call.id &&
      drawing.nodes.find(node => node.id === edge.from).label === 'iStart')).toBe(true);
    expect(drawing.edges.some(edge => edge.from === call.id &&
      drawing.nodes.find(node => node.id === edge.to).label === 'iFinish')).toBe(true);
    expect(uml.exportSVG(editorModel.toDrawing(drawing), 'Process call')).toContain('data-rake="true"');
  });

  it('rejects missing or ambiguous explicit bindings instead of choosing the first occurrence', () => {
    const [first, second, check] = cancellationBindings.provisionalUsages;
    const accepted = checkProcessDocument(cancellationSource, 'AD');
    const importWith = provisionalUsages => materializeActivitySemantics(
      accepted, { ...cancellationBindings, provisionalUsages }, uml.PrettyAD.buildActivityDiagram,
    );
    expect(() => importWith([first, check])).toThrow(/usage binding.*10/);
    expect(() => importWith([first, { ...second, usageId: first.usageId }, check])).toThrow(/Duplicate usage ID/);
    expect(() => importWith([first, { ...second, symbol: 'iOther' }, check])).toThrow(/usage binding.*10/);
    expect(() => importWith([first, second, check, { ...check, sourceOffset: 90 }])).toThrow(/Unused Activity usage binding/);
  });

  it('rejects incompatible input and reports a supported-parser extension outside the slice', () => {
    const incompatible = checkProcessDocument('iStart seq iFinish', 'AD');
    expect(incompatible.compatible).toBe(false);
    expect(() => materializeActivitySemantics(incompatible, {}, uml.PrettyAD.buildActivityDiagram))
      .toThrow(/compatible Activity ProcessCheck/);
    const expansion = checkProcessDocument('([expansion[parallel,"orders"]]: iWork . C)', 'AD');
    expect(expansion.compatible).toBe(true);
    expect(() => materializeActivitySemantics(expansion, {}, uml.PrettyAD.buildActivityDiagram))
      .toThrow(/cannot project accepted Activity construct "region"/);
    const call = checkProcessDocument('ref Recover', 'AD', { definitions: { Recover: { kind: 'AD', source: 'iRecover . C' } } });
    expect(call.compatible).toBe(true);
    expect(() => materializeActivitySemantics(call, {}, uml.PrettyAD.buildActivityDiagram))
      .toThrow(/needs an explicit process ID/);
  });

  it('rejects unsupported persisted versions, dangling conditions and pins on the wrong owner', () => {
    const doc = withCancellationGuard(materialize());
    expect(() => readActivitySemantics(JSON.stringify({ ...doc, version: 99 }))).toThrow(/format or version/);
    expect(() => readActivitySemantics(JSON.stringify({ ...doc, conditions: [] }))).toThrow(/condition reference/);
    const edges = doc.edges.map(edge => edge.id === secondResultFlow.id
      ? { ...edge, source: { ...edge.source, pinId: 'pin:first-result' } } : edge);
    expect(() => project({ ...doc, edges })).toThrow(/pin endpoint/);
  });
});
