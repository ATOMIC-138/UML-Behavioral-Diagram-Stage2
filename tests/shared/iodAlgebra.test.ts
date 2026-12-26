import { checkStructure } from '../../src/shared/interactionOverview';
import { expect, it } from 'vitest';
import {
  generateIOD,
  examples,
  sampleContext,
  sampleSource,
} from '../../src/shared/iodAlgebra';
import { parseDrawing, format } from '../../src/shared/interactionOverview';
const build = (key: keyof typeof examples) =>
  generateIOD(sampleSource(examples[key]), sampleContext);
it('resolves references', () =>
  expect(build('Order references').nodes.filter((n) => n.target)).toHaveLength(
    3,
  ));
it('preserves guards and merge', () => {
  const d = build('Guarded payment');
  expect(d.flows.map((f) => f.label)).toEqual(
    expect.arrayContaining(['approved', 'else']),
  );
  expect(d.nodes.filter((n) => n.kind === 'Decision / Merge')).toHaveLength(2);
});
it('pairs forks and joins', () =>
  expect(
    build('Parallel checks').nodes.filter((n) => n.kind === 'Fork / Join'),
  ).toHaveLength(2));
it('builds an editable inline SD', () => {
  const sd = build('Inline sequence').nodes.find((n) => n.inline)!.inline!;
  expect(sd.lifelines.length).toBeGreaterThan(1);
  expect(sd.messages).toHaveLength(2);
});
it('keeps repeated references linked through expansion and reload', () => {
  const d = build('Nested references');
  d.nodes[1].expanded = true;
  d.flows[0].via = [{ x: 90, y: 120 }];
  const copy = parseDrawing(JSON.stringify({ format, ...d }));
  expect(copy.nodes[1].target).toEqual(copy.nodes[2].target);
  expect(copy.definitions!.Checkout.references![0].targetDiagramId).toBe(
    'Charge',
  );
  expect(copy).toEqual(d);
});
it('retains bounded loops, seq and strict', () => {
  const d = build('Loop and sequencing');
  expect(d.nodes.some((n) => n.label === 'loop(1,*)')).toBe(true);
  expect(
    d.nodes.find((n) => n.inline)!.inline!.fragments.map((f) => f.type),
  ).toEqual(expect.arrayContaining(['seq', 'strict']));
});
it.each(['Invalid action', 'Missing target', 'Unsupported construct'] as const)(
  'rejects %s',
  (key) => expect(() => build(key)).toThrow(),
);

it('reports line and column in the full source', () => {
  expect(() =>
    generateIOD(sampleSource('ref Validate >> ref Unknown'), sampleContext),
  ).toThrow('line 1, column 26');
});

it('checks structure and ignores notes', () => {
  const d = generateIOD(
    sampleSource('ref Validate >> ref Charge'),
    sampleContext,
  );
  d.nodes.push({ id: 'note', kind: 'Note', label: 'x', x: 0, y: 0 });
  expect(checkStructure(d)).toEqual([]);
  d.flows.pop();
  expect(checkStructure(d).length).toBeGreaterThan(0);
});

it('builds two shared definitions without touching unrelated processes', () => {
  const context = JSON.parse(sampleContext);
  const definitions = {
    Verify: { kind: 'SD', source: 'request . C', context },
    Pay: { kind: 'interaction', source: 'charge . C', context },
    Other: { kind: 'AD', source: 'ordinaryAction' },
  };
  const input = JSON.stringify({ definitions });
  const d = generateIOD('ref Verify >> ref Pay >> ref Verify', input);
  expect(d.nodes.filter((n) => n.target).map((n) => n.target)).toEqual([
    'Verify',
    'Pay',
    'Verify',
  ]);
  expect(Object.keys(d.definitions!)).toEqual(['Verify', 'Pay']);
  expect(d.definitions!.Pay.messages).toHaveLength(1);
  expect(() => generateIOD('ref Other', input)).toThrow(
    'Expected SD definition',
  );
  expect(() =>
    generateIOD(
      'ref Verify',
      JSON.stringify({
        definitions: { Verify: { kind: 'SD', source: 'ref Verify' } },
      }),
    ),
  ).toThrow('Circular');
});
it('rejects a bare action without a message record', () => {
  expect(() => generateIOD('ordinaryAction', '{}')).toThrow();
});
it('reports external definition source line and column accurately', () => {
  const context = JSON.parse(sampleContext);
  const input = JSON.stringify({
    definitions: {
      BadDef: {
        kind: 'SD',
        source: 'request .\n  unknownMsg . C',
        context,
      },
    },
  });
  expect(() => generateIOD('ref BadDef', input)).toThrow(
    'in definition "BadDef" at line 2, column 3',
  );
});
