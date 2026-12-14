// Owner: F1. Document-scoped IDs; separate entity kinds even if a native ID is reused.
export type DiagramKind = 'smd' | 'activity' | 'sequence';
export type HierarchyId = `${DiagramKind}:hierarchy:${string}`;
export type MemberId = `${DiagramKind}:member:${string}`;
export type EntityId = HierarchyId | MemberId;
export type NativeMetadata = Readonly<Record<string, unknown>>;

export interface HierarchyNode {
  readonly id: HierarchyId;
  readonly nativeId: string;
  readonly kind: string;
  readonly parentId: HierarchyId | null;
  readonly directMemberIds: readonly MemberId[];
  /** Non-owning references such as lifelines, entries or boundary edges. */
  readonly metadata: NativeMetadata;
}

export interface HierarchyMember {
  readonly id: MemberId;
  readonly nativeId: string;
  readonly kind: string;
  readonly metadata: NativeMetadata;
}

export interface HierarchyCapabilities {
  readonly create: readonly ('rooted' | 'enclosing' | 'nested')[];
  readonly reparent: boolean;
  readonly editMembership: boolean;
  readonly ungroup: boolean;
  readonly deleteNativeMember: boolean;
  readonly nativeCollapse: boolean;
  readonly nativeNavigation: boolean;
}

export interface HierarchySnapshot {
  readonly diagram: DiagramKind;
  readonly documentKey: string;
  readonly revision: string;
  readonly nodes: readonly HierarchyNode[];
  readonly members: readonly HierarchyMember[];
  readonly capabilities: HierarchyCapabilities;
  readonly metadata: NativeMetadata;
}
