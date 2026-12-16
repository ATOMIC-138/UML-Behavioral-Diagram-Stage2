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
