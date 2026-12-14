import { afterEach, expect, it, vi } from 'vitest';
import { mountEditor } from '../../src/sequence/editor/svgEditor.js';

// Keep the real SVG and window event handlers, without rendering diagram content.
vi.mock('../../src/sequence/renderer/sequenceSvgRenderer.js', () => ({
  renderSequenceModel: () => ({}),
}));
vi.mock('../../src/sequence/editor/interactionModal.js', () => {
  const create = () => ({ hide() {}, destroy() {} });
  return { createContextMenu: create, createInteractionModal: create, createElementModal: create };
});

afterEach(() => vi.unstubAllGlobals());

it.each([
  [30, 20, 70, 80],
  [-30, -20, 130, 120],
  [0, 0, 100, 100],
  [120, 15, 0, 85],
  [-10, 130, 110, 0],
])('pans the SD scroll host for pointer delta (%i, %i)', (dx, dy, left, top) => {
  const host = Object.assign(new EventTarget(), { scrollLeft: 100, scrollTop: 100 });
  const svg = Object.assign(new EventTarget(), {
    classList: { add() {}, remove() {} },
    setAttribute() {},
    getAttribute: () => null,
  });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    createElement: () => ({}),
    createElementNS: () => svg,
  }));
  const container = { parentElement: host, classList: { add() {} }, appendChild() {} };
  const editor = mountEditor(container, { lifelines: [], messages: [], fragments: [] });
  try {
    svg.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0, clientX: 400, clientY: 300 }));
    window.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 400 + dx, clientY: 300 + dy }));
    window.dispatchEvent(new Event('mouseup'));
    expect([host.scrollLeft, host.scrollTop]).toEqual([left, top]);
  } finally {
    editor.destroy();
  }
});
