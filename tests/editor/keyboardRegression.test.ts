import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerEditorKeyboard, isEditableKeyboardTarget } from '../../src/editor/graphicalEditingServices';

// Node test environment: minimal Element double, not a browser DOM test.
class TestElement extends EventTarget {
  constructor(private tag = '', private editable: string | null = null, private parent: TestElement | null = null) { super(); }
  closest(selector: string): TestElement | null {
    if (selector === 'input, textarea, select' && ['input', 'textarea', 'select'].includes(this.tag)) return this;
    if (selector === '[contenteditable]' && this.editable !== null) return this;
    return this.parent?.closest(selector) ?? null;
  }
  getAttribute(name: string) { return name === 'contenteditable' ? this.editable : null; }
}
afterEach(() => vi.unstubAllGlobals());

describe('O2 keyboard regression', () => {
  it.each(['input', 'textarea', 'select'])('protects %s', tag => {
    vi.stubGlobal('Element', TestElement);
    expect(isEditableKeyboardTarget(new TestElement(tag))).toBe(true);
  });
  it.each(['', 'true', 'plaintext-only'])('protects nested editable region %s', value => {
    vi.stubGlobal('Element', TestElement);
    expect(isEditableKeyboardTarget(new TestElement('span', null, new TestElement('div', value)))).toBe(true);
  });
  it('allows noneditable targets', () => {
    vi.stubGlobal('Element', TestElement);
    expect(isEditableKeyboardTarget(new TestElement('div', 'false'))).toBe(false);
    expect(isEditableKeyboardTarget(null)).toBe(false);
  });
  it('routes events only to the active editor and unregisters listeners', () => {
    const target = new EventTarget();
    let active = 0;
    const handlers = [vi.fn(), vi.fn(), vi.fn()];
    const cleanup = handlers.map((handler, i) => registerEditorKeyboard({
      target: target as Document, isActive: () => active === i, handler,
    }));
    try {
      for (active = 0; active < 3; active++) target.dispatchEvent(new Event('keydown'));
      handlers.forEach(handler => expect(handler).toHaveBeenCalledTimes(1));
    } finally { cleanup.forEach(remove => remove()); }
    active = 0;
    target.dispatchEvent(new Event('keydown'));
    handlers.forEach(handler => expect(handler).toHaveBeenCalledTimes(1));
  });
  it('blocks editable key events by default', () => {
    vi.stubGlobal('Element', TestElement);
    const target = new TestElement('input');
    const handler = vi.fn();
    const cleanup = registerEditorKeyboard({ target: target as unknown as Document, isActive: () => true, handler });
    try {
      target.dispatchEvent(new Event('keydown'));
      expect(handler).not.toHaveBeenCalled();
    } finally { cleanup(); }
  });
  it('ignores consumed events and IME composition', () => {
    const target = new EventTarget();
    const handler = vi.fn();
    const cleanup = registerEditorKeyboard({ target: target as Document, isActive: () => true, handler });
    try {
      const consumed = new Event('keydown', { cancelable: true });
      consumed.preventDefault();
      target.dispatchEvent(consumed);
      const composing = new Event('keydown');
      Object.defineProperty(composing, 'isComposing', { value: true });
      target.dispatchEvent(composing);
      expect(handler).not.toHaveBeenCalled();
    } finally { cleanup(); }
  });
});
