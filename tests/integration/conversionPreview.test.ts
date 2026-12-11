import { describe, expect, it, vi } from 'vitest';
import { openConversionPreview, readConversionPreview } from '../../src/conversion/preview';
import type { DiagramConversion } from '../../src/conversion/convertDiagram';

const conversion: DiagramConversion = {
  kind: 'activity', name: 'Order',
  file: JSON.stringify({ format: 'activity-diagram-layout', nodes: [], edges: [] }),
};

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

describe('converted preview handoff', () => {
  it.each([false, true])('keeps the result available when the open call throws (%s)', (throws) => {
    const localStorage = storage();
    const open = vi.fn(() => {
      if (throws) throw new Error('Open unavailable');
      return null;
    });
    const timer = vi.fn();
    const source = { location: { href: 'https://uml.example/studio/' }, localStorage, open, setTimeout: timer } as unknown as Window;
    const link = openConversionPreview(conversion, source);
    expect(open).toHaveBeenCalledWith(link, '_blank', 'noopener,noreferrer');
    expect(timer).toHaveBeenCalledWith(expect.any(Function), 60_000);
    const target = { location: { href: link }, localStorage, sessionStorage: storage() } as unknown as Window;
    expect(readConversionPreview(target)).toEqual(conversion);
    expect(readConversionPreview(target)).toEqual(conversion);
    expect(readConversionPreview({ ...target, sessionStorage: storage() } as unknown as Window)).toBeNull();
  });
});
