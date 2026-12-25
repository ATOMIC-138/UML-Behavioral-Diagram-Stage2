import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib.js';
const bridge = loadActivityLib('uml-bridge.js');
const { geometry, renderer } = bridge.PrettyAD;

it('separates the exception name and typed input pin on a horizontal track', () => {
  const edge = { kind:'exception', targetPin:'catch', points:[[0,80],[200,80]],
    lightning:[100,80], label:'PaymentError' };
  const [name] = renderer.edgeLabels(edge);
  expect(name.y).toBeLessThan(80 - 11 - bridge.PrettyAD.STYLE.labelSize);
  const bounds = geometry.bounds({nodes:[],edges:[edge]});
  expect(bounds.t).toBeLessThanOrEqual(name.y - bridge.PrettyAD.STYLE.labelSize);
});

it('preserves text metrics at fractional zoom only for multiline typed handlers', () => {
  const { drawNode } = bridge.PrettyAD.symbols;
  const node = { id:'h', kind:'action', x:140, y:110, w:160, h:60,
    lines:['退款核對', 'Review payment'], pins:[{ id:'p', name:'', role:'exception', type:'PaymentError', dir:'in' }] };
  expect(drawNode(node)).toContain('text-rendering="geometricPrecision"');
  expect(drawNode({ ...node, lines:['Review'] })).not.toContain('geometricPrecision');
  expect(drawNode({ ...node, pins:[] })).not.toContain('geometricPrecision');
});
