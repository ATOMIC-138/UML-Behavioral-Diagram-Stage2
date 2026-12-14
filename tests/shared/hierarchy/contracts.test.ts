import { describe, expect, expectTypeOf, test, vi } from 'vitest';
import type { HierarchyId, MemberId } from '../../../src/shared/hierarchy/contracts/types';
import type { NormalizationInput } from '../../../src/shared/hierarchy/core/normalization';
import type { ErrorDiagnostic, Result } from '../../../src/shared/hierarchy/validation/diagnostics';
import type { TransactionDependencies } from '../../../src/shared/hierarchy/validation/transactions';
import { diagrams, hierarchyFixture } from './fixtures';
import { mockDiagnostics, mockMutation, mockNormalization, mockRules, mockStructure, mockTransaction } from './mocks';

describe('Task 3 Base contracts and test doubles', () => {
  test.each(diagrams)('%s fixture shares shape but scopes native IDs', (diagram) => {
    const { ids, snapshot } = hierarchyFixture(diagram);
    expectTypeOf<HierarchyId>().not.toEqualTypeOf<MemberId>();
    expect(snapshot.nodes[0].nativeId).toBe(snapshot.members[0].nativeId);
    expect(ids.outer).not.toBe(ids.first);
    expect(ids.outer).toMatch(new RegExp('^' + diagram + ':hierarchy:'));
    expect(snapshot.nodes[2].parentId).toBe(ids.middle);
    expect(snapshot.nodes[3].directMemberIds).toEqual([]);
  });

  test('legacy missing parent and explicit root can both be represented', () => {
    const { snapshot } = hierarchyFixture('sequence');
    const [root, child] = snapshot.nodes;
    const node = { id: child.id, nativeId: child.nativeId, kind: child.kind, metadata: child.metadata };
    const input: NormalizationInput = {
      legacyParentInference: 'strict-membership',
      source: { ...snapshot, nodes: [
        { ...root, membership: { kind: 'recursive', ids: root.directMemberIds } },
        { ...node, membership: { kind: 'direct', ids: child.directMemberIds } },
      ] },
    };
    const api = mockNormalization();
    api.normalize.mockReturnValue({ ok: true, value: snapshot });
    expect(input.source.nodes[0].parentId).toBeNull();
    expect(Object.hasOwn(input.source.nodes[1], 'parentId')).toBe(false);
    expect(api.normalize(input)).toEqual({ ok: true, value: snapshot });
  });

  test('transaction collaborators can be isolated and failure keeps test data unchanged', () => {
    const { snapshot } = hierarchyFixture('activity');
    const document = Object.freeze({ native: 'original' });
    const diagnostic: ErrorDiagnostic = { code: 'STALE_REVISION', severity: 'error', source: 'transaction', message: 'Revision changed', ids: [] };
    const failure: Result<typeof document> = { ok: false, error: diagnostic };
    const dependencies = {
      mutations: mockMutation(), structure: mockStructure(), diagnostics: mockDiagnostics(),
      rules: mockRules<typeof document>({ unrelatedMembership: 'disjoint' }),
      stage: vi.fn<TransactionDependencies<typeof document>['stage']>(),
    } satisfies TransactionDependencies<typeof document>;
    const transaction = mockTransaction<typeof document>();
    const draft = { original: document, base: snapshot, operations: [] };
    transaction.begin.mockReturnValue({ ok: true, value: draft });
    transaction.commit.mockReturnValue(failure);
    expect(transaction.begin(document, snapshot)).toEqual({ ok: true, value: draft });
    expect(transaction.commit(draft, '1')).toBe(failure);
    expect(transaction.commit).toHaveBeenCalledWith(draft, '1');
    expect(dependencies.stage).not.toHaveBeenCalled();
    expect(document.native).toBe('original');
  });

  test('unconfigured mocks fail immediately', () => {
    const { snapshot } = hierarchyFixture('smd');
    expect(() => mockStructure().validate(snapshot, { unrelatedMembership: 'allow' })).toThrow(/Configure the hierarchy mock/);
  });
});
