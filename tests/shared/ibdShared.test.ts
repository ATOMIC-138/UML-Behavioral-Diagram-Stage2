/**
 * IBD task (Groups Q / T / L): the IBD generated from the canonical M/N/S structure library and edited
 * through its validated APIs. Worked example (task page 7) and acceptance tests (page 9).
 */
import { describe, expect, it } from 'vitest';
import * as B from '../../src/bdd/integration.mjs';
import stationFixture from '../../fixtures/integration/station.json';
import {
  addConnector,
  addItemFlow,
  addPort,
  addProperty,
  addType,
  contextView,
  createView,
  deletePort,
  reconnectEnd,
  removeRole,
  renameDeclaration,
  saveView,
  setPortKind,
  toIbdModel,
  updateFeature,
} from '../../src/ibd/canonical';
import { hideInView, movePart, movePort, setCompartment, setExpanded, showInView } from '../../src/ibd/derived/edits';
import { generateIbd, sceneCounts } from '../../src/ibd/derived/generate';
import { effectiveFlows, impactOf, port, portDirection } from '../../src/ibd/derived/queries';
import { withoutGeometry } from '../../src/ibd/derived/view';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lib = Record<string, any>;
const fresh = (): Lib => JSON.parse(JSON.stringify(stationFixture));
const view = (lib: Lib, id = 'IBD1') => contextView(lib.ibdContexts.find((c: any) => c.id === id));
const scene = (lib: Lib, id = 'IBD1') => generateIbd(toIbdModel(lib), view(lib, id));
/** The worked example's three item flows: Sample both connectors, Reset only on the left one. */
const withFlows = (lib: Lib) => addItemFlow(addItemFlow(addItemFlow(lib, 'IBD1::wire1', 0, ['T1']), 'IBD1::wire1', 1, ['T2']), 'IBD1::wire2', 0, ['T1']);

describe('worked example from the canonical Structure Library', () => {
  it('generates 3 parts, 4 port occurrences of 3 declarations, 2 connectors and 3 item flows', () => {
    const lib = withFlows(fresh());
    const s = scene(lib);
    expect(sceneCounts(s)).toEqual({ parts: 3, ports: 4, portDeclarations: 3, connectors: 2, itemFlows: 3 });
    expect(s.title).toBe('ibd [block] Station');
    expect(s.parts.map((p) => p.label)).toEqual(['left : Sensor', 'right : Sensor', 'control : Controller']);
    expect(s.ports.filter((p) => p.port.id === 'P1').map((p) => p.key)).toEqual(['R1/P1', 'R2/P1']);
    expect(s.ports.find((p) => p.key === 'R3/P2')!.label).toBe('«proxy» leftIn : ~SampleLink');
    const wire1 = s.connectors.find((c) => c.connector.id === 'IBD1::wire1')!;
    expect(wire1.ends.map((e) => e.key)).toEqual(['R1/P1', 'R3/P2']);
    expect(wire1.flows.map((f) => f.label)).toEqual(['Sample', 'Reset']);
    expect(s.connectors.find((c) => c.connector.id === 'IBD1::wire2')!.flows.map((f) => f.label)).toEqual(['Sample']);
    // Item flows are stored on the canonical connector record and survive write / read.
    expect(B.read(B.write(lib)).ibdContexts[0].connectors[0].itemFlows).toEqual([
      { id: 'flow1', sourceEnd: 0, conveyedIds: ['T1'] },
      { id: 'flow2', sourceEnd: 1, conveyedIds: ['T2'] },
    ]);
  });

  it('renaming P1 (in the library) relabels both sensors and changes no connector', () => {
    const lib = withFlows(fresh());
    const renamed = renameDeclaration(lib, 'P1', 'samples');
    expect(scene(renamed).ports.filter((p) => p.label.includes('samples')).map((p) => p.key)).toEqual(['R1/P1', 'R2/P1']);
    expect(renamed.ibdContexts[0].connectors).toEqual(lib.ibdContexts[0].connectors);
  });

  it('hides right.samples in one view only; the declaration, connector and flow remain; showing restores it', () => {
    let lib = withFlows(fresh());
    lib = createView(lib, 'B1', 'Second view').lib;
    const hidden = saveView(lib, hideInView(view(lib), 'R2/P1'));
    const s = scene(hidden);
    expect(s.ports.map((p) => p.key)).not.toContain('R2/P1');
    expect(s.hiddenConnectors).toEqual(['IBD1::wire2']);
    expect(hidden.features.some((f: any) => f.id === 'P1')).toBe(true);
    expect(hidden.ibdContexts[0].connectors[1].itemFlows).toHaveLength(1);
    // The other view of Station has its own visibility (connectors are stored in IBD1).
    expect(scene(hidden, hidden.ibdContexts[1].id).ports.map((p) => p.key)).toContain('R2/P1');
    expect(scene(saveView(hidden, showInView(view(hidden), 'R2/P1'))).connectors).toHaveLength(2);
  });

  it('an unused port declared on Sensor appears on both sensors, with no connector', () => {
    const lib = fresh();
    const { lib: next, id } = addPort(lib, 'B2', 'diagnostic', 'I1');
    expect(scene(next).ports.filter((p) => p.port.id === id).map((p) => p.key)).toEqual([`R1/${id}`, `R2/${id}`]);
    expect(next.ibdContexts[0].connectors).toEqual(lib.ibdContexts[0].connectors);
  });

  it('regenerates the same structure and bindings after the view geometry is discarded', () => {
    const lib = withFlows(fresh());
    const moved = saveView(lib, movePart(view(lib), scene(lib), 'R3', { x: 900, y: 600 }));
    const shape = (s: ReturnType<typeof scene>) => ({
      parts: s.parts.map((p) => p.key),
      ports: s.ports.map((p) => p.key),
      connectors: s.connectors.map((c) => [c.connector.id, c.ends.map((e) => e.key)]),
      flows: s.connectors.flatMap((c) => c.flows.map((f) => f.flow.id)),
    });
    expect(shape(generateIbd(toIbdModel(moved), withoutGeometry(view(moved))))).toEqual(shape(scene(lib)));
  });

  it('reconnecting the left end keeps the connector ID and flows; the right connection is untouched', () => {
    let lib = withFlows(fresh());
    const spare = addPort(lib, 'B3', 'spareIn', 'I1');
    lib = reconnectEnd(spare.lib, 'IBD1::wire1', 1, ['R3', spare.id]);
    const [wire1, wire2] = lib.ibdContexts[0].connectors;
    expect(wire1).toMatchObject({ id: 'wire1', target: { roleId: 'R3', portPath: [spare.id] } });
    expect(wire1.itemFlows).toHaveLength(2);
    expect(wire2).toEqual(withFlows(fresh()).ibdContexts[0].connectors[1]);
  });
});

describe('ports, interfaces and directions', () => {
  it('resolves effective directions; a conjugated port reverses them without changing the interface', () => {
    const model = toIbdModel(fresh());
    expect(effectiveFlows(model, port(model, 'P1')!).map((f) => `${f.direction} ${f.flow.name}`)).toEqual(['out reading', 'in reset']);
    expect(effectiveFlows(model, port(model, 'P2')!).map((f) => `${f.direction} ${f.flow.name}`)).toEqual(['in reading', 'out reset']);
    expect(portDirection(model, port(model, 'P1')!)).toBe('inout');
  });

  it('full / proxy kinds, provided / required interfaces; moving one occurrence keeps the contract and the other occurrence', () => {
    let lib = fresh();
    lib = B.transact(lib, [{ op: 'create', collection: 'definitions', id: 'IF9', record: { id: 'IF9', kind: 'interface', name: 'Calibrate' } }]);
    lib = setPortKind(lib, 'P1', 'full');
    lib = updateFeature(lib, 'P1', { providedInterfaceIds: ['IF9'] });
    lib = updateFeature(lib, 'P2', { requiredInterfaceIds: ['IF9'] });
    const s = scene(lib);
    const left = s.ports.find((p) => p.key === 'R1/P1')!;
    expect(left.label).toBe('«full» data : SampleLink');
    expect(left.provided).toEqual(['Calibrate']);
    expect(s.ports.find((p) => p.key === 'R3/P2')!.required).toEqual(['Calibrate']);
    const box = s.parts.find((p) => p.key === 'R1')!.box;
    const moved = saveView(lib, movePort(view(lib), s, 'R1/P1', { x: box.x, y: box.y + box.height / 2 }));
    expect(moved.ibdContexts[0].portSides).toEqual({ 'port:["R1",["P1"]]': 'left' });
    const again = scene(moved);
    expect(again.ports.find((p) => p.key === 'R1/P1')!.side).toBe('left');
    expect(again.ports.find((p) => p.key === 'R2/P1')!.side).toBe(left.side);
    expect(moved.features.find((f: any) => f.id === 'P1')).toEqual(lib.features.find((f: any) => f.id === 'P1'));
  });

  it('reads port sides written by the existing editPortSide API', () => {
    const lib = B.editPortSide(fresh(), 'IBD1', 'port:["R2",["P1"]]', 'top');
    expect(scene(lib).ports.find((p) => p.key === 'R2/P1')!.side).toBe('top');
  });
});

describe('boundary and nesting', () => {
  function nested() {
    let lib = fresh();
    const adc = addProperty(lib, 'B2', 'part', 'adc', 'B3');
    lib = adc.lib;
    const power = addPort(lib, 'B1', 'power', 'I1');
    lib = power.lib;
    const k = addConnector(lib, 'B1', [power.id], ['R1', adc.id, 'P2'], 'IBD1', 'supply');
    return { lib: k.lib, adc: adc.id, power: power.id, connector: k.id };
  }

  it('connects a context port to a nested port; collapsing attaches to the part; the end path never changes', () => {
    const { lib, adc, power, connector } = nested();
    expect(lib.ibdContexts[0].connectors.at(-1)).toMatchObject({ name: 'supply', source: { roleId: null, portPath: [power] }, target: { roleId: 'R1', rolePath: ['R1', adc], portPath: ['P2'] } });
    // Their v1 projection still validates and simply leaves the nested connection out.
    expect(B.projectIBD(lib, 'IBD1').connectors.map((c: any) => c.id)).toEqual(['wire1', 'wire2']);
    const open = saveView(lib, setExpanded(view(lib), 'R1', true));
    const supply = () => scene(open).connectors.find((c) => c.connector.id === connector)!;
    expect(supply().ends.map((e) => [e.key, e.exact])).toEqual([[power, true], [`R1/${adc}/P2`, true]]);
    const collapsed = scene(saveView(open, setExpanded(view(open), 'R1', false))).connectors.find((c) => c.connector.id === connector)!;
    expect(collapsed.ends.map((e) => [e.key, e.exact])).toEqual([[power, true], ['R1', false]]);
    const before = scene(open);
    const after = scene(saveView(open, movePart(view(open), before, 'R1', { x: 700, y: 650 })));
    const rel = (s: typeof before) => s.parts.find((p) => p.key === `R1/${adc}`)!.box.x - s.parts.find((p) => p.key === 'R1')!.box.x;
    expect(rel(after)).toBeCloseTo(rel(before));
    expect(after.connectors.find((c) => c.connector.id === connector)!.ends[1].point).toEqual(after.ports.find((p) => p.key === `R1/${adc}/P2`)!.point);
  });

  it('rejects a nested endpoint that does not resolve', () => {
    const { lib, power } = nested();
    expect(() => addConnector(lib, 'B1', [power], ['R1', 'R2', 'P2'], 'IBD1')).toThrow(/Dangling IBD endpoint/);
  });

  it('stores a connection made inside an expanded part on that part\'s type; it shows in every use', () => {
    const { lib, adc } = nested();
    const k = addConnector(lib, 'B2', ['P1'], [adc, 'P3']);
    expect(k.lib.ibdContexts.find((c: any) => c.subjectId === 'B2')).toBeTruthy();
    let v = setExpanded(setExpanded(view(k.lib), 'R1', true), 'R2', true);
    const both = generateIbd(toIbdModel(k.lib), v);
    expect(both.connectors.filter((c) => c.connector.id === k.id).map((c) => c.key)).toEqual([`R1#${k.id}`, `R2#${k.id}`]);
    v = setCompartment(v, 'R1', 'values', true);
    expect(generateIbd(toIbdModel(k.lib), v).parts.find((p) => p.key === 'R1')!.compartments[0].lines).toEqual(['sampleRate : Frequency [Hz]']);
  });

  it('rejects a part that would make a block contain itself; a reference to it is allowed', () => {
    const lib = fresh();
    expect(() => addProperty(lib, 'B1', 'part', 'again', 'B1')).toThrow(/cannot contain itself/);
    expect(() => addProperty(lib, 'B2', 'part', 'station', 'B1')).toThrow(/cannot contain itself/);
    expect(() => updateFeature(lib, 'R1', { typeId: 'B1' })).toThrow(/cannot contain itself/);
    expect(addProperty(lib, 'B2', 'reference', 'station', 'B1').lib.features.some((f: any) => f.name === 'station')).toBe(true);
  });

  it('stops expansion at a type that already contains it', () => {
    let lib = fresh();
    lib = addProperty(lib, 'B2', 'reference', 'twin', 'B2').lib;
    const twin = lib.features.find((f: any) => f.name === 'twin').id;
    const s = generateIbd(toIbdModel(lib), setExpanded(setExpanded(view(lib), 'R1', true), `R1/${twin}`, true));
    expect(s.parts.find((p) => p.key === `R1/${twin}`)!.recursive).toBe(true);
    expect(s.warnings.join()).toMatch(/already appears/);
  });
});

describe('recursive and ambiguous paths (review follow-up)', () => {
  const generalize = (lib: Lib, id: string, specific: string, general: string) =>
    B.transact(lib, [{ op: 'create', collection: 'relationships', id, record: { id, kind: 'generalization', sourceId: specific, targetId: general } }]);

  it('a connector stored on an inherited port is drawn on the port that redefines it', () => {
    let lib = fresh();
    const data2 = addPort(lib, 'B4', 'data2', 'I1');
    lib = B.editFeature(data2.lib, { type: 'update', id: data2.id, patch: { redefinedIds: ['P1'] } });
    lib = updateFeature(lib, 'R1', { typeId: 'B4' });
    const s = scene(lib);
    expect(s.ports.filter((p) => p.key.startsWith('R1/')).map((p) => p.key)).toEqual([`R1/${data2.id}`]);
    const wire1 = s.connectors.find((c) => c.connector.id === 'IBD1::wire1')!;
    expect(wire1.ends.map((e) => [e.key, e.exact])).toEqual([[`R1/${data2.id}`, true], ['R3/P2', true]]);
    expect(s.hiddenConnectors).toEqual([]);
    // The stored end keeps the general feature's ID, so it is still valid for plain Sensors.
    expect(lib.ibdContexts[0].connectors[0].source).toEqual({ roleId: 'R1', portPath: ['P1'] });
    expect(B.projectIBD(lib, 'IBD1').connectors).toContainEqual({
      id: 'wire1',
      name: '',
      source: B.occurrenceId('R1', [data2.id]),
      target: B.occurrenceId('R3', ['P2']),
    });
    expect(scene(updateFeature(lib, 'R1', { typeId: 'B2' })).connectors[0].ends[0].key).toBe('R1/P1');
  });

  it('follows a chain of port redefinitions', () => {
    let lib = fresh();
    const mid = addType(lib, 'block', 'Mid');
    lib = generalize(mid.lib, 'G9', mid.id, 'B2');
    lib = generalize(lib, 'G10', 'B4', mid.id);
    lib = B.transact(lib, [{ op: 'update', collection: 'relationships', id: 'G1', patch: { targetId: mid.id } }]);
    const m = addPort(lib, mid.id, 'midData', 'I1');
    lib = B.editFeature(m.lib, { type: 'update', id: m.id, patch: { redefinedIds: ['P1'] } });
    const leaf = addPort(lib, 'B4', 'leafData', 'I1');
    lib = B.editFeature(leaf.lib, { type: 'update', id: leaf.id, patch: { redefinedIds: [m.id] } });
    lib = updateFeature(lib, 'R1', { typeId: 'B4' });
    expect(scene(lib).connectors.find((c) => c.connector.id === 'IBD1::wire1')!.ends[0]).toMatchObject({ key: `R1/${leaf.id}`, exact: true });
  });

  it('a nested end through a redefined part resolves to the redefining part', () => {
    let lib = fresh();
    const adc = addProperty(lib, 'B2', 'part', 'adc', 'B3');
    const adc2 = addProperty(adc.lib, 'B4', 'part', 'adc2', 'B3');
    lib = B.editFeature(adc2.lib, { type: 'update', id: adc2.id, patch: { redefinedIds: [adc.id] } });
    const power = addPort(lib, 'B1', 'power', 'I1');
    const k = addConnector(power.lib, 'B1', [power.id], ['R1', adc.id, 'P2'], 'IBD1', 'supply');
    lib = updateFeature(k.lib, 'R1', { typeId: 'B4' });
    const s = generateIbd(toIbdModel(lib), setExpanded(view(lib), 'R1', true));
    expect(s.parts.filter((p) => p.parentKey === 'R1').map((p) => p.key)).toEqual([`R1/${adc2.id}`]);
    expect(s.connectors.find((c) => c.connector.name === 'supply')!.ends[1]).toMatchObject({ key: `R1/${adc2.id}/P2`, exact: true });
  });

  it('lists a port inherited along two generalization paths once', () => {
    let lib = fresh();
    const other = addType(lib, 'block', 'OtherSensor');
    const fused = addType(other.lib, 'block', 'Fused');
    lib = generalize(fused.lib, 'G2', other.id, 'B2');
    lib = generalize(lib, 'G3', fused.id, 'B4');
    lib = generalize(lib, 'G4', fused.id, other.id);
    lib = updateFeature(lib, 'R1', { typeId: fused.id });
    expect(scene(lib).ports.filter((p) => p.key.startsWith('R1/')).map((p) => p.key)).toEqual(['R1/P1']);
  });

  it('a path through a recursive reference is kept and drawn on the last part that can be shown', () => {
    let lib = fresh();
    const owner = addProperty(lib, 'B2', 'reference', 'owner', 'B1');
    lib = reconnectEnd(owner.lib, 'IBD1::wire1', 1, ['R1', owner.id, 'R3', 'P2']);
    expect(lib.ibdContexts[0].connectors[0].target).toMatchObject({ roleId: 'R1', rolePath: ['R1', owner.id, 'R3'], portPath: ['P2'] });
    const s = generateIbd(toIbdModel(lib), setExpanded(setExpanded(view(lib), 'R1', true), `R1/${owner.id}`, true));
    expect(s.parts.find((p) => p.key === `R1/${owner.id}`)!.recursive).toBe(true);
    expect(s.connectors.find((c) => c.connector.id === 'IBD1::wire1')!.ends[1]).toMatchObject({ key: `R1/${owner.id}`, exact: false });
  });

  it('rejects a degenerate self-connector between an inherited port and its redefiner', () => {
    let lib = fresh();
    const data2 = addPort(lib, 'B4', 'data2', 'I1');
    lib = B.editFeature(data2.lib, { type: 'update', id: data2.id, patch: { redefinedIds: ['P1'] } });
    lib = updateFeature(lib, 'R1', { typeId: 'B4' });
    expect(() => addConnector(lib, 'B1', ['R1', 'P1'], ['R1', data2.id], 'IBD1', 'self')).toThrow(/Dangling IBD connector/);
  });
});

describe('inheritance, roles and removal', () => {
  it('shows inherited ports of a specialized type', () => {
    const lib = updateFeature(fresh(), 'R1', { typeId: 'B4' });
    const s = scene(lib);
    expect(s.parts[0].label).toBe('left : SpecializedSensor');
    expect(s.ports.filter((p) => p.key.startsWith('R1/')).map((p) => [p.key, p.inheritedFrom])).toEqual([['R1/P1', 'B2']]);
  });

  it('remove role: impact first, then the property, its composition, connectors, view data and IUT binding go; the port stays', () => {
    let lib = fresh();
    lib = saveView(lib, movePart(view(lib), scene(lib), 'R1', { x: 100, y: 100 }));
    expect(impactOf(toIbdModel(lib), ['R1']).removed.map((r) => r.id).sort()).toEqual(['IBD1::wire1', 'R1', 'USE1']);
    const next = removeRole(lib, 'R1');
    expect(next.features.some((f: any) => f.id === 'R1')).toBe(false);
    expect(next.relationships.some((r: any) => r.ends?.some((e: any) => e.propertyId === 'R1'))).toBe(false);
    expect(next.ibdContexts[0].connectors.map((c: any) => c.id)).toEqual(['wire2']);
    expect(next.ibdContexts[0].partGeometry.R1).toBeUndefined();
    expect(next.uses).toEqual([]);
    expect(next.features.some((f: any) => f.id === 'P1')).toBe(true);
  });

  it('delete a shared port declaration removes it from every use and drops its connectors', () => {
    const next = deletePort(fresh(), 'P2');
    expect(next.features.some((f: any) => f.id === 'P2')).toBe(false);
    expect(next.ibdContexts[0].connectors.map((c: any) => c.id)).toEqual(['wire2']);
    expect(sceneCounts(scene(next))).toMatchObject({ parts: 3, ports: 3, connectors: 1 });
  });

  it('counts interaction uses bound to a role (from the canonical uses table)', () => {
    expect(scene(fresh()).parts.map((p) => p.usageCount)).toEqual([1, 0, 0]);
  });
});

describe('persistence', () => {
  it('keeps every view field through the canonical writer / reader, and old contexts still render', () => {
    let lib = withFlows(fresh());
    let v = view(lib);
    v = { ...setCompartment(setExpanded(hideInView(v, 'R2/P1'), 'R3', true), '', 'values', true), name: 'Wiring' };
    v = movePort(v, scene(lib), 'R3/P3', { x: 0, y: 0 });
    lib = saveView(lib, v);
    const back = B.read(B.write(lib));
    expect(back.ibdContexts).toEqual(lib.ibdContexts);
    expect(view(back)).toEqual(view(lib));
    expect(scene(back).title).toBe('ibd [block] Station [Wiring]');
    // A context written before this change (no view keys) generates normally.
    expect(sceneCounts(scene(fresh()))).toMatchObject({ parts: 3, connectors: 2 });
  });

  it('rejects edits to the context identity', () => {
    expect(() => B.editIBDContext(fresh(), 'IBD1', { subjectId: 'B2' })).toThrow('Immutable context identity');
  });

  it('validates top-level reference and type-owned nested port connectors uniformly', () => {
    // 1. Top-level reference property wired directly and via its port.
    let lib = fresh();
    const refAdded = addProperty(lib, 'B1', 'reference', 'backup', 'B2');
    lib = addConnector(refAdded.lib, 'B1', [refAdded.id], ['R2'], 'IBD1').lib;
    lib = addConnector(lib, 'B1', [refAdded.id, 'P1'], ['R3', 'P2'], 'IBD1').lib;
    const roundTripped = B.read(B.write(lib));
    expect(generateIbd(toIbdModel(roundTripped), view(roundTripped)).connectors).toHaveLength(4);
    expect(B.projectIBD(roundTripped, 'IBD1').connectors).toHaveLength(2);

    // 2. Type-owned nested port on SampleLink (I1, the type of P1).
    let nestedLib = fresh();
    const subPort = addPort(nestedLib, 'I1', 'sub', 'I1');
    nestedLib = addConnector(subPort.lib, 'B1', ['R1', 'P1', subPort.id], ['R3', 'P2'], 'IBD1').lib;
    const nestedRoundTripped = B.read(B.write(nestedLib));
    expect(nestedRoundTripped.ibdContexts[0].connectors).toHaveLength(3);
    expect(() => addConnector(subPort.lib, 'B1', ['R1', 'P1', 'MissingSub'], ['R3', 'P2'], 'IBD1')).toThrow(/Dangling IBD endpoint port/);
  });
});
