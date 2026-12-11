import type {
  RegionNode,
  StateMachineDocument,
  StateNode,
  TransitionEdge,
} from './graph';

export type StateId = StateNode['id'];
export type TransitionId = TransitionEdge['id'];
export type RegionId = RegionNode['id'];

/** Stored in StateMachineDocument.metadata.task2Hierarchy. */
export interface HierarchyMetadata {
  readonly entryByRegionId: Readonly<Record<RegionId, StateId>>;
  readonly paStatus: 'pending' | 'synchronized';
}

export interface Membership {
  readonly entryStateId: StateId;
  readonly memberStateIds: readonly StateId[];
}

/** Derived semantic view. Display geometry lives in RegionNode. */
export interface HierarchyRegion extends Membership {
  readonly id: RegionId;
  readonly parentId: RegionId | null;
  readonly childRegionIds: readonly RegionId[];
  readonly incomingTransitionIds: readonly TransitionId[];
  readonly outgoingTransitionIds: readonly TransitionId[];
}

export interface HierarchyDiagnostic {
  readonly code:
    | 'UNKNOWN_ID'
    | 'INVALID_MEMBERSHIP'
    | 'SIDE_ENTRY'
    | 'PARENT_BOUNDARY'
    | 'PARTIAL_OVERLAP'
    | 'DISCONNECTED'
    | 'COMPLEX_REGION'
    | 'STALE_SESSION'
    | 'STORAGE_ERROR';
  readonly message: string;
  readonly stateIds?: readonly StateId[];
  readonly transitionIds?: readonly TransitionId[];
  readonly regionIds?: readonly RegionId[];
}

export type HierarchyResult<T> =
  | { readonly ok: true; readonly value: T; readonly diagnostics?: readonly HierarchyDiagnostic[] }
  | { readonly ok: false; readonly error: HierarchyDiagnostic };

export type CreateHierarchyRequest =
  | { readonly kind: 'rooted'; readonly stateId: StateId }
  | { readonly kind: 'enclosing' | 'nested'; readonly regionId: RegionId };

export interface HierarchyChange {
  readonly doc: StateMachineDocument;
  readonly regionId: RegionId;
}

export interface HierarchyModelApi {
  get(doc: StateMachineDocument, regionId: RegionId): HierarchyResult<HierarchyRegion>;
  create(doc: StateMachineDocument, request: CreateHierarchyRequest): HierarchyResult<HierarchyChange>;
  update(doc: StateMachineDocument, regionId: RegionId, membership: Membership): HierarchyResult<HierarchyChange>;
  remove(doc: StateMachineDocument, regionId: RegionId): HierarchyResult<StateMachineDocument>;
  save(doc: StateMachineDocument): HierarchyResult<string>;
  load(raw: string): HierarchyResult<StateMachineDocument>;
}

export interface RegionScope {
  readonly parentId: RegionId | null;
  /** Existing region being replaced during validation. */
  readonly regionId?: RegionId;
}

export interface MaximalRegionRequest extends RegionScope {
  readonly entryStateId: StateId;
  /** Enclosing creation must contain this complete region. */
  readonly includeRegionId?: RegionId;
}

export interface MembershipProposal {
  readonly entryStateId: StateId | null;
  readonly memberStateIds: readonly StateId[];
}

export interface RegionValidation {
  readonly entryCandidates: readonly StateId[];
  readonly result: HierarchyResult<Membership>;
}

export interface PaHierarchy {
  readonly regions: readonly HierarchyRegion[];
  readonly status: HierarchyMetadata['paStatus'] | null;
}

export interface RegionValidationApi {
  maximalRegion(doc: StateMachineDocument, request: MaximalRegionRequest): HierarchyResult<Membership>;
  validate(doc: StateMachineDocument, scope: RegionScope, proposal: MembershipProposal): RegionValidation;
  exportForPa(doc: StateMachineDocument): HierarchyResult<PaHierarchy>;
}

export type StateEligibility = 'addable' | 'removable' | 'fixed' | 'unavailable';

export interface MembershipSession {
  readonly baseDocument: StateMachineDocument;
  readonly regionId: RegionId;
  readonly original: Membership;
  readonly proposed: MembershipProposal;
  readonly diagnostics: readonly HierarchyDiagnostic[];
}

export interface MembershipSessionApi {
  begin(doc: StateMachineDocument, regionId: RegionId): HierarchyResult<MembershipSession>;
  toggle(doc: StateMachineDocument, session: MembershipSession, stateId: StateId): HierarchyResult<MembershipSession>;
  eligibility(doc: StateMachineDocument, session: MembershipSession): ReadonlyMap<StateId, StateEligibility>;
  accept(doc: StateMachineDocument, session: MembershipSession): HierarchyResult<HierarchyChange>;
  reject(session: MembershipSession): null;
}
