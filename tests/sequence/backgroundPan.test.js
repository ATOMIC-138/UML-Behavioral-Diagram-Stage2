import { afterEach, expect, it, vi } from 'vitest';
import { mountEditor } from '../../src/sequence/editor/svgEditor.js';

// Keep the real SVG and window event handlers, without rendering diagram content.
vi.mock('../../src/sequence/renderer/sequenceSvgRenderer.js', () => ({
  renderSequenceModel: () => ({ frameHandles: [], canvas: { width: 960, height: 540 } }),
}));
vi.mock('../../src/sequence/editor/interactionModal.js', () => {
  const create = () => ({ hide() {}, destroy() {} });
  return { createContextMenu: create, createInteractionModal: create, createElementModal: create };
});

afterEach(() => vi.unstubAllGlobals());

it.each([[30, 20], [-30, -20], [0, 0], [120, 15], [-10, 130]])(
  'pans the SD viewport by pointer delta (%i, %i)', (dx, dy) => {
  class SvgElement extends EventTarget {
    constructor(tagName) {
      super();
      this.tagName = tagName;
      this.attributes = {};
      this.classList = { add() {}, remove() {}, contains: () => false };
      this.firstChild = null;
    }
    setAttribute(name, value) { this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; }
    appendChild(child) { this.firstChild ??= child; }
    focus() {}
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
  }
  const elements = [];
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    createElement: () => ({ setAttribute() {} }),
    createElementNS: (_namespace, tagName) => {
      const element = new SvgElement(tagName);
      elements.push(element);
      return element;
    },
  }));
  const container = { parentElement: {}, classList: { add() {} }, appendChild() {} };
  const editor = mountEditor(container, { lifelines: [], messages: [], fragments: [] });
  const svg = elements.find(element => element.tagName === 'svg');
  const viewport = elements.find(element => element.tagName === 'g');
  try {
    svg.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0, clientX: 400, clientY: 300 }));
    window.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 400 + dx, clientY: 300 + dy }));
    window.dispatchEvent(new Event('mouseup'));
    expect(viewport.getAttribute('transform')).toBe(`translate(${dx} ${dy}) scale(1)`);
  } finally {
    editor.destroy();
  }
});
