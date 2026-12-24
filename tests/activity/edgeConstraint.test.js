import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const input = (bounds, layout = 'smart') =>
  uml.fromProcessAlgebra('i1 . C >> (loop' + bounds + '[retry]: i2 . C) >> i3 . C', {}, layout);
const body = doc => doc.edges.find(e => e.label === '[retry]');

for (const [syntax, bounds, label] of [
  ['', {}, undefined], ['(0)', { max: 0 }, '{max = 0}'],
  ['(1,3)', { min: 1, max: 3 }, '{min = 1, max = 3}'],
]) {
  it('keeps ' + syntax + ' bounds on the loop body edge across layouts and JSON', () => {
    for (const layout of ['smart', 'structured']) {
      const raw = input(syntax, layout);
      expect(body(raw).constraint).toBe(label);
      const { doc } = model.prepare(raw);
      expect(doc.edges.filter(e => e.loopBounds)).toHaveLength(1);
      const edge = body(doc);
      expect(edge.loopBounds).toEqual(bounds);
      Object.assign(edge, { constraint: '{batch}', name: 'dispatch' });
      model.autoLayout(doc);
      const reopened = model.prepare(JSON.parse(JSON.stringify(model.serialize(doc)))).doc;
      expect(body(reopened)).toMatchObject({ id: edge.id, loopBounds: bounds, constraint: '{batch}', name: 'dispatch' });
    }
  });
}

it('recovers only matching legacy bounds and keeps arbitrary labels', () => {
  const raw = input('(1,3)');
  delete body(raw).loopBounds;
  expect(body(model.prepare(raw).doc).loopBounds).toEqual({ min: 1, max: 3 });
  body(raw).constraint = '{max = 7}';
  expect(body(model.prepare(raw).doc)).toMatchObject({ constraint: '{max = 7}' });
  expect(body(model.prepare(raw).doc).loopBounds).toBeUndefined();
});

it('rejects malformed bounds and non-control bindings', () => {
  const raw = input('(1,3)');
  for (const invalid of [null, { min: 2 }, { min: 4, max: 2 }, { max: -1 }, { max: 1.5 },
    { max: '4' }, { max: 2 ** 53 }, { upper: 5 }]) {
    body(raw).loopBounds = invalid;
    expect(() => model.prepare(raw)).toThrow(/loop bounds/i);
  }
  Object.assign(body(raw), { loopBounds: { max: 3 }, kind: 'object' });
  expect(() => model.prepare(raw)).toThrow(/control flow/);
});
