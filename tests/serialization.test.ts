import { expect, it } from 'vitest';
import { backend as b } from '../src/editor/backend';
import { openExternalGraph } from '../src/editor/session';

it('round-trips an edited diagram through both open commands without rearranging it', () => {
  const doc = b.importExternalGraph({
    nodes: [{ id: 'n', umlKind: 'state', behaviors: { entry: ['start'] } }],
    regions: [
      {
        id: 'r',
        role: 'composite',
        separatorSegments: [
          [
            { x: 1, y: 2 },
            { x: 8, y: 2 },
          ],
        ],
      },
    ],
    edges: [
      {
        id: 'e',
        source: 'n',
        target: 'r',
        triggers: ['go'],
        guard: 'ok',
        effect: 'save',
        sourceText: 'raw',
        labelOffset: { x: -3, y: 7 },
      },
    ],
  });
  doc.nodes[0].x = -12.5;
  doc.regions[0].collapsed = true;
  doc.regions[0].collapsedPosition = { x: 19, y: 47 };
  doc.edges[0].waypoints = [{ x: 5, y: -22 }];
  const saved = b.exportDocument(doc);
  const expected = { ...doc, schemaVersion: '1.1', layoutApplied: true };
  expect(b.loadSavedDocument(saved)).toEqual(expected);
  expect(openExternalGraph(saved)).toMatchObject({ doc: expected, comparison: null });
  expect(doc.layoutApplied).toBe(false);
});

it('reads version 1.0 and upgrades only on save', () => {
  const old = { schemaVersion: '1.0', layoutApplied: true, nodes: [], regions: [], edges: [] };
  expect(b.loadSavedDocument(old)).toEqual(old);
  expect(JSON.parse(b.exportDocument(b.loadSavedDocument(old))).schemaVersion).toBe('1.1');
  expect(() => b.loadSavedDocument({ ...old, schemaVersion: '2.0' })).toThrow(/Unsupported/);
});

it('rejects corrupt stored label coordinates', () => {
  const doc = b.importExternalGraph({ nodes: [{ id: 'n' }], edges: [{ source: 'n', target: 'n' }] });
  doc.edges[0].labelOffset = { x: 0, y: Infinity };
  expect(() => b.loadSavedDocument(b.exportDocument(doc))).toThrow(/labelOffset/);
});

it('retains legacy ID labels without showing IDs for unnamed UML symbols', () => {
  const { nodes } = b.importExternalGraph({
    nodes: [
      { id: 'legacy' },
      { id: 'initial', umlKind: 'pseudostate', pseudostateKind: 'initial' },
      { id: 'final', umlKind: 'final' },
      { id: 'named', umlKind: 'final', label: 'Complete' },
    ],
    edges: [],
  });
  expect(nodes.map((n) => n.label)).toEqual(['legacy', '', '', 'Complete']);
});

it('preserves protocol frame mode and its contract independently from executable transition effect', () => {
  const doc = b.importExternalGraph({
    meta: { name: 'Access protocol', protocol: true },
    nodes: [{ id: 'from' }, { id: 'to' }],
    edges: [{
      id: 'contract', source: 'from', target: 'to', effect: 'writeLog()',
      protocolContract: {
        operation: 'open()', operationRefId: 'op-open',
        precondition: 'isReady', postcondition: 'isOpen',
      },
    }],
  });
  const reopened = b.loadSavedDocument(b.exportDocument(doc));
  expect(reopened.meta).toMatchObject({ name: 'Access protocol', protocol: true });
  expect(reopened.edges[0]).toMatchObject({
    effect: 'writeLog()',
    protocolContract: {
      operation: 'open()', operationRefId: 'op-open',
      precondition: 'isReady', postcondition: 'isOpen',
    },
  });
});

it('round-trips same-named call and signal plus time, change and completion event kinds', () => {
  const events = [
    { kind: 'call' as const, name: 'ready', arguments: ['x'], operationRefId: 'op-ready' },
    { kind: 'signal' as const, name: 'ready', arguments: ['x'], signalRefId: 'sig-ready' },
    { kind: 'after' as const, expression: '5', unit: 's' },
    { kind: 'at' as const, expression: 'deadline', unit: 'UTC' },
    { kind: 'when' as const, expression: 'isReady' },
    { kind: 'completion' as const },
  ];
  const doc = b.importExternalGraph({
    nodes: [{ id: 'from' }, { id: 'to' }],
    edges: [{ id: 'events', source: 'from', target: 'to', triggerEvents: events }],
  });
  const reopened = b.loadSavedDocument(b.exportDocument(doc));
  expect(reopened.edges[0].triggerEvents).toEqual(events);
});

it('keeps connection-point bindings independent for two usages of one submachine definition', () => {
  const doc = b.importExternalGraph({
    nodes: [
      { id: 'use-a', umlKind: 'submachine', submachine: { id: 'Shared', entryPointBindings: { localA: 'entryOne' }, exitPointBindings: { localAOut: 'exitOne' } } },
      { id: 'use-b', umlKind: 'submachine', submachine: { id: 'Shared', entryPointBindings: { localB: 'entryTwo' }, exitPointBindings: { localBOut: 'exitTwo' } } },
    ],
    edges: [],
  });
  const edited = b.updateNodeProperties(doc, 'use-a', {
    submachine: { ...doc.nodes[0].submachine!, entryPointBindings: { localA: 'entryThree' } },
  });
  expect(edited.nodes.find(({ id }) => id === 'use-a')?.submachine?.entryPointBindings).toEqual({ localA: 'entryThree' });
  expect(edited.nodes.find(({ id }) => id === 'use-b')?.submachine?.entryPointBindings).toEqual({ localB: 'entryTwo' });
  const reopened = b.loadSavedDocument(b.exportDocument(edited));
  expect(reopened.nodes.map(({ submachine }) => submachine)).toEqual([
    { id: 'Shared', entryPointBindings: { localA: 'entryThree' }, exitPointBindings: { localAOut: 'exitOne' } },
    { id: 'Shared', entryPointBindings: { localB: 'entryTwo' }, exitPointBindings: { localBOut: 'exitTwo' } },
  ]);
});
