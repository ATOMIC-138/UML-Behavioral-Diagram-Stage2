import { describe, expect, it } from 'vitest';
import sample from '../../fixtures/rs-order-conversion.smd.json';
import { convertDiagram } from '../../src/conversion/convertDiagram';
import { readProcessAlgebra } from '../../src/conversion/source';
import { computeInitialLayout } from '../../src/sequence/layout/layoutEngine.js';
import { parseImportedJson, serializeLayout } from '../../src/sequence/persistence/storage.js';

const project = readProcessAlgebra('Order', sample.meta)!;
const definition = 'Prepare = i1 . C\n';
const alt = '((ref Prepare) alt (i2 . C))';
const guarded = 'System = (((guard[ok], -, behavior[i1]) . C) alt ((guard[retry], -, behavior[i2]) . C)) >> (i3 . C)';

describe.each(['state-machine', 'activity'] as const)('%s → sequence', (from) => {
  function reopen(source: string) {
    const result = convertDiagram({ ...project, source }, from, 'sequence');
    const { model } = parseImportedJson(result.file, computeInitialLayout);
    const saved = serializeLayout(model);
    return parseImportedJson(saved, computeInitialLayout).model;
  }

  function reject(source: string, reason: RegExp, context = project.context) {
    const input = { ...project, source, context: structuredClone(context) };
    const before = structuredClone(input);
    expect(() => convertDiagram(input, from, 'sequence')).toThrow(reason);
    expect(input).toEqual(before);
  }

  it('retains the reference, participants, definition and continuation after reopening', () => {
    const model = reopen(definition + 'System = ref Prepare >> (i3 . C)');
    expect(model.references).toHaveLength(1);
    const ref = model.references![0];
    expect(ref).toMatchObject({ targetDiagramId: 'Prepare', lifelineIds: ['OrderService', 'Billing'] });
    expect(model.messages).toMatchObject([{ interaction: 'i3', sender: 'OrderService', receiver: 'Warehouse' }]);
    expect(Number(ref.y) + Number(ref.height)).toBeLessThan(model.messages[0].y);
    expect(model.interactionDefinitions).toMatchObject({
      Prepare: { messages: [{ interaction: 'i1', sender: 'OrderService', receiver: 'Billing' }] },
    });
  });

  it('preserves navigable references between definitions outside fragments', () => {
    const model = reopen(definition + 'Wrap = ref Prepare >> (i2 . C)\nSystem = ref Wrap >> (i3 . C)');
    expect(model.references).toMatchObject([{ targetDiagramId: 'Wrap' }]);
    expect(model.interactionDefinitions).toMatchObject({
      Wrap: { references: [{ targetDiagramId: 'Prepare' }], messages: [{ interaction: 'i2' }] },
      Prepare: { messages: [{ interaction: 'i1' }] },
    });
  });

  it('retains guards and keeps the continuation outside both operands', () => {
    const model = reopen(guarded);
    expect(model.messages.map(m => m.interaction)).toEqual(['i1', 'i2', 'i3']);
    const choice = model.fragments.find(f => f.type === 'alt');
    const [a, b, tail] = model.messages;
    expect(choice).toMatchObject({ messageIds: [a.id, b.id], operands: [
      { guard: 'ok', messageIds: [a.id] }, { guard: 'retry', messageIds: [b.id] },
    ] });
    expect(a.y).toBeLessThan(b.y);
    expect(b.y).toBeLessThan(tail.y);
  });

  it('preserves ref in the first alt operand', () => {
    expect(reopen(definition + 'System = ' + alt).references).toMatchObject([{ parentOperandIndex: 0, targetDiagramId: 'Prepare' }]);
  });

  it('identifies the parallel branch without moving ref outside it', () => {
    const parallel = from === 'activity'
      ? 'fork(i2 . C, ref Prepare >> (i3 . C)) >> join'
      : '((i2 . C) par (ref Prepare >> (i3 . C)))';
    expect(reopen(definition + 'System = ' + parallel).references).toMatchObject([{ parentOperandIndex: 1, targetDiagramId: 'Prepare' }]);
  });

  it('retains nested operand references in child definitions', () => {
    expect(reopen(definition + 'Wrap = ' + alt + '\nSystem = ref Wrap >> (i3 . C)').interactionDefinitions).toMatchObject({ Wrap: { references: [{ parentOperandIndex: 0, targetDiagramId: 'Prepare' }] } });
  });

  it('reports the interaction missing endpoints', () => {
    reject('System = i1 . C', /sender and receiver.*i1/i, {});
  });
});
