import { describe, expect, it } from 'vitest';
import { newInternalBlock, readInternalBlock, removeElement, type InternalBlockDocument } from '../../src/ibd/model';
import { internalBlockLayout } from '../../src/ibd/IbdDrawing';
import { detectDiagramKind } from '../../src/shared/diagramContract';

const diagram: InternalBlockDocument = {
  ...newInternalBlock(),
  blockName: 'Controller',
  parts: [{ id: 'device', name: 'device', type: 'Device', x: -90, y: 110 }],
  ports: [
    { id: 'input', name: 'input', type: 'Signal', partId: null, side: 'left' },
    { id: 'receive', name: 'receive', type: 'Signal', partId: 'device', side: 'left' },
  ],
  connectors: [{ id: 'wire', name: 'data', source: 'input', target: 'receive' }],
};

describe('Internal Block Diagram', () => {
  it('routes standalone JSON to IBD and preserves parts, ports, and connectors', () => {
    expect(detectDiagramKind(diagram)).toBe('internal-block');
    expect(readInternalBlock(JSON.stringify(diagram))).toEqual(diagram);
  });

  it('rejects missing port owners, missing endpoints, and duplicate element IDs', () => {
    const read = (value: InternalBlockDocument) => readInternalBlock(JSON.stringify(value));
    expect(() => read({ ...diagram, parts: [] })).toThrow('missing part');
    expect(() => read({ ...diagram, ports: diagram.ports.slice(0, 1) })).toThrow('two different parts or ports');
    expect(() => read({ ...diagram, ports: [...diagram.ports, diagram.ports[0]] })).toThrow('unique');
  });

  it('removes the deleted part, its ports, and attached connectors', () => {
    expect(removeElement(diagram, 'device')).toEqual({ ...diagram, parts: [], ports: [diagram.ports[0]], connectors: [] });
    expect(removeElement(diagram, 'receive')).toEqual({ ...diagram, ports: [diagram.ports[0]], connectors: [] });
  });

  it('keeps ports on the corresponding outlines when a part extends beyond the original frame', () => {
    const { frame, parts, ports } = internalBlockLayout(diagram);
    expect(frame.x).toBeLessThan(parts[0].box.x);
    expect(ports.find(({ port }) => port.id === 'input')?.point.x).toBe(frame.x);
    expect(ports.find(({ port }) => port.id === 'receive')?.point.x).toBe(parts[0].box.x);
  });

  it('strips unknown extra properties when reading an IBD document', () => {
    const raw = {
      ...diagram,
      extraDocProp: true,
      parts: [{ ...diagram.parts[0], extraPartProp: 'drop' }],
      ports: diagram.ports.map((port, idx) => (idx === 0 ? { ...port, extraPortProp: 123 } : port)),
      connectors: [{ ...diagram.connectors[0], extraConnectorProp: ['drop'] }],
    };
    expect(readInternalBlock(JSON.stringify(raw))).toEqual(diagram);
  });
});
