// Owners: A3 (focus and selection), F3 (expansion), I3 (visibility).
import type { EntityId, HierarchyId } from './types';

export interface HierarchyViewState {
  /** Optional SMD scope, separate from keyboard focus. Undefined uses native collapse defaults. */
  readonly visibleRoot?: string | null;
  readonly depth?: number | null;
  readonly depthConvention?: 'visible-levels';
  readonly displayModes?: Readonly<Record<string, import('../../../types/graph').SubmachineDisplayMode>>;
  readonly showExternalConnections?: boolean;
  readonly currentId: HierarchyId | null;
  readonly selectedId: EntityId | null;
  /** Missing keys use the adapter's default; false is an explicit collapse. */
  readonly expansion: Readonly<Partial<Record<HierarchyId, boolean>>>;
}
