/**
 * Shared Graph, Layout, Metrics, and Serialization contracts.
 *
 * Strictly separates semantic graph structure from layout coordinates so that:
 * - UnderlyingGraph holds complete original hierarchy, coordinates, and waypoints.
 * - VisibleGraph is a pure projection derived from UnderlyingGraph + collapsed states.
 */
import type { TransitionLabelFields } from './transitionLabel';

export interface Point {
  x: number;
  y: number;
}

export type UmlVertexKind = 'state' | 'submachine' | 'final' | 'pseudostate';

export type PseudostateKind =
  | 'initial'
  | 'choice'
  | 'junction'
  | 'fork'
  | 'join'
  | 'shallowHistory'
  | 'deepHistory'
  | 'entryPoint'
  | 'exitPoint'
  | 'terminate';

export interface StateBehaviors {
  entry?: string[];
  do?: string[];
  exit?: string[];
  defer?: string[];
  invariant?: string;
  /** Stable Process Library definition IDs, independent of compartment text. */
  processReferences?: Partial<Record<'entry' | 'do' | 'exit', string[]>>;
}

export interface InternalTransition {
  id: string;
  triggers?: string[];
  triggerEvents?: TransitionTrigger[];
  guard?: string;
  effect?: string;
  sourceText?: string;
  sourceInteractionId?: string;
}

export interface SubmachineReference {
  id: string;
  displayName?: string;
  /** Per-usage mapping: local connection-point reference ID -> definition point ID. */
  entryPointBindings?: Record<string, string>;
  exitPointBindings?: Record<string, string>;
}

export type RegionRole = 'composite' | 'orthogonal-region';

export interface UmlDiagnostic {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  elementId?: string;
}

export interface StateNode {
  id: string;
  label?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  regionId: string | null;
  isUserCreated?: boolean;
  umlKind?: UmlVertexKind;
  pseudostateKind?: PseudostateKind;
  behaviors?: StateBehaviors;
  submachine?: SubmachineReference;
  internalTransitions?: InternalTransition[];
  anonymous?: boolean;
  /** Optional UML composite indicator (⊕) shown on a compact state when requested. */
  showCompositeIndicator?: boolean;
  /** Optional process-algebra interaction identifier (Stage 2 shared contract). */
  interaction?: string;
}

export interface TransitionEdge extends TransitionLabelFields {
  id: string;
  source: string;
  target: string;
  label?: string;
  waypoints: Point[];
  isUserCreated?: boolean;
  triggers?: string[];
  triggerEvents?: TransitionTrigger[];
  guard?: string;
  effect?: string;
  sourceText?: string;
  sourceInteractionId?: string;
  protocolContract?: ProtocolTransitionContract;
  /** Local transitions retain their distinct UML semantics. */
  transitionKind?: 'external' | 'local';
  labelOffset?: Point;
}

export type TransitionEventKind = 'call' | 'signal' | 'after' | 'at' | 'when' | 'completion';
export interface TransitionTrigger {
  kind: TransitionEventKind;
  name?: string;
  expression?: string;
  unit?: string;
  arguments?: string[];
  operationRefId?: string;
  signalRefId?: string;
}

export interface ProtocolTransitionContract {
  operationRefId?: string;
  operation?: string;
  precondition?: string;
  postcondition?: string;
}

export type SubmachineDisplayMode = 'expanded' | 'collapsed' | 'faded' | 'hidden' | 'compact';

export interface RegionNode {
  id: string;
  label?: string;
  parentId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  collapsed: boolean;
  /** Presentation only; absent preserves legacy collapse defaults. */
  displayMode?: SubmachineDisplayMode;
  submachineId?: string;
  /** Position of the circular proxy node when collapsed; defaults to region center. */
  collapsedPosition?: Point;
  /** Radius of the circular proxy node when collapsed. */
  collapsedRadius?: number;
  role?: RegionRole;
  behaviors?: StateBehaviors;
  internalTransitions?: InternalTransition[];
  anonymous?: boolean;
  separatorSegments?: [Point, Point][];
}

export interface StateMachineMeta {
  name?: string;
  protocol?: boolean;
  savedAt?: string;
  /** Optional original process-algebra source text for future unified PA integration. */
  source?: string;
  context?: Record<string, unknown>;
  sourceStale?: boolean;
}

export interface StateMachineDocument {
  schemaVersion: '1.0' | '1.1';
  /** True when coordinates are finalized/saved; Load must NEVER auto-relayout if true. */
  layoutApplied: boolean;
  nodes: StateNode[];
  edges: TransitionEdge[];
  regions: RegionNode[];
  metadata?: Record<string, unknown>;
  meta?: StateMachineMeta;
  navigation?: { rootId: string | null; depth: number | null; depthConvention?: 'visible-levels'; showExternalConnections?: boolean; camera?: import('../shared/namedViews/types').Camera };
}

/** Standard external input format (from upstream groups, before initial layout). */
export interface ExternalNodeInput
  extends Pick<
    StateNode,
    'umlKind' | 'pseudostateKind' | 'behaviors' | 'submachine' | 'internalTransitions' | 'anonymous' | 'showCompositeIndicator' | 'interaction'
  > {
  id: string;
  label?: string;
  regionId?: string | null;
  width?: number;
  height?: number;
}

export interface ExternalEdgeInput extends Pick<TransitionEdge, 'triggers' | 'triggerEvents' | 'guard' | 'effect' | 'sourceText' | 'sourceInteractionId' | 'labelOffset' | 'protocolContract' | 'transitionKind'>, TransitionLabelFields {
  id?: string;
  source: string;
  target: string;
  label?: string;
}

export interface ExternalRegionInput extends Pick<RegionNode, 'role' | 'behaviors' | 'internalTransitions' | 'anonymous' | 'separatorSegments' | 'displayMode' | 'submachineId'> {
  id: string;
  label?: string;
  parent?: string | null;
  parentId?: string | null;
  children?: string[];
}

export interface ExternalGraphInput {
  nodes: ExternalNodeInput[];
  edges: ExternalEdgeInput[];
  regions?: ExternalRegionInput[];
  metadata?: Record<string, unknown>;
  meta?: StateMachineMeta;
}

/** Visible projection types rendered by the Interactive Editor. */
export interface VisibleNode {
  external?: { endpointId: string; transitionId: string; internalEndpointId: string; containingRegionId: string; direction: 'incoming' | 'outgoing' };
  opacity?: number;
  coordinateScale?: number;
  id: string;
  label?: string;
  kind: 'state' | 'collapsed-region';
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
  regionId: string | null;
  sourceRegionId?: string;
  isUserCreated?: boolean;
  umlKind?: UmlVertexKind;
  pseudostateKind?: PseudostateKind;
  behaviors?: StateBehaviors;
  submachine?: SubmachineReference;
  internalTransitions?: InternalTransition[];
  anonymous?: boolean;
  showCompositeIndicator?: boolean;
}

export interface VisibleEdge extends TransitionLabelFields {
  coordinateScale?: number;
  opacity?: number;
  isPeripheral?: boolean;
  id: string;
  /** Semantic source/target in UnderlyingGraph (never mutated by collapse). */
  originalSource: string;
  originalTarget: string;
  /** Currently rendered endpoints (redirected to collapsed region proxy if needed). */
  displaySource: string;
  displayTarget: string;
  label?: string;
  waypoints: Point[];
  isRedirected: boolean;
  isUserCreated?: boolean;
  triggers?: string[];
  triggerEvents?: TransitionTrigger[];
  guard?: string;
  effect?: string;
  sourceText?: string;
  sourceInteractionId?: string;
  protocolContract?: ProtocolTransitionContract;
  /** Local transitions retain their distinct UML semantics. */
  transitionKind?: 'external' | 'local';
  labelOffset?: Point;
}

export interface VisibleRegion {
  displayMode?: SubmachineDisplayMode;
  opacity?: number;
  coordinateScale?: number;
  id: string;
  hierarchyBoundary?: boolean;
  label?: string;
  parentId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  role?: RegionRole;
  behaviors?: StateBehaviors;
  internalTransitions?: InternalTransition[];
  anonymous?: boolean;
  separatorSegments?: [Point, Point][];
}

export interface VisibleGraph {
  nodes: VisibleNode[];
  edges: VisibleEdge[];
  regions: VisibleRegion[];
}

/** Layout Engine options & result contracts (Member B). */
export type LayoutDirection = 'LR' | 'TB';

export interface LayoutOptions {
  direction?: LayoutDirection;
  layerSpacing?: number;
  nodeSpacing?: number;
  regionPadding?: number;
  enableCrossingReduction?: boolean;
  crossingSweepIterations?: number;
}

export interface LayoutResult {
  document: StateMachineDocument;
  stats?: {
    reversedEdgeIds: string[];
    dummyNodeCount: number;
    iterationsRun: number;
  };
}

/** Independent objective evaluation metrics (Member A). */
export interface LayoutMetrics {
  edgeCrossings: number;
  nodeOverlaps: number;
  totalEdgeLength: number;
  totalBends: number;
  boundingWidth: number;
  boundingHeight: number;
  boundingArea: number;
  aspectRatio: number;
}

export interface LayoutComparison {
  baseline: LayoutMetrics;
  optimized: LayoutMetrics;
  crossingReductionCount: number;
  crossingReductionPercent: number;
}
