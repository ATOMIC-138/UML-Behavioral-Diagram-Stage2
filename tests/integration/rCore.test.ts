import { describe, expect, it } from 'vitest';
import sample from '../../fixtures/rs-order-conversion.smd.json';
import { convertDiagram } from '../../src/conversion/convertDiagram';
import { convertSource } from '../../src/conversion/core/application/workflow';
import { CAPABILITY_MATRIX } from '../../src/conversion/core/converters/capabilities';
import { readProcessAlgebra } from '../../src/conversion/source';

const orderPreparation = readProcessAlgebra('Order preparation', sample.meta)!;

describe('Task 7 R shared conversion core', () => {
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

  it('reports a recognized extension without an equivalent target rule', () => {
    const project = { ...orderPreparation, source: 'System = i1 seq i2 . C' };
    const original = structuredClone(project);
    expect(() => convertDiagram(project, 'sequence', 'activity'))
      .toThrow(/SD → AD: CONVERSION_UNSUPPORTED_CONSTRUCT.*weak_sequence.*no conversion rule/);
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

  it('uses the structural rules for capability lookup and validated target equations', () => {
    expect(CAPABILITY_MATRIX.SMD.AD.parallel).toEqual({ supported: true, preserves: false });
    expect(CAPABILITY_MATRIX.SMD.AD.extension).toEqual({ supported: false, preserves: false });
    const result = convertSource('System = (i1 . C) par (i2 . C)', 'SMD', 'AD');
    expect(result.status).toBe('success');
    expect(result.output).toContain('fork');
    expect(result.targetAst?.equations.map(({ name }) => name)).toEqual(['System']);
  });
});
