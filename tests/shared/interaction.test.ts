/**
 * Task 4 — common interaction representation (src/shared/interaction).
 * Uses the repo's own samples (SD pretty files, AD PrettyAD examples, process-algebra parser output,
 * SMD transitions) so every adapter is checked against data the editors really produce.
 */
import { describe, expect, it } from 'vitest';
import { parseProgram } from '../../src/conversion/core/language/parser';
import type { AugmentedInteractionMetadata } from '../../src/conversion/core/shared/types';
import { formatTransitionLabelText } from '../../src/model/interactionLabel';
import {
  collectInteractionUsages,
  fromConversionMetadata,
  fromSmdTransition,
  interactionDisplayText,
  mergeInteractionLibraries,
  parseSignature,
  readDefinition,
  readInteractionLibrary,
  toConversionMetadata,
  toSmdTransition,
  writeDefinition,
  writeInteractionLibrary,
} from '../../src/shared/interaction';
import type { TransitionEdge } from '../../src/types/graph';
import fragmentsSample from '../../src/sequence/pretty/fragments.json';
import messagesSample from '../../src/sequence/pretty/messages.json';
import workflowSample from '../../src/sequence/pretty/workflow.json';
import { loadActivityLib } from '../activity/loadActivityLib.js';

const prettyFiles = [messagesSample, fragmentsSample, workflowSample] as unknown as Array<{ model: Record<string, unknown> }>;
loadActivityLib('pad/examples.js');
const adExamples = (globalThis as unknown as { PrettyAD: { examples: Array<{ name: string; context?: unknown }> } }).PrettyAD.examples;

/** All augmented-interaction metadata in a parsed program. */
function metadataIn(source: string): Array<{ name: string; metadata: AugmentedInteractionMetadata }> {
  const parsed = parseProgram(source);
  expect(parsed.diagnostics).toEqual([]);
  const found: Array<{ name: string; metadata: AugmentedInteractionMetadata }> = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as Record<string, unknown>;
    if (n.kind === 'AugmentedInteraction') found.push({ name: n.name as string, metadata: n.metadata as AugmentedInteractionMetadata });
    for (const value of Object.values(n)) {
      if (Array.isArray(value)) value.forEach(walk);
      else walk(value);
    }
  };
  walk(parsed.ast);
  return found;
}

describe('operation signatures', () => {
  it('splits owner, operation, arguments and return value', () => {
    expect(parseSignature('Order.process(id: int, items: List<Item>) : bool')).toEqual({
      owner: 'Order',
      operation: 'process',
      arguments: ['id: int', 'items: List<Item>'],
      returnValue: 'bool',
    });
    expect(parseSignature('D.h(In: x; Out: y)')).toEqual({ owner: 'D', operation: 'h', arguments: ['In: x', 'Out: y'] });
    expect(parseSignature('onExportClick()')).toEqual({ operation: 'onExportClick', arguments: [] });
  });

  it('leaves text that is not a signature alone', () => {
    expect(parseSignature('Receive Order')).toBeUndefined();
    expect(parseSignature('ref Validate')).toBeUndefined();
  });
});

describe('SD interaction definitions (src/sequence/pretty samples)', () => {
  it('reads caller, callee, message sort and label of every sample interaction', () => {
    for (const file of prettyFiles) {
      const raw = file.model.interactions as Record<string, Record<string, unknown>>;
      const library = readInteractionLibrary(file.model);
      expect(Object.keys(library)).toEqual(Object.keys(raw));
      for (const [id, entry] of Object.entries(raw)) {
        const def = library[id];
        expect(def.caller).toBe('from' in entry ? entry.from : entry.sender);
        expect(def.callee).toBe('to' in entry ? entry.to : entry.receiver);
        if (entry.label) expect(def.name).toBe(entry.label);
        if (entry.type) expect(def.sd?.messageSort).toBeDefined();
      }
    }
  });

  it('keeps found / lost messages (null sender / receiver)', () => {
    const found = readDefinition('i1', { from: null, to: 'a', type: 'found', label: 'onExportClick()' });
    expect(found).toMatchObject({ caller: null, callee: 'a', sd: { messageSort: 'found' }, operation: 'onExportClick' });
    expect(writeDefinition(found, 'sd')).toEqual({ label: 'onExportClick()', from: null, to: 'a', type: 'found' });
  });

  it('round-trips every sample through the common model', () => {
    for (const file of prettyFiles) {
      const library = readInteractionLibrary(file.model);
      const again = readInteractionLibrary({ interactions: writeInteractionLibrary(library, 'sd') });
      expect(again).toEqual(library);
    }
  });

  it('accepts the sender / receiver spellings the conversion code also reads', () => {
    expect(readDefinition('m', { sender: 'A', receiver: 'B', type: 'async' })).toMatchObject({
      caller: 'A',
      callee: 'B',
      sd: { messageSort: 'asynchronous' },
    });
  });
});

describe('AD interaction definitions (PrettyAD examples)', () => {
  const withContext = adExamples.filter((e) => e.context && typeof e.context === 'object');

  it('reads the definitions of every example', () => {
    expect(withContext.length).toBeGreaterThan(10);
    for (const example of withContext) {
      const library = readInteractionLibrary(example.context);
      for (const def of Object.values(library)) expect(def.id).toBeTruthy();
    }
  });

  it('round-trips every example, keeping the short string form', () => {
    for (const example of withContext) {
      const context = example.context as Record<string, unknown>;
      const library = readInteractionLibrary(context);
      const written = writeInteractionLibrary(library, 'ad');
      expect(readInteractionLibrary({ interactions: written })).toEqual(library);
      const original = (context.interactions ?? {}) as Record<string, unknown>;
      for (const [id, raw] of Object.entries(original)) if (typeof raw === 'string') expect(written[id]).toBe(raw);
    }
  });

  it('keeps AD-specific fields (kind, object type, lane, pins, note) and unknown fields', () => {
    const raw = {
      label: 'Invoice',
      kind: 'object',
      type: 'Invoice',
      state: 'paid',
      lane: 'Billing',
      outputs: ['invoice: Invoice'],
      note: 'printed',
      custom: 42,
    };
    const def = readDefinition('o1', raw);
    expect(def.ad).toEqual({ kind: 'object', type: 'Invoice', state: 'paid', lane: 'Billing', outputs: ['invoice: Invoice'], note: 'printed' });
    expect(def.extra).toEqual({ custom: 42 });
    expect(writeDefinition(def, 'ad')).toEqual(raw);
  });

  it('reads the AD shorthand context without an "interactions" key', () => {
    expect(readInteractionLibrary({ i1: 'Receive Order', options: { x: 1 } })).toEqual({ i1: { id: 'i1', name: 'Receive Order' } });
  });
});

describe('process-algebra metadata (conversion parser)', () => {
  const source = [
    'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate, smd: Calculating]) strict ©',
    'Call = (-, -, behavior[D.h(In: x; Out: y)])',
    'Use = (-, -, name[Payment], behavior[ref ProcessPayment])',
  ].join('\n');

  it('reads guard, wrapper, names, signature and reference', () => {
    const defs = Object.fromEntries(metadataIn(source).map(({ name, metadata }) => [name, fromConversionMetadata(name, metadata)]));
    expect(defs.Calculate).toMatchObject({ name: 'Calculate', guard: 'i < 3', pre: 'i = 0', post: 'i++', smd: { smdName: 'Calculating' } });
    // The parser re-tokenizes the signature (`D . h ( In : x ; Out : y )`); it is still read as a call.
    const call = Object.values(defs).find((d) => d.signature)!;
    expect(call.operation).toBe('h');
    expect(call.arguments).toEqual(['In : x', 'Out : y']);
    expect(defs.Payment).toMatchObject({ name: 'Payment', behavior: { specification: 'ref ProcessPayment', reference: 'ProcessPayment' } });
  });

  it('round-trips the parser metadata exactly', () => {
    for (const { name, metadata } of metadataIn(source)) {
      expect(toConversionMetadata(fromConversionMetadata(name, metadata))).toEqual(JSON.parse(JSON.stringify(metadata)));
    }
  });
});

describe('SMD transitions', () => {
  const edge: TransitionEdge = {
    id: 't1',
    source: 'a',
    target: 'b',
    waypoints: [],
    sourceInteractionId: 'i7',
    triggers: ['start'],
    guard: 'ok',
    effect: 'Run',
    interaction: {
      condition: { triggers: ['start'], localGuard: 'ok', inheritedGuards: ['ready'] },
      wrapper: { precode: 'i = 0', postcode: 'i++' },
      behavior: { name: 'Run', signature: 'Job.run(id: int)', paRef: 'RunJob' },
    },
    labelDisplayMode: 'signature',
  };

  it('reads a Group L transition into the common model', () => {
    expect(fromSmdTransition(edge)).toEqual({
      id: 'i7',
      name: 'Run',
      guard: 'ok',
      pre: 'i = 0',
      post: 'i++',
      signature: 'Job.run(id: int)',
      operation: 'run',
      arguments: ['id: int'],
      behavior: { reference: 'RunJob' },
      smd: { triggers: ['start'], inheritedGuards: ['ready'], displayMode: 'signature' },
    });
  });

  it('writes it back with the same label', () => {
    const { interaction: _i, labelDisplayMode: _m, triggers: _t, guard: _g, effect: _e, ...bare } = edge;
    const back: TransitionEdge = { ...bare, ...toSmdTransition(fromSmdTransition(edge)) };
    expect(formatTransitionLabelText(back)).toBe(formatTransitionLabelText(edge));
    expect(back.sourceInteractionId).toBe('i7');
  });

  it('reads a plain Stage 2 transition (no Group L fields)', () => {
    expect(fromSmdTransition({ id: 'x', triggers: ['evt'], guard: 'g', effect: 'act()' } as never, 'i1')).toEqual({
      id: 'i1',
      name: 'act()',
      guard: 'g',
      // The effect is call text, so the operation is known even without a signature.
      operation: 'act',
      arguments: [],
      smd: { triggers: ['evt'] },
    });
  });
});

describe('one definition, three diagrams', () => {
  const def = readDefinition('i2', { from: 'a', to: 'b', type: 'sync', label: 'process(id)', guard: 'valid' });

  it('moves between SD, process algebra and SMD without losing the shared parts', () => {
    const viaConversion = fromConversionMetadata('i2', toConversionMetadata(def));
    for (const field of ['name', 'guard'] as const) expect(viaConversion[field]).toBe(def[field]);
    const viaSmd = fromSmdTransition(toSmdTransition(def) as never, 'i2');
    for (const field of ['name', 'guard'] as const) expect(viaSmd[field]).toBe(def[field]);
  });

  it('is displayed with each diagram type’s convention', () => {
    expect(interactionDisplayText(def, 'sd')).toBe('process(id)');
    expect(interactionDisplayText(def, 'ad')).toBe('process(id)');
    expect(interactionDisplayText({ ...def, smd: { triggers: ['go'] } }, 'smd')).toBe('go [valid] / process(id)');
    expect(interactionDisplayText({ id: 'i9' }, 'ad')).toBe('i9');
  });

  it('lists every element that uses a definition', () => {
    const usages = collectInteractionUsages({
      smdEdges: [{ id: 't1', sourceInteractionId: 'i2' }],
      sdMessages: [{ id: 'occ1', interaction: 'i2' }, { id: 'occ2', interaction: 'i3' }],
      adNodes: [{ id: 'n1', interaction: 'i2' }, { id: 'n2', ref: 'Sub' }],
    });
    expect(usages.get('i2')).toEqual([
      { diagram: 'smd', elementId: 't1' },
      { diagram: 'sd', elementId: 'occ1' },
      { diagram: 'ad', elementId: 'n1' },
    ]);
    expect(usages.get('Sub')).toEqual([{ diagram: 'ad', elementId: 'n2' }]);
  });

  it('merges the SD and AD libraries of a project and reports real conflicts', () => {
    const sd = readInteractionLibrary({ interactions: { i1: { from: 'a', to: 'b', label: 'Receive Order' }, i2: { from: 'b', to: 'c', label: 'Pay' } } });
    const ad = readInteractionLibrary({ interactions: { i1: { label: 'Receive Order', lane: 'Sales' }, i2: 'Pay by card', i3: 'Ship' } });
    const { library, conflicts } = mergeInteractionLibraries(sd, ad);
    expect(library.i1).toEqual({ id: 'i1', name: 'Receive Order', caller: 'a', callee: 'b', ad: { lane: 'Sales' } });
    expect(library.i3).toEqual({ id: 'i3', name: 'Ship' });
    expect(conflicts).toEqual([{ id: 'i2', field: 'name', kept: 'Pay', incoming: 'Pay by card' }]);
  });
});

describe('SMD fields in a process-algebra context entry', () => {
  it('round-trips triggers, inherited guards, SMD name and display mode', () => {
    const def = {
      id: 'i1',
      name: 'Run',
      guard: 'ok',
      smd: { triggers: ['start', 'resume'], inheritedGuards: ['ready'], smdName: 'Running', displayMode: 'signature' as const },
    };
    const written = writeDefinition(def, 'smd');
    expect(written).toEqual({ label: 'Run', triggers: ['start', 'resume'], inheritedGuards: ['ready'], smdName: 'Running', displayMode: 'signature', guard: 'ok' });
    expect(readDefinition('i1', written)).toEqual(def);
  });
});
