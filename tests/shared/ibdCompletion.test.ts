/**
 * IBD final task (Groups Q / T / L): the inventory rows and acceptance tests that ibdShared.test.ts
 * does not cover. Numbers in names refer to the inventory in docs/ibd/README.md.
 */
import { describe, expect, it } from 'vitest';
import * as B from '../../src/bdd/integration.mjs';
import stationFixture from '../../fixtures/integration/station.json';
import {
  addConnector, addItemFlow, addPort, addProperty, contextView, createView, reconnectEnd, removeConnector, removeRole,
  renameDeclaration, saveView, setDefaultValue, setMultiplicity, setPortKind, toIbdModel, updateConnector, updateFeature, updateItemFlow,
} from '../../src/ibd/canonical';
import {
  acceptProposal, addBoundReference, addConnectorProperty, addNote, associationEnds, bindablePaths, proposalsOn, rebindReference,
  redefineValue, removeNote, setPropertySpecificType, specializeProperty, updateNote,
} from '../../src/ibd/declarations';
import { dragBend, moveLabel, movePart, resizePart, setCompartment, setExpanded } from '../../src/ibd/derived/edits';
import { generateIbd, sceneCounts } from '../../src/ibd/derived/generate';
import { exportIbdSvg } from '../../src/ibd/derived/IbdSceneDrawing';
import { effectiveFeatures, impactOf, port, usagesOf } from '../../src/ibd/derived/queries';
import { withoutGeometry } from '../../src/ibd/derived/view';
import { bindLegacyType, importV1, missingPorts, unresolvedTypes } from '../../src/ibd/legacyImport';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lib = Record<string, any>;
const fresh = (): Lib => JSON.parse(JSON.stringify(stationFixture));
const context = (lib: Lib, id = 'IBD1') => lib.ibdContexts.find((c: any) => c.id === id);
const view = (lib: Lib, id = 'IBD1') => contextView(context(lib, id));
const scene = (lib: Lib, id = 'IBD1') => generateIbd(toIbdModel(lib), view(lib, id));
const reopen = (lib: Lib): Lib => B.read(B.write(lib));
const define = (lib: Lib, id: string, kind: string, name: string, extra = {}): Lib =>
  B.transact(lib, [{ op: 'create', collection: 'definitions', id, record: { id, kind, name, ...extra } }]);
const partLabel = (lib: Lib, key: string) => scene(lib).parts.find((p) => p.key === key)!.label;

describe('context, properties and hierarchy', () => {
  it('unnamed role: shows ": Type", keeps its own ID and connections, and can be named again', () => {
    const lib = reopen(renameDeclaration(fresh(), 'R1', ''));
    expect(partLabel(lib, 'R1')).toBe(': Sensor');
    expect(scene(lib).connectors[0].ends[0].key).toBe('R1/P1');
    expect(partLabel(renameDeclaration(lib, 'R1', 'left'), 'R1')).toBe('left : Sensor');
    expect(() => renameDeclaration(lib, 'P1', ' ')).toThrow('A name is required');
  });

  it('reference property: dashed outline, distinct from an owned part', () => {
    const made = addProperty(fresh(), 'B1', 'reference', 'backup', 'B2');
    const svg = exportIbdSvg(scene(made.lib));
    expect(svg.match(/ibd-dashed"/g)).toHaveLength(1);
    expect(made.lib.relationships.some((r: any) => r.ends?.some((e: any) => e.propertyId === made.id))).toBe(false);
  });

  it('value property: an edited default is the one the BDD shows; clearing it removes it', () => {
    const lib = setDefaultValue(fresh(), 'F1', '50');
    expect(B.featureLines(lib, 'B2', 'view').join('\n')).toContain('sampleRate: Frequency[1..1] = 50');
    const v = setCompartment(view(lib), 'R1', 'values', true);
    expect(generateIbd(toIbdModel(lib), v).parts[0].compartments[0].lines).toEqual(['sampleRate : Frequency = 50 [Hz]']);
    expect(toIbdModel(setDefaultValue(lib, 'F1', '')).properties.find((p) => p.id === 'F1')!.defaultValue).toBeUndefined();
  });

  it('value property: shows an enumeration literal default set in the BDD', () => {
    let lib = define(fresh(), 'EN1', 'enumeration', 'Mode');
    lib = B.transact(lib, [
      { op: 'create', collection: 'features', id: 'L1', record: { id: 'L1', ownerId: 'EN1', kind: 'literal', name: 'Fast' } },
      { op: 'create', collection: 'features', id: 'F9', record: { id: 'F9', ownerId: 'B1', kind: 'value', name: 'mode', typeId: 'EN1', lower: 1, upper: 1, defaultLiteralId: 'L1' } },
    ]);
    expect(partLabel(lib, 'F9')).toBe('mode : Mode = Fast');
  });

  it.each([[0, 1, '[0..1]'], [2, 2, '[2]'], [1, '*', '[1..*]'], [0, 4, '[0..4]']] as const)('multiplicity %s..%s stays one declaration', (lower, upper, text) => {
    const lib = reopen(setMultiplicity(fresh(), 'R1', { lower, upper }));
    const s = scene(lib);
    expect(s.parts.filter((p) => p.property.id === 'R1').map((p) => p.multiplicity)).toEqual([text]);
  });

  it('inherited features: a redefining property replaces the inherited one, in either stored spelling', () => {
    for (const spelling of [{ redefinesId: 'F1' }, { redefinedIds: ['F1'] }]) {
      const lib = B.transact(fresh(), [{ op: 'create', collection: 'features', id: 'F2', record: { id: 'F2', ownerId: 'B4', kind: 'value', name: 'sampleRate', typeId: 'V1', lower: 1, upper: 1, defaultValue: '9', ...spelling } }]);
      const s = generateIbd(toIbdModel(updateFeature(lib, 'R1', { typeId: 'B4' })), setCompartment(view(lib), 'R1', 'values', true));
      expect(s.parts.find((p) => p.key === 'R1')!.compartments[0].lines).toEqual(['sampleRate : Frequency = 9 [Hz]']);
    }
  });

  it('property-specific type: a local specialization with a redefined value leaves other uses of the base alone', () => {
    let lib = setDefaultValue(fresh(), 'F1', '10');
    const made = specializeProperty(lib, 'R1', 'FastSensor');
    lib = reopen(redefineValue(made.lib, 'R1', 'F1', '100'));
    const s = generateIbd(toIbdModel(lib), setCompartment(setCompartment(view(lib), 'R1', 'values', true), 'R2', 'values', true));
    const [left, right] = s.parts;
    expect(left.label).toBe('left : [Sensor]');
    expect(left.compartments[0].lines).toEqual(['sampleRate : Frequency = 100 [Hz]']);
    expect(right.label).toBe('right : Sensor');
    expect(right.compartments[0].lines).toEqual(['sampleRate : Frequency = 10 [Hz]']);
    // The inherited port keeps its declaration, so the connector still resolves.
    expect(s.connectors[0].ends.map((e) => [e.key, e.exact])).toEqual([['R1/P1', true], ['R3/P2', true]]);
    expect(partLabel(setPropertySpecificType(lib, 'R1', null), 'R1')).toBe('left : Sensor');
  });

  it('bound reference: drawn with its path and multiplicity, follows renames, can be rebound', () => {
    let lib = addProperty(fresh(), 'B2', 'part', 'adc', 'B3').lib;
    const adc = lib.features.at(-1).id;
    expect(bindablePaths(lib, 'B1')).toContainEqual(['R1', adc]);
    const made = addBoundReference(lib, 'B1', 'mainAdc', ['R1', adc], { lower: 0, upper: 2 });
    lib = reopen(made.lib);
    expect(partLabel(lib, made.id)).toBe('mainAdc : Controller = left.adc [0..2]');
    expect(partLabel(renameDeclaration(lib, 'R1', 'west'), made.id)).toBe('mainAdc : Controller = west.adc [0..2]');
    expect(partLabel(rebindReference(lib, made.id, ['R2']), made.id)).toBe('mainAdc : Sensor = right [0..2]');
    // Removing the role it is bound through is announced, then removes it too.
    expect(impactOf(toIbdModel(lib), ['R1']).removed.map((r) => r.id)).toContain(made.id);
    expect(removeRole(lib, 'R1').features.some((f: any) => f.id === made.id)).toBe(false);
  });

  it('actor part: the library accepts actors; the role is drawn with actor notation', () => {
    const lib = reopen(addProperty(define(fresh(), 'AC1', 'actor', 'Operator'), 'B1', 'part', 'user', 'AC1').lib);
    const s = scene(lib);
    expect(s.parts.at(-1)!.label).toBe('«actor» user : Operator');
    expect(exportIbdSvg(s)).toContain('class="ibd-actor');
  });

  it('compartments: parts, references, constraints and linked behaviors are shown selectively', () => {
    let lib = addProperty(fresh(), 'B2', 'part', 'adc', 'B3').lib;
    lib = addProperty(lib, 'B2', 'reference', 'peer', 'B2').lib;
    lib = B.editFeature(lib, { type: 'create', record: { id: 'C9', ownerId: 'B2', kind: 'constraint', name: 'limit', expression: 'sampleRate < 1000' } });
    lib = B.editFeature(lib, { type: 'create', record: { id: 'BH', ownerId: 'B2', kind: 'behavior', name: 'Sampling', behaviorId: 'B2', behaviorRole: 'classifier' } });
    let v = view(lib);
    for (const kind of ['parts', 'references', 'constraints', 'behaviors'] as const) v = setCompartment(v, 'R1', kind, true);
    const s = generateIbd(toIbdModel(lib), v);
    expect(s.parts[0].compartments).toEqual([
      { title: 'parts', lines: ['adc : Controller'] },
      { title: 'references', lines: ['peer : Sensor'] },
      { title: 'constraints', lines: ['{limit: sampleRate < 1000}'] },
      { title: 'behaviors', lines: ['«classifierBehavior» Sampling'] },
    ]);
    expect(s.parts[1].compartments).toEqual([]);
  });

  it('twenty declared operations stay in the library and out of the part box', () => {
    let lib = fresh();
    for (let i = 0; i < 17; i++) lib = B.editFeature(lib, { type: 'create', record: { id: `OP${i}`, ownerId: 'B2', kind: 'operation', name: `op${i}` } });
    expect(toIbdModel(lib).operations.filter((o) => o.ownerId === 'B2')).toHaveLength(20);
    expect(scene(lib).parts[0].compartments).toEqual([]);
  });
});

describe('ports, interfaces and flow properties', () => {
  it('conjugation can be switched on and off; the shared interface never changes', () => {
    const lib = fresh();
    const plain = updateFeature(lib, 'P2', { conjugated: undefined });
    expect(scene(plain).ports.find((p) => p.key === 'R3/P2')!.label).toBe('«proxy» leftIn : SampleLink');
    expect(scene(updateFeature(plain, 'P2', { conjugated: true })).ports.find((p) => p.key === 'R3/P2')!.label).toBe('«proxy» leftIn : ~SampleLink');
    expect(plain.features.filter((f: any) => f.ownerId === 'I1')).toEqual(lib.features.filter((f: any) => f.ownerId === 'I1'));
  });

  it('port multiplicity is independent of the part multiplicity', () => {
    const lib = setMultiplicity(fresh(), 'P1', { lower: 0, upper: '*' });
    const s = scene(lib);
    expect(s.ports.find((p) => p.key === 'R1/P1')!.label).toBe('«proxy» data : SampleLink [0..*]');
    expect(s.parts[0].multiplicity).toBe('');
  });

  it('nested ports expand on the parent port and keep the full chain of IDs when collapsed', () => {
    let lib = addPort(fresh(), 'I1', 'clock', 'I1').lib;
    const clock = lib.features.at(-1).id;
    lib = addConnector(lib, 'B1', ['R1', 'P1', clock], ['R2'], 'IBD1').lib;
    const wire = (s: ReturnType<typeof scene>) => s.connectors.at(-1)!.ends[0];
    expect(wire(scene(lib))).toMatchObject({ key: 'R1/P1', exact: false, path: ['R1', 'P1', clock] });
    const open = generateIbd(toIbdModel(lib), setExpanded(view(lib), 'R1/P1', true));
    expect(wire(open)).toMatchObject({ key: `R1/P1/${clock}`, exact: true, path: ['R1', 'P1', clock] });
  });

  it('port compartments enlarge one occurrence, with effective directions; connectors attach to its edge', () => {
    const lib = fresh();
    let v = setCompartment(view(lib), 'R3/P2', 'flows', true);
    v = setCompartment(v, 'R3/P2', 'operations', true);
    const saved = reopen(saveView(lib, v));
    const s = scene(saved);
    const enlarged = s.ports.find((p) => p.key === 'R3/P2')!;
    expect(enlarged.compartments[0]).toEqual({ title: 'flow properties', lines: ['in reading : Sample', 'out reset : Reset'] });
    expect(enlarged.symbol!.width).toBeGreaterThan(80);
    expect(s.connectors[0].points.at(-1)).toEqual(enlarged.attach);
    expect(s.ports.filter((p) => p.symbol)).toHaveLength(1);
    expect(exportIbdSvg(s)).toContain('in reading : Sample');
  });

  it('full port: its type\'s values and internal structure can be shown on the port', () => {
    let lib = define(fresh(), 'B9', 'block', 'Plug');
    lib = addProperty(lib, 'B9', 'value', 'pins', 'Integer').lib;
    lib = addProperty(lib, 'B9', 'part', 'shell', 'B3').lib;
    lib = setPortKind(addPort(lib, 'B2', 'plug', 'B9').lib, lib.features.length ? 'P4' : '', 'full');
    const v = setCompartment(setCompartment(view(lib), 'R1/P4', 'values', true), 'R1/P4', 'parts', true);
    const p = generateIbd(toIbdModel(lib), v).ports.find((x) => x.key === 'R1/P4')!;
    expect(p.label).toBe('«full» plug : Plug');
    expect(p.compartments.map((c) => c.lines)).toEqual([['pins : Integer'], ['shell : Controller']]);
  });

  it('directed features: provided, required and combined; a conjugated port swaps the first two', () => {
    let lib = fresh();
    for (const [id, d] of [['D1', 'provided'], ['D2', 'required'], ['D3', 'combined']]) {
      lib = B.editFeature(lib, { type: 'create', record: { id, ownerId: 'I1', kind: 'operation', name: id, featureDirection: d } });
    }
    lib = B.editFeature(lib, { type: 'create', record: { id: 'D4', ownerId: 'I1', kind: 'reception', name: 'onReset', signalId: 'T2', featureDirection: 'provided' } });
    const model = toIbdModel(lib);
    const directions = (id: string) => effectiveFeatures(model, port(model, id)!).map((f) => f.direction);
    expect(directions('P1')).toEqual(['provided', 'required', 'providedRequired', 'provided']);
    expect(directions('P2')).toEqual(['required', 'provided', 'providedRequired', 'required']);
  });

  it('assembly: a provided / required pair is one ball-and-socket on the connector, kept after moving the ports', () => {
    let lib = define(fresh(), 'IF9', 'interface', 'Calibrate');
    lib = updateFeature(updateFeature(lib, 'P1', { providedInterfaceIds: ['IF9'] }), 'P2', { requiredInterfaceIds: ['IF9'] });
    const check = (l: Lib) => {
      const s = scene(l);
      expect(s.connectors.map((c) => c.assemblies.map((a) => a.name))).toEqual([['Calibrate'], []]);
      expect(s.ports.find((p) => p.key === 'R1/P1')!.assembled).toEqual(['Calibrate']);
      // right.data provides it too, but its peer requires nothing: the ball stays at the port.
      expect(s.ports.find((p) => p.key === 'R2/P1')!.assembled).toEqual([]);
      expect(exportIbdSvg(s).match(/class="ibd-assembly"/g)).toHaveLength(1);
    };
    check(lib);
    check(B.editPortSide(lib, 'IBD1', 'port:["R1",["P1"]]', 'left'));
    // Clearing the last required interface really removes it.
    expect(scene(updateFeature(lib, 'P2', { requiredInterfaceIds: undefined })).connectors[0].assemblies).toEqual([]);
  });
});

describe('connectors, ends and conveyed items', () => {
  it('tells delegation from assembly by the declared ends', () => {
    let lib = addPort(fresh(), 'B1', 'power', 'I1').lib;
    lib = addConnector(lib, 'B1', [lib.features.at(-1).id], ['R1', 'P1'], 'IBD1').lib;
    expect(scene(lib).connectors.map((c) => c.role)).toEqual(['assembly', 'assembly', 'delegation']);
  });

  it('two connectors may join the same ends; each keeps its ID', () => {
    const made = addConnector(fresh(), 'B1', ['R1', 'P1'], ['R3', 'P2'], 'IBD1');
    expect(scene(reopen(made.lib)).connectors.map((c) => c.connector.id)).toEqual(['IBD1::wire1', 'IBD1::wire2', made.id]);
  });

  function typed() {
    let lib = define(fresh(), 'AB1', 'associationBlock', 'Cable');
    lib = B.transact(lib, [{ op: 'create', collection: 'relationships', id: 'AS1', record: { id: 'AS1', kind: 'association', name: 'Link', sourceId: 'B2', targetId: 'B3', associationBlockId: 'AB1', ends: [{ id: 'AE1', typeId: 'B2', role: 'sender' }, { id: 'AE2', typeId: 'B3', role: 'receiver' }] } }]);
    return updateConnector(lib, 'IBD1::wire1', (c) => ({ ...c, name: 'c1', typeId: 'AB1' }));
  }

  it('connector ends bind association ends; role, multiplicity and binding are kept per end', () => {
    let lib = typed();
    expect(associationEnds(lib, 'AB1').map((e) => e.name)).toEqual(['sender', 'receiver']);
    lib = updateConnector(lib, 'IBD1::wire1', (c) => ({ ...c, source: { ...c.source, associationEndId: 'AE1' }, target: { ...c.target, multiplicity: { lower: 0, upper: 1 } } }));
    const c = scene(reopen(lib)).connectors[0];
    expect(c.label).toBe('c1 : Cable');
    expect(c.endLabels.map((l) => l.text)).toEqual(['sender', '[0..1]']);
    expect(context(reconnectEnd(lib, 'IBD1::wire1', 0, ['R2', 'P1'])).connectors[0].source).toEqual({ roleId: 'R2', portPath: ['P1'], associationEndId: 'AE1' });
  });

  it('connector property: drawn beside its connector, removed with it, and refused on an untyped connector', () => {
    expect(() => addConnectorProperty(fresh(), 'IBD1::wire1', 'x')).toThrow('association block');
    const lib = reopen(addConnectorProperty(typed(), 'IBD1::wire1', 'cable1'));
    const c = scene(lib).connectors[0];
    expect(c.property!.label).toBe('cable1 : Cable');
    expect(impactOf(toIbdModel(lib), ['IBD1::wire1']).removed.map((r) => r.name)).toContain('connector property cable1');
    for (const next of [removeConnector(lib, 'IBD1::wire1'), removeRole(lib, 'R1')]) {
      expect(next.features.some((f: any) => f.kind === 'connectorProperty')).toBe(false);
      expect(context(next).connectors.map((x: any) => x.id)).toEqual(['wire2']);
    }
  });

  it('binding connector and declared direction are independent of item flows; click order declares nothing', () => {
    let lib = addItemFlow(fresh(), 'IBD1::wire1', 1, ['T2']);
    expect(scene(lib).connectors[0].connector.directed).toBeUndefined();
    lib = updateConnector(lib, 'IBD1::wire1', (c) => ({ ...c, kind: 'binding' }));
    const c = scene(reopen(lib)).connectors[0];
    expect(c.label).toBe('«equal»');
    expect(c.flows).toHaveLength(1);
  });

  it('item property with several conveyed classifiers; opposite flows share one connector', () => {
    let lib = addItemFlow(addItemFlow(fresh(), 'IBD1::wire1', 0, ['T1']), 'IBD1::wire1', 1, ['T2']);
    lib = reopen(updateItemFlow(lib, 'IBD1::wire1~flow1', { conveyedIds: ['T1', 'V1'], itemProperty: { name: 'packet', typeId: 'T1' } }));
    const { flows } = scene(lib).connectors[0];
    expect(flows.map((f) => f.label)).toEqual(['packet : Sample (Sample, Frequency)', 'Reset']);
    expect(Math.abs(flows[0].angle - flows[1].angle)).toBe(180);
    expect(flows[0].labelAt).not.toEqual(flows[1].labelAt);
    expect(sceneCounts(scene(lib)).connectors).toBe(2);
  });

  it('notes and constraints stay attached when parts move, collapse or connectors are rerouted; removal only detaches them', () => {
    let lib = fresh();
    const a = addNote(lib, 'IBD1', 'max 5 m', 'constraint', ['IBD1::wire1', 'R1/P1']);
    lib = reopen(a.lib);
    const anchors = (l: Lib) => scene(l).notes[0].anchors;
    const port1 = (l: Lib) => scene(l).ports.find((p) => p.key === 'R1/P1')!.point;
    expect(anchors(lib)[1]).toEqual(port1(lib));
    const moved = saveView(lib, movePart(view(lib), scene(lib), 'R1', { x: 100, y: 700 }));
    expect(anchors(moved)[1]).toEqual(port1(moved));
    expect(anchors(moved)[0]).not.toEqual(anchors(lib)[0]);
    const gone = removeRole(lib, 'R1');
    expect(context(gone).notes).toEqual([{ id: 'note1', body: 'max 5 m', kind: 'constraint', annotated: [] }]);
    expect(context(updateNote(lib, a.id, { body: 'max 3 m' })).notes[0].body).toBe('max 3 m');
    expect(context(removeNote(lib, a.id)).notes).toEqual([]);
  });
});

describe('layout editing', () => {
  it('an undirected link never pushes a part into the column of the part it feeds', () => {
    let lib = addItemFlow(fresh(), 'IBD1::wire1', 0, ['T1']);
    const user = addProperty(lib, 'B1', 'reference', 'user', 'B4');
    lib = addConnector(user.lib, 'B1', [user.id], ['R1'], 'IBD1').lib;
    const x = (key: string) => scene(lib).parts.find((p) => p.key === key)!.box.x;
    expect(x(user.id)).toBeLessThan(x('R1'));
    expect(x('R1')).toBeLessThan(x('R3'));
  });


  it('resizing keeps the top-left corner and the contents fit; labels and bends survive save and refresh', () => {
    let lib = addItemFlow(updateConnector(fresh(), 'IBD1::wire1', (c) => ({ ...c, name: 'k' })), 'IBD1::wire1', 0, ['T1']);
    const s = scene(lib);
    const before = s.parts[0].box;
    let v = resizePart(view(lib), s, 'R1', 400, 220);
    v = moveLabel(v, '#IBD1::wire1', 30, -40);
    const from = { x: (s.connectors[1].points[1].x + s.connectors[1].points[0].x) / 2, y: s.connectors[1].points[0].y };
    v = dragBend(v, s, '#IBD1::wire2', from, { x: from.x, y: from.y + 90 });
    lib = reopen(saveView(lib, v));
    const after = scene(lib);
    expect(after.parts[0].box).toMatchObject({ x: expect.closeTo(before.x), y: expect.closeTo(before.y), width: 400, height: 220 });
    expect(after.connectors[1].points).toContainEqual({ x: from.x, y: from.y + 90 });
    // Refresh after a library edit keeps every manual adjustment.
    const refreshed = scene(addPort(lib, 'B3', 'extra', 'I1').lib);
    expect(refreshed.parts[0].box).toEqual(after.parts[0].box);
    expect(resizePart(view(lib), after, 'R1', 1, 1).layout.R1.width).toBe(20);
    expect(generateIbd(toIbdModel(lib), resizePart(view(lib), after, 'R1', 1, 1)).parts[0].box.width).toBeGreaterThanOrEqual(150);
  });
});

describe('acceptance: behavior links', () => {
  const source = (interactionId: string) => ({ workspace: 'sequence', interactionId, arguments: ['1'] });
  it('two call sites bound to different roles of one type trace to their declarations; removing one keeps the structure', () => {
    let lib = fresh();
    lib = B.removeInteractionBinding(lib, 'USE1');
    lib = B.bindInteraction(lib, source('i1'), { id: 'CALL1', receiverTypeId: 'B2', roleId: 'R1', operationId: 'O1' });
    lib = B.bindInteraction(lib, source('i2'), { id: 'CALL2', receiverTypeId: 'B2', roleId: 'R2', operationId: 'O1' });
    const model = toIbdModel(lib);
    expect(usagesOf(model, 'R1').map((u) => [u.interactionId, u.rolePath, u.operationId])).toEqual([['i1', ['R1'], 'O1']]);
    expect(usagesOf(model, 'R2').map((u) => u.interactionId)).toEqual(['i2']);
    expect(usagesOf(model, 'O1')).toHaveLength(2);
    const next = B.removeInteractionBinding(lib, 'CALL1');
    expect(next.features).toEqual(lib.features);
    expect(next.ibdContexts).toEqual(lib.ibdContexts);
    expect(scene(next).parts.map((p) => p.usageCount)).toEqual([0, 1, 0]);
  });

  it('a proposed operation is listed apart from declarations and becomes one only when accepted', () => {
    const lib = B.proposeOperation(fresh(), source('i3'), { id: 'PR1', ownerId: 'B2', name: 'calibrate' });
    expect(toIbdModel(lib).operations.some((o) => o.id === 'PR1')).toBe(false);
    expect(proposalsOn(lib, 'B2').map((f) => f.name)).toEqual(['calibrate']);
    const accepted = acceptProposal(lib, 'PR1');
    expect(toIbdModel(accepted).operations.some((o) => o.id === 'PR1')).toBe(true);
    expect(accepted.features.find((f: any) => f.id === 'PR1').sourceIds).toHaveLength(1);
  });
});

describe('acceptance: persistence of an imported version 1 file', () => {
  const v1 = {
    format: 'internal-block-diagram', version: 1, blockName: 'Station', vendorNote: 'keep me',
    parts: [{ id: 'a', name: 'left', type: 'Sensor', x: 100, y: 100 }, { id: 'b', name: 'right', type: 'Sensor', x: 100, y: 400 }, { id: 'c', name: 'control', type: 'Controller', x: 700, y: 250 }],
    ports: [
      { id: 'pa', name: 'data', type: 'SampleLink', partId: 'a', side: 'top' }, { id: 'pb', name: 'data', type: 'SampleLink', partId: 'b', side: 'right', kind: 'proxy' },
      { id: 'pc', name: 'leftIn', type: '~SampleLink', partId: 'c', side: 'left' }, { id: 'pf', name: 'power', type: '', partId: null, side: 'bottom' },
    ],
    connectors: [{ id: 'k1', name: 'one', source: 'pa', target: 'pc' }, { id: 'k2', name: '', source: 'pb', target: 'pc' }, { id: 'k3', name: 'again', source: 'pa', target: 'pc' }],
  };

  it('keeps names unresolved, never merges same-named types, and preserves geometry and parallel connectors', () => {
    const made = importV1(fresh(), JSON.stringify(v1));
    const s = scene(made.lib, made.contextId);
    expect(s.parts.map((p) => p.label)).toEqual(['left : Sensor?', 'right : Sensor?', 'control : Controller?']);
    expect(new Set(s.parts.map((p) => p.property.typeId)).size).toBe(3);
    expect(s.connectors.map((c) => [c.connector.name, c.ends.map((e) => e.path)])).toEqual([['one', [['a', 'pa'], ['c', 'pc']]], ['', [['b', 'pb'], ['c', 'pc']]], ['again', [['a', 'pa'], ['c', 'pc']]]]);
    const box = s.parts[2].box;
    expect([box.x + box.width / 2, box.y + box.height / 2]).toEqual([700, 250]);
    expect(s.ports.map((p) => [p.key, p.side])).toEqual(expect.arrayContaining([['a/pa', 'top'], ['pf', 'bottom']]));
    expect(context(made.lib, made.contextId).legacyDocument).toEqual(v1);
    // The Station that was already in the library is another block.
    expect(made.lib.definitions.filter((d: any) => d.name === 'Station').map((d: any) => B.featureLines(made.lib, d.id, 'view')[0])).toEqual(['qualified: System::Station', 'qualified: Imported Station::Station']);
  });

  it('binding both sensors to one declaration merges their ports by choice; paths, sides and layout survive save and reopen', () => {
    const made = importV1(fresh(), v1);
    let { lib } = made;
    const id = (feature: string) => lib.features.find((f: any) => f.id === feature).typeId;
    expect(unresolvedTypes(lib).find((t) => t.id === id('a'))!.sameName.map((x) => x.qualifiedName)).toEqual(['System::Sensor']);
    lib = bindLegacyType(lib, id('a'), 'B2');
    lib = bindLegacyType(lib, id('b'), 'B2');
    lib = bindLegacyType(lib, id('c'), 'B3');
    const before = scene(lib, made.contextId);
    const opened = reopen(lib);
    const after = scene(opened, made.contextId);
    expect(after).toEqual(before);
    expect(after.parts.map((p) => p.label)).toEqual(['left : System::Sensor', 'right : System::Sensor', 'control : System::Controller'].map((t) => t.replace('System::', '')));
    expect(after.connectors.map((c) => c.ends.map((e) => e.path))).toEqual([[['a', 'P1'], ['c', 'P2']], [['b', 'P1'], ['c', 'P2']], [['a', 'P1'], ['c', 'P2']]]);
    expect(after.ports.find((p) => p.key === 'a/P1')!.side).toBe('top');
    expect(unresolvedTypes(opened).map((t) => t.text)).toEqual(['']);
    expect(lib.relationships.filter((r: any) => r.ends?.some((e: any) => ['a', 'b', 'c'].includes(e.propertyId))).map((r: any) => r.targetId)).toEqual(['B2', 'B2', 'B3']);
    // Renaming the shared port relabels the imported diagram and the original one.
    const renamed = renameDeclaration(opened, 'P1', 'samples');
    expect(scene(renamed, made.contextId).ports.filter((p) => p.label.includes('samples'))).toHaveLength(2);
    expect(scene(renamed).ports.filter((p) => p.label.includes('samples'))).toHaveLength(2);
  });

  it('a port the declaration lacks is reported, and declared there only when asked', () => {
    const odd = { ...v1, ports: [{ ...v1.ports[0], name: 'debug' }], connectors: [] };
    const made = importV1(fresh(), odd);
    const legacy = made.lib.features.find((f: any) => f.id === 'a').typeId;
    expect(missingPorts(made.lib, legacy, 'B2')).toEqual(['debug']);
    expect(() => bindLegacyType(made.lib, legacy, 'B2')).toThrow('no port named debug');
    const bound = bindLegacyType(made.lib, legacy, 'B2', { addMissing: true });
    expect(scene(bound).ports.filter((p) => p.port.name === 'debug').map((p) => p.key)).toEqual(['R1/pa', 'R2/pa']);
  });

  it('a port type can be bound as conjugated, and works without an open library', () => {
    const made = importV1(null, v1);
    const typeId = made.lib.features.find((f: any) => f.id === 'pc').typeId;
    const lib = bindLegacyType(define(made.lib, 'I1', 'interfaceBlock', 'SampleLink'), typeId, 'I1', { conjugated: true });
    expect(scene(lib, made.contextId).ports.find((p) => p.port.id === 'pc')!.label).toBe('leftIn : ~SampleLink');
    expect(() => importV1(null, { ...v1, version: 3 })).toThrow('Unsupported');
  });

  it('a repeated name in different namespaces stays distinct through save, reopen and regeneration', () => {
    let lib = B.transact(fresh(), [
      { op: 'create', collection: 'packages', id: 'pkg2', record: { id: 'pkg2', name: 'Lab' } },
      { op: 'create', collection: 'definitions', id: 'B20', record: { id: 'B20', kind: 'block', name: 'Sensor', ownerId: 'pkg2' } },
    ]);
    lib = reopen(updateFeature(lib, 'R3', { name: 'probe' }));
    lib = addProperty(lib, 'B1', 'part', 'lab', 'B20').lib;
    const s = generateIbd(toIbdModel(reopen(lib)), withoutGeometry(view(lib)));
    expect(s.parts.map((p) => p.label)).toEqual(['left : System::Sensor', 'right : System::Sensor', 'probe : Controller', 'lab : Lab::Sensor']);
  });

  it('every view of a block shares its structure and keeps its own geometry', () => {
    const made = createView(fresh(), 'B1', 'Second');
    const lib = saveView(made.lib, movePart(view(made.lib, made.id), scene(made.lib, made.id), 'R1', { x: 5, y: 5 }));
    expect(context(lib).partGeometry).toBeUndefined();
    expect(sceneCounts(scene(lib, made.id))).toEqual(sceneCounts(scene(lib)));
  });

  it('cleans up BDD view references to placeholder definitions when binding legacy v1 types', () => {
    const made = importV1(fresh(), v1);
    const legacyId = made.lib.features.find((f: any) => f.id === 'a').typeId;
    const withViewRefs = {
      ...made.lib,
      views: made.lib.views.map((v: any, idx: number) => idx === 0
        ? {
            ...v,
            geometry: { ...(v.geometry ?? {}), [legacyId]: { x: 120, y: 240 } },
            compartments: { ...(v.compartments ?? {}), [legacyId]: { inherited: false } },
            hiddenIds: [...(v.hiddenIds ?? []), legacyId],
            scope: { kind: 'definitions', ids: ['B1', 'B2', legacyId] },
          }
        : v),
    };
    const bound = reopen(bindLegacyType(withViewRefs, legacyId, 'B2'));
    const view0 = bound.views[0];
    expect(view0.geometry?.[legacyId]).toBeUndefined();
    expect(view0.compartments?.[legacyId]).toBeUndefined();
    expect(view0.hiddenIds ?? []).not.toContain(legacyId);
    expect(view0.scope.ids).not.toContain(legacyId);
    expect(view0.scope.ids).toContain('B2');
  });

  it('rejects duplicate connector IDs in parallel connectors during v1 import', () => {
    const duplicate = {
      ...v1,
      connectors: [
        { id: 'dup', name: 'first', source: 'pa', target: 'pc' },
        { id: 'dup', name: 'second', source: 'pa', target: 'pc' },
      ],
    };
    expect(() => importV1(fresh(), duplicate)).toThrow('Duplicate or invalid connector ID.');
  });
});
