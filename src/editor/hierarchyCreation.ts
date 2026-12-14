import { commitSmdHierarchyChange } from '../shared/hierarchy/adapters/smd/rules';
import type { CreateHierarchyRequest, HierarchyModelApi, HierarchyResult, HierarchyChange } from '../types/hierarchy';
import type { StateMachineDocument } from '../types/graph';

/** O2 integration seam: F1 performs the mutation and F2 owns validation. */
export function createHierarchyFromMenu(
  doc: StateMachineDocument,
  request: CreateHierarchyRequest,
  model: Pick<HierarchyModelApi, 'create'> | null,
): HierarchyResult<HierarchyChange> {
  if (!model) {
    return {
      ok: false,
      error: {
        code: 'COMPLEX_REGION',
        message: 'Hierarchy creation requires the F2 validation API. No changes were made.',
      },
    };
  }
  try {
    const proposed = model.create(structuredClone(doc), request);
    if (!proposed.ok) return proposed;
    const committed = commitSmdHierarchyChange(doc, proposed.value);
    return committed.ok ? { ...committed, diagnostics: proposed.diagnostics } : committed;
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }
}
