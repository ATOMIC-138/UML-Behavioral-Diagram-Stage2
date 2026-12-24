import { describe, expect, it } from 'vitest';
import checkout from '../../../../fixtures/afo/interaction/checkout.json';
import { endpoint, uses } from '../../../../fixtures/afo/uses.js';
import { sequenceLibrary } from '../../../../src/shared/interaction/diagrams';
import { edit, project, resolve, validate } from '../../../../src/sequence/contracts/foundation.js';
import { addMessage, deleteMessage } from '../../../../src/sequence/editor/editorState.js';
import {
  interactionEditorDefinition, regenerateInteractionLayout, saveInteractionDefinition, saveMessageUse,
} from '../../../../src/sequence/features/interaction/editing';
import {
  installInteractionDefinition, setInteractionDefinition, setMessageOverrides, storedInteractionDefinition,
} from '../../../../src/sequence/features/interaction/model';
import { computeInitialLayout } from '../../../../src/sequence/layout/layoutEngine.js';
import { parseImportedJson, saveLayout, loadLayout, serializeLayout } from '../../../../src/sequence/persistence/storage.js';
import { prettyToRaw } from '../../../../src/sequence/pretty/adapter.js';
import { renderModelToSvgString } from '../../../../src/sequence/renderer/sequenceSvgRenderer.js';
import { definitionFromDraft, draftFromDefinition } from '../../../../src/ui/interactionDraft';

const native = () => parseImportedJson(JSON.stringify(checkout), computeInitialLayout).model;
const def = (layout, index, scope) => interactionEditorDefinition(layout, layout.messages[index], scope);
const svgText = svg => svg.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const operandGuards = model => model.fragments.map(frame => frame.operands.map(operand => operand.guard));

describe('F1 interaction definition lifecycle', () => {
  it('generates a named frame, formal parameters, independent guards and a structured call from native PA', () => {
    const raw = prettyToRaw(checkout);
    const layout = native();
    const svg = renderModelToSvgString(layout);
    expect(layout.diagramId).toBe('f1-checkout');
    expect(storedInteractionDefinition(layout)).toMatchObject({
      id: 'f1-checkout', name: 'Checkout', parameters: checkout.model.parameters,
    });
    expect(operandGuards(layout)).toContainEqual(['approved', 'manualReview']);
    expect(raw.messages.map(m => m.guard)).toEqual(['accountActive', 'accountActive', undefined]);
    expect(def(layout, 0, 'use')).toMatchObject({
      signature: 'Ledger.capture(amount: Money): Receipt', operationRefId: 'Ledger.capture',
      arguments: ['total(order)'], returnValue: 'receipt',
    });
    expect(svg).toContain('sd Checkout(in order: Order, inout total: Money, return result: Receipt)');
    expect(svgText(svg)).toContain('[accountActive] Charge · receipt = Ledger.capture(total(order))');
  });

  it('validates parameter changes atomically and saves the renamed frame without changing its or any parameter ID', () => {
    const layout = native();
    const params = checkout.model.parameters;
    expect(() => edit(layout, draft => setInteractionDefinition(draft, 'Broken', [params[0], params[0]])))
      .toThrow(/unique/);
    expect(() => edit(layout, draft => setInteractionDefinition(draft, '  ', params))).toThrow(/name/);
    expect(() => edit(layout, draft => setInteractionDefinition(draft, 'Broken', [{ ...params[0], direction: 'sideways' }])))
      .toThrow(/direction/);
    const changed = edit(layout, draft => setInteractionDefinition(draft, 'Settle order', [
      { ...params[0], direction: 'out', type: 'OrderId' }, params[2],
      { id: 'status', name: 'status', direction: 'out', type: 'Status' },
    ]));
    const reopened = parseImportedJson(serializeLayout(changed), computeInitialLayout).model;
    const regenerated = regenerateInteractionLayout(reopened);
    expect(regenerated.diagramId).toBe(layout.diagramId);
    expect(regenerated.meta.context.title).toBe('Settle order');
    expect(storedInteractionDefinition(regenerated).parameters.map(p => p.id)).toEqual(['order', 'result', 'status']);
    expect(renderModelToSvgString(regenerated)).toContain('sd Settle order(out order: OrderId, return result: Receipt, out status: Status)');
    expect(layout.title).toBe('Checkout');
  });

  it('isolates a message edit and reconnects just that use, then applies shared edits to inherited fields', () => {
    const layout = native();
    const [first, second, other] = layout.messages;
    const local = saveMessageUse(layout, second.id, {
      ...def(layout, 1, 'use'), name: 'Retry', guard: undefined, callee: 'c', arguments: [], returnValue: undefined,
    });
    expect(local.messages[0]).toEqual(first);
    expect(local.messages[1]).toMatchObject({ id: second.id, interaction: 'i1', label: 'Retry', receiver: 'c' });
    expect(local.messages[1].guard).toBeUndefined();
    expect(local.meta.context).toEqual(layout.meta.context);
    const shared = saveInteractionDefinition(local, first.id, {
      ...def(local, 0, 'definition'), name: 'Charge now', guard: 'ready', arguments: ['price'], returnValue: 'paid',
    });
    const files = new Map();
    const storage = { getItem: key => files.get(key), setItem: (key, value) => files.set(key, value) };
    saveLayout(shared, storage);
    const regenerated = regenerateInteractionLayout(loadLayout(layout.diagramId, storage));
    expect(regenerated.messages.map(m => m.id)).toEqual([first.id, second.id, other.id]);
    expect(regenerated.messages[0]).toMatchObject({ label: 'Charge now', guard: 'ready' });
    expect(regenerated.messages[1]).toMatchObject({ label: 'Retry', receiver: 'c' });
    expect(regenerated.messages[1].guard).toBeUndefined();
    expect(regenerated.messages[2].label).toBe(other.label);
    expect(def(regenerated, 1, 'use')).toMatchObject({ arguments: [], returnValue: undefined });
    expect(operandGuards(regenerated)).toEqual(operandGuards(layout));
    expect(renderModelToSvgString(regenerated)).toContain('Retry · Ledger.capture()');
  });

  it('keeps actuals separate from a formal signature and round-trips nested and quoted arguments', () => {
    const input = structuredClone(checkout);
    delete input.model.interactions.i1.arguments;
    delete input.model.interactions.i1.returnValue;
    const layout = computeInitialLayout(prettyToRaw(input));
    expect(def(layout, 0, 'use')).toMatchObject({ arguments: undefined, returnValue: undefined });
    const base = def(layout, 0, 'definition');
    const draft = draftFromDefinition(base);
    draft.args = 'lookup(1, 2), "salt, pepper"';
    draft.returnValue = 'payment.receipt';
    const saved = saveInteractionDefinition(layout, layout.messages[0].id, definitionFromDraft(base, draft, 'sd'));
    expect(sequenceLibrary(saved).i1).toMatchObject({
      signature: base.signature, operationRefId: 'Ledger.capture',
      arguments: ['lookup(1, 2)', '"salt, pepper"'], returnValue: 'payment.receipt',
    });
    expect(svgText(renderModelToSvgString(saved))).toContain('payment.receipt = Ledger.capture(lookup(1, 2),');
  });

  it('does not turn a changed formal signature into actual arguments or a result destination', () => {
    const layout = native();
    const edited = saveInteractionDefinition(layout, layout.messages[0].id, {
      ...def(layout, 0, 'definition'), operation: undefined, signature: 'Ledger.review(order: Order): Status',
      arguments: undefined, returnValue: undefined,
    });
    expect(def(edited, 0, 'use')).toMatchObject({
      operation: 'review', signature: 'Ledger.review(order: Order): Status',
      arguments: undefined, returnValue: undefined,
    });
    expect(edited.meta.context.interactions.i1).not.toHaveProperty('returnValue');
    expect(edited.meta.context.interactions.i1).not.toHaveProperty('arguments');
  });

  it('uses the contract projection for stable IDs, ref bindings and ordered nested operands', () => {
    const raw = uses();
    raw.meta.context = { title: 'Order', interactions: checkout.model.interactions };
    raw.meta.afo.records.push({
      kind: 'messageProperties', id: 'first', targets: [{ kind: 'message', id: 'first' }],
      overrides: { arguments: ['first-order'], returnValue: 'first-receipt' },
    });
    const uninstall = installInteractionDefinition();
    try {
      const projected = project(raw, {});
      expect(project(projected, {})).toEqual(projected);
      const layout = computeInitialLayout(projected);
      expect(def(layout, 0, 'use').arguments).toEqual(['first-order']);
      expect(def(layout, 2, 'use').arguments).toEqual(['total(order)']);
      expect(resolve(layout, endpoint('first', 'send')).lifeline.id).toBe('a');
      expect(layout.references.map(ref => [ref.id, ref.arguments, ref.returns])).toEqual([
        ['left', ['left'], { amount: 'left' }], ['right', ['right'], { amount: 'right' }],
      ]);
    } finally {
      uninstall();
    }
  });

  it('creates an equivalent message manually and removes its scoped record and operand membership on delete', () => {
    const generated = native();
    const manual = computeInitialLayout({
      diagramId: 'manual', lifelines: ['a', 'b'], messages: [], fragments: [],
    });
    const { model, message } = addMessage(manual, { interaction: 'i1', sender: 'a', receiver: 'b' });
    const defined = saveInteractionDefinition(model, message.id, def(generated, 0, 'definition'));
    expect(def(regenerateInteractionLayout(defined), 0, 'use')).toEqual(def(generated, 0, 'use'));

    const fixture = computeInitialLayout(uses());
    const changed = edit(fixture, draft => setMessageOverrides(draft, 'first', { label: 'Temporary' }));
    const deleted = validate(deleteMessage(changed, 'first'));
    expect(resolve(deleted, { kind: 'messageProperties', id: 'first' })).toBeUndefined();
    expect(resolve(deleted, { kind: 'operand', id: 'yes' }).record.contents).toEqual([{ kind: 'ref', id: 'left' }]);
    expect(resolve(deleted, endpoint('last', 'receive')).record.id).toBe('last');
    expect(regenerateInteractionLayout(defined).messages[0].id).toBe(message.id);
  });

  it('keeps source message kind when only definition fields change', () => {
    const input = structuredClone(checkout);
    input.model.interactions.i1.type = 'signal';
    const layout = computeInitialLayout(prettyToRaw(input));
    const saved = saveInteractionDefinition(layout, layout.messages[0].id, { ...def(layout, 0, 'definition'), name: 'Notify' });
    expect(saved.meta.context.interactions.i1.type).toBe('signal');
    expect(prettyToRaw({ ...input, model: { ...input.model, ...saved.meta.context } }).messages[0])
      .toMatchObject({ type: 'asynchronous', label: 'Notify' });
  });
});
