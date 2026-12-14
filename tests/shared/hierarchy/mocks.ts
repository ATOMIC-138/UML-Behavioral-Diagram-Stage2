import { vi } from 'vitest';
import type { MutationApi } from '../../../src/shared/hierarchy/core/mutations';
import type { NormalizationApi } from '../../../src/shared/hierarchy/core/normalization';
import type { HierarchyQueries, QueryApi } from '../../../src/shared/hierarchy/core/queries';
import type { DiagnosticsApi } from '../../../src/shared/hierarchy/validation/diagnostics';
import type { StructureApi } from '../../../src/shared/hierarchy/validation/structure';
import type { SemanticRules, TransactionApi } from '../../../src/shared/hierarchy/validation/transactions';
import type { ExpansionApi } from '../../../src/shared/hierarchy/view/expansion';
import type { NavigationApi } from '../../../src/shared/hierarchy/view/navigation';
import type { VisibilityApi } from '../../../src/shared/hierarchy/view/visibility';

function unconfigured(): never {
  throw new Error('Configure the hierarchy mock in the test before calling it.');
}

export function mockNormalization() {
  return { normalize: vi.fn<NormalizationApi['normalize']>(unconfigured) } satisfies NormalizationApi;
}

export function mockDiagnostics() {
  return {
    error: vi.fn<DiagnosticsApi['error']>(unconfigured),
    warning: vi.fn<DiagnosticsApi['warning']>(unconfigured),
  } satisfies DiagnosticsApi;
}

export function mockNavigation() {
  return {
    locate: vi.fn<NavigationApi['locate']>(unconfigured),
    back: vi.fn<NavigationApi['back']>(unconfigured),
    path: vi.fn<NavigationApi['path']>(unconfigured),
    select: vi.fn<NavigationApi['select']>(unconfigured),
    reconcile: vi.fn<NavigationApi['reconcile']>(unconfigured),
  } satisfies NavigationApi;
}

export function mockQueryApi() {
  return { build: vi.fn<QueryApi['build']>(unconfigured) } satisfies QueryApi;
}

export function mockQueries(index: HierarchyQueries['index']) {
  return {
    index,
    parent: vi.fn<HierarchyQueries['parent']>(unconfigured),
    children: vi.fn<HierarchyQueries['children']>(unconfigured),
    memberIds: vi.fn<HierarchyQueries['memberIds']>(unconfigured),
    ancestors: vi.fn<HierarchyQueries['ancestors']>(unconfigured),
    descendants: vi.fn<HierarchyQueries['descendants']>(unconfigured),
    depth: vi.fn<HierarchyQueries['depth']>(unconfigured),
    commonAncestor: vi.fn<HierarchyQueries['commonAncestor']>(unconfigured),
    contains: vi.fn<HierarchyQueries['contains']>(unconfigured),
  } satisfies HierarchyQueries;
}

export function mockTransaction<Native>() {
  return {
    begin: vi.fn<TransactionApi<Native>['begin']>(unconfigured),
    propose: vi.fn<TransactionApi<Native>['propose']>(unconfigured),
    validate: vi.fn<TransactionApi<Native>['validate']>(unconfigured),
    commit: vi.fn<TransactionApi<Native>['commit']>(unconfigured),
    cancel: vi.fn<TransactionApi<Native>['cancel']>(unconfigured),
  } satisfies TransactionApi<Native>;
}

export function mockRules<Native>(structurePolicy: SemanticRules<Native>['structurePolicy']) {
  return {
    structurePolicy,
    validate: vi.fn<SemanticRules<Native>['validate']>(unconfigured),
  } satisfies SemanticRules<Native>;
}

export function mockExpansion() {
  return {
    isExpanded: vi.fn<ExpansionApi['isExpanded']>(unconfigured),
    toggle: vi.fn<ExpansionApi['toggle']>(unconfigured),
    reset: vi.fn<ExpansionApi['reset']>(unconfigured),
    reconcile: vi.fn<ExpansionApi['reconcile']>(unconfigured),
  } satisfies ExpansionApi;
}

export function mockMutation() {
  return { propose: vi.fn<MutationApi['propose']>(unconfigured) } satisfies MutationApi;
}

export function mockStructure() {
  return { validate: vi.fn<StructureApi['validate']>(unconfigured) } satisfies StructureApi;
}

export function mockVisibility() {
  return {
    project: vi.fn<VisibilityApi['project']>(unconfigured),
    clearHiddenSelection: vi.fn<VisibilityApi['clearHiddenSelection']>(unconfigured),
  } satisfies VisibilityApi;
}
