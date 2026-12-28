import { describe, expect, it, vi } from 'vitest';
import sample from '../../fixtures/rs-order-conversion.smd.json';
import { convertDiagram } from '../../src/conversion/convertDiagram';
import { convertSource } from '../../src/conversion/core/application/workflow';
import { CAPABILITY_MATRIX } from '../../src/conversion/core/converters/capabilities';
import * as parser from '../../src/conversion/core/language/parser';
import * as flow from '../../src/conversion/flowDocuments';
import { readProcessAlgebra } from '../../src/conversion/source';

const orderPreparation = readProcessAlgebra('Order preparation', sample.meta)!;

describe('Task 7 R shared conversion core', () => {
  it('parses the original equations once and the generated equations once for output validation', () => {
    const parse = vi.spyOn(parser, 'parseProgram');
    try {
      const output = JSON.parse(convertDiagram(orderPreparation, 'state-machine', 'activity').file);
      expect(output.meta.source).toContain('fork');
      expect(parse.mock.calls).toEqual([[orderPreparation.source.trim()], [output.meta.source]]);
    } finally {
      parse.mockRestore();
    }
  });

  it('keeps a named definition and its interaction IDs separate from the caller', () => {
    const project = {
      ...orderPreparation,
      source: 'Prepare = i1 . C\nOrderPreparation = ref Prepare >> (i3 . C)',
    };
    const original = structuredClone(project);
    const conversion = convertDiagram(project, 'state-machine', 'sequence');
    const document = JSON.parse(conversion.file);

    expect(conversion).toMatchObject({ kind: 'sequence', name: project.name });
    expect(document.references).toEqual([expect.objectContaining({ targetDiagramId: 'Prepare' })]);
    expect(document.interactionDefinitions.Prepare.messages).toEqual([expect.objectContaining({
      interaction: 'i1',
      sender: 'OrderService',
      receiver: 'Billing',
    })]);
    expect(document.messages).toEqual([expect.objectContaining({ interaction: 'i3' })]);
    expect(project).toEqual(original);
  });

  it.each([
    ['state-machine', 'activity'], ['activity', 'state-machine'],
    ['state-machine', 'sequence'], ['sequence', 'state-machine'],
    ['activity', 'sequence'], ['sequence', 'activity'],
  ] as const)('converts a context-only reference from %s to %s', (from, to) => {
    const project = {
      ...orderPreparation,
      source: 'System = ref Prepare',
      context: {
        ...orderPreparation.context,
        definitions: { Prepare: { kind: 'SMD', source: 'i1 . C' } },
      },
    };
    const converted = convertDiagram(project, from, to);
    expect(converted.kind).toBe(to);
    const document = JSON.parse(converted.file);
    expect(document).toBeTruthy();
    if (to === 'sequence') {
      expect(document.references).toEqual(expect.arrayContaining([expect.objectContaining({ targetDiagramId: 'Prepare' })]));
      expect(document.interactionDefinitions.Prepare.messages).toEqual(expect.arrayContaining([expect.objectContaining({ interaction: 'i1' })]));
    }
  });

  it('uses interaction participant context to convert SD weak sequencing safely', () => {
    const project = { ...orderPreparation, source: 'System = i1 seq i2 . C' };
    const original = structuredClone(project);
    const converted = convertDiagram(project, 'sequence', 'activity');
    expect(converted.kind).toBe('activity');
    expect(JSON.parse(converted.file).meta.source).toBe('System = (i1 . i2) . C');
    expect(project).toEqual(original);
  });

  it('expands independent SD weak-sequence interactions to all legal AD orders', () => {
    const project = {
      name: 'Independent interactions',
      source: 'System = i1 seq i2 . C',
      context: {
        participants: ['Client', 'Ledger', 'Stock', 'Courier'],
        interactions: {
          i1: { from: 'Client', to: 'Ledger' },
          i2: { from: 'Stock', to: 'Courier' },
        },
      },
    };
    const original = structuredClone(project);
    const converted = convertDiagram(project, 'sequence', 'activity');
    expect(JSON.parse(converted.file).meta.source).toBe('System = ((i1 . i2) alt (i2 . i1)) . C');
    expect(project).toEqual(original);
  });

  it('rejects activity object flows before constructing a target and preserves the original project', () => {
    const project = {
      ...orderPreparation,
      context: {
        ...orderPreparation.context,
        objectFlows: [{ from: 'i1', to: 'i3', object: 'Order' }],
      },
    };
    const original = structuredClone(project);
    expect(() => convertDiagram(project, 'activity', 'state-machine'))
      .toThrow(/AD → SMD: Object flows cannot be represented/);
    expect(project).toEqual(original);
  });

  it.each([
    ['direct', 'System = ref System', 'System → System'],
    ['indirect', 'A = ref B\nB = ref A', 'A → B → A'],
  ])('rejects %s recursion before building a target', (_kind, source, cycle) => {
    const project = { ...orderPreparation, source };
    const original = structuredClone(project);
    const build = vi.spyOn(flow, 'flowDocument');
    try {
      expect(() => convertDiagram(project, 'state-machine', 'activity'))
        .toThrow(`SMD → AD: Recursive references (${cycle}) cannot be expanded into a finite diagram.`);
      expect(build).not.toHaveBeenCalled();
      expect(project).toEqual(original);
    } finally {
      build.mockRestore();
    }
  });

  it('converts a named SMD alternative to an SD combined fragment', () => {
    const source = 'Prepare = i1 . C\nWrap = ((ref Prepare) alt (i2 . C))\nSystem = ref Wrap >> (i3 . C)';
    const project = { ...orderPreparation, source };
    const original = structuredClone(project);
    const model = JSON.parse(convertDiagram(project, 'state-machine', 'sequence').file);
    expect(model.interactionDefinitions).toMatchObject({
      Wrap: { references: [{ targetDiagramId: 'Prepare', parentOperandIndex: 0 }],
        fragments: [{ type: 'alt', operands: [{ members: [{ kind: 'ref' }] }, { members: [{ kind: 'message' }] }] }] },
      Prepare: { messages: [{ interaction: 'i1' }] },
    });
    const missing = { ...project, source: source.replace('i1', 'unknownInteraction') };
    expect(() => convertDiagram(missing, 'state-machine', 'sequence')).toThrow();
    expect(project).toEqual(original);
  });

  it('uses the structural rules for capability lookup and validated target equations', () => {
    expect(CAPABILITY_MATRIX.SMD.AD.parallel).toEqual({ supported: true, preserves: false });
    expect(CAPABILITY_MATRIX.SMD.AD.extension).toEqual({ supported: false, preserves: false });
    const result = convertSource('System = (i1 . C) par (i2 . C)', 'SMD', 'AD');
    expect(result.status).toBe('success');
    expect(result.output).toContain('fork');
    expect(result.targetAst?.equations.map(({ name }) => name)).toEqual(['System']);
  });
});
