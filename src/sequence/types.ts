import type { ProcessAlgebraMeta } from '../shared/diagramContract';
import type { Occurrence } from '../shared/namedViews/types';
import type { ReturnView } from './editor/occurrence';

export type SequenceTarget = { kind: string; id: string; end?: 'send' | 'receive' | 'start' | 'finish' };
export interface SequenceExtensionRecord {
  kind: string;
  id: string;
  scope?: SequenceTarget;
  targets?: SequenceTarget[];
  frameId?: string;
  contents?: SequenceTarget[];
  guard?: string;
  [property: string]: unknown;
}
type SequenceMeta = ProcessAlgebraMeta & { afo?: { version: 1; revision?: string; records: SequenceExtensionRecord[] } };

export interface SequenceLifeline {
  instanceId?: string;
  instanceName?: string;
  typeId?: string;
  typeName?: string;
  id: string;
  label?: string;
  role?: string;
  x: number;
}

export interface SequenceMessage {
  siteId?: string;
  usageId?: string;
  replyToUsageId?: string;
  returnedValues?: string[];
  resultBindings?: string[];
  asyncKind?: 'call' | 'signal';
  signalRefId?: string;
  operationRefId?: string;
  payload?: string[];
  arguments?: string[];

  id: string;
  interaction: string;
  label?: string;
  sender: string;
  receiver: string;
  type?: string;
  guard?: string;
  y: number;
}

export interface SequenceOperandMember {
  kind: 'message' | 'fragment' | 'ref';
  id: string;
}

export interface SequenceFragmentOperand {
  id?: string;
  guard?: string;
  messageIds?: string[];
  /** Ordered direct contents; messageIds remains the recursive compatibility projection. */
  members?: SequenceOperandMember[];
  dividerY?: number;
}

export interface SequenceFragment {
  id: string;
  parentId?: string | null;
  parentFragmentId?: string | null;
  parentOperandIndex?: number;
  type: string;
  origin?: string;
  label?: string;
  guard?: string;
  headerNote?: string;
  /** Omitted bounds are distinct from explicit zero and unlimited maximum (*). */
  loopBounds?: { min?: string; max?: string };
  x: number;
  y: number;
  width: number;
  height: number;
  messageIds?: string[];
  interactions?: string[];
  lifelineIds?: string[];
  operands?: SequenceFragmentOperand[];
  dividers?: number[];
}

export interface SequenceLayoutCost {
  total: number;
  fragmentWidth: number;
  messageLength: number;
  unwantedLifelines: number;
}

export interface SequenceNavigation {
  frames: Record<string, string>;
  depth: 1 | 2 | 3 | null;
  viewport: { zoom: number; panX: number; panY: number };
  externalContext: boolean;
  localLayouts: Record<string, SequenceLayoutModel>;
}
export interface SequenceNavigationContext {
  parentTitle: string;
  fragment: string | null;
  bindings: Array<[string, string]>;
}
export interface SequenceLayoutModel {
  navigation?: SequenceNavigation;
  interactionDefinitions?: Record<string, SequenceRawDiagram | SequenceLayoutModel>;
  navigationContext?: SequenceNavigationContext;
  navigationOrigin?: { source: SequenceLayoutModel; path: Occurrence };
  navigationViewKey?: string;
  format?: string;
  version?: number;
  diagramId: string;
  title?: string;
  showFrame?: boolean;
  savedAt?: string;
  imported?: boolean;
  meta?: SequenceMeta;
  lifelines: SequenceLifeline[];
  messages: SequenceMessage[];
  fragments: SequenceFragment[];
  references?: Array<Record<string, unknown>>;
  activations?: Array<Record<string, unknown>>;
  notes?: Array<Record<string, unknown>>;
  layoutMeta?: {
    orderingMethod?: string;
    cost?: SequenceLayoutCost;
  };
}

export interface SequenceRawDiagram {
  interactionDefinitions?: Record<string, SequenceRawDiagram | SequenceLayoutModel>;
  diagramId: string;
  title?: string;
  meta?: SequenceMeta;
  lifelines: Array<string | { id: string; label?: string; role?: string }>;
  messages: Array<Record<string, unknown>>;
  fragments?: Array<Record<string, unknown>>;
  references?: Array<Record<string, unknown>>;
  activations?: Array<Record<string, unknown>>;
  notes?: Array<Record<string, unknown>>;
}

export interface SequenceDemoPreset {
  id: string;
  name: string;
  raw: SequenceRawDiagram;
}

export interface SequenceEditorHandle {
  editFeature?: (change: (draft: SequenceLayoutModel) => void) => boolean;
  getFocusPath: () => Occurrence;
  getReturnViews: () => ReturnView[];
  restoreFocus: (path: Occurrence, trail?: readonly ReturnView[]) => void;
  locate: (path: Occurrence) => void;
  back: () => void;
  setDepth: (depth: SequenceNavigation['depth']) => void;
  setShowFrame: (visible: boolean) => void;
  setLocalX: (diagramId: string, lifeline: string, x: number) => void;
  restoreViewport: (view: SequenceNavigation['viewport']) => void;
  setExternalContext: (visible: boolean) => void;
  getModel: () => SequenceLayoutModel;
  setModel: (nextModel: SequenceLayoutModel) => void;
  exportSvg: () => string;
  deactivate: () => void;
  getScale: () => number;
  setScale: (scale: number) => number;
  fitToContainer: () => number;
  openAddLifeline: () => void;
  openAddMessage: () => void;
  startDrawMode: (type: string) => void;
  destroy: () => void;
}
