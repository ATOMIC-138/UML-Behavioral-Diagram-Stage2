import { describe, expect, it } from 'vitest';
import {
  clampLabelAnchor,
  formatTransitionLabelLines,
  formatTransitionLabelText,
  getAvailableBehaviorModes,
} from '../src/model/interactionLabel';
import type { TransitionEdge } from '../src/types/graph';

describe('Transition Label Formatting & Separation', () => {
  it('displays only trigger without unnecessary slash or guard', () => {
    const edge: TransitionEdge = {
      id: 'e1',
      source: 's1',
      target: 's2',
      waypoints: [],
      interaction: {
        condition: { triggers: ['start'] },
        wrapper: {},
        behavior: {},
      },
    };
    expect(formatTransitionLabelText(edge)).toBe('start');
  });

  it('displays trigger, combined effective guard, precode without pre:, behavior, and postcode with post:', () => {
    const edge: TransitionEdge = {
      id: 'e2',
      source: 's1',
      target: 's2',
      waypoints: [],
      interaction: {
        condition: {
          triggers: ['start'],
          localGuard: 'i < 3',
          inheritedGuards: ['ready'],
          inheritedSources: ['OrderRegion'],
        },
        wrapper: { precode: 'i = 0', postcode: 'i++' },
        behavior: { name: 'ProcessOrder', signature: 'Order.process(In: order; Out: result)' },
      },
    };
    const lines = formatTransitionLabelLines(edge);
    expect(lines[0]).toBe('start [(i < 3) && (ready)] / i = 0');
    expect(lines[1].trim()).toBe('ProcessOrder');
    expect(lines[2].trim()).toBe('post: i++');
  });

  it('switches displayed behavior between name and signature without mutating underlying interaction', () => {
    const edge: TransitionEdge = {
      id: 'e3',
      source: 's1',
      target: 's2',
      waypoints: [],
      interaction: {
        condition: { triggers: [] },
        wrapper: {},
        behavior: { name: 'ProcessOrder', signature: 'Order.process(In: order; Out: result)' },
      },
    };
    expect(getAvailableBehaviorModes(edge.interaction)).toEqual(['name', 'signature']);
    expect(formatTransitionLabelText(edge)).toBe('ProcessOrder');

    const switched: TransitionEdge = { ...edge, labelDisplayMode: 'signature' };
    expect(formatTransitionLabelText(switched)).toBe('Order.process(In: order; Out: result)');
    expect(switched.interaction?.behavior.name).toBe('ProcessOrder');
  });

  it('clamps perpendicular label offset so labels stay near their edge', () => {
    const clamped = clampLabelAnchor({ t: 1.5, normalOffset: 500 });
    expect(clamped.t).toBe(0.95);
    expect(clamped.normalOffset).toBe(90);
  });
});