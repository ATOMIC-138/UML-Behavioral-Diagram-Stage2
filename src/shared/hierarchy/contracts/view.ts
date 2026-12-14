// Owners: A3 (focus and selection), F3 (expansion), I3 (visibility).
import type { EntityId, HierarchyId } from './types';

export interface HierarchyViewState {
  readonly currentId: HierarchyId | null;
  readonly selectedId: EntityId | null;
  /** Missing keys use the adapter's default; false is an explicit collapse. */
  readonly expansion: Readonly<Partial<Record<HierarchyId, boolean>>>;
}
