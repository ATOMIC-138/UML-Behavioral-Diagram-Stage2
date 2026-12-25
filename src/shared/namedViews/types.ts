/** On-disk contract for version 2 projects.
 * JSON inputs must be validated before these types can be used.
 * All ID strings are nonblank and opaque. No display name is an ID.
 */
export type Kind = 'state-machine' | 'sequence' | 'activity';
export type Other = 'interaction-overview' | 'block-definition' | 'internal-block';
export type Json = string | number | boolean | null | readonly Json[] | Fields;
export type Fields = { readonly [key: string]: Json };
type Point = { readonly x: number; readonly y: number };
export interface Size { readonly width: number; readonly height: number }
export interface Camera {
  readonly scale: number;
  readonly pan: Point;
  readonly canvas: Size;
  readonly center: Point;
  // Offset in CSS px. Only scroll containers affecting the drawing, each counted once.
  readonly scroll: readonly { readonly id: string; readonly offset: Point }[];
}
export type Framing = 'keep-center' | 'original-extent';
export type Mode = 'expanded' | 'collapsed' | 'faded' | 'hidden' | 'compact';
export type Step = readonly ['fragment' | 'ref', string];
export type Occurrence = readonly [readonly ['diagram', string], ...Step[]];
type RegionState = {
  readonly rootId: string | null;
  readonly depth: number | null;
  readonly expansion: Readonly<Record<string, boolean>>;
};
export interface Display {
  'state-machine': RegionState & {
    readonly modes?: Readonly<Record<string, Mode>>;
    readonly depthConvention?: 'visible-levels';
    readonly showExternalConnections?: boolean;
  };
  activity: RegionState;
  sequence: {
    readonly focusPath: Occurrence;
    readonly returnViews?: readonly import('../../sequence/editor/occurrence').ReturnView[];
    readonly depth: 1 | 2 | 3 | null;
    readonly frames: readonly { readonly path: Occurrence; readonly mode: Mode }[];
    readonly showFrame: boolean;
    readonly externalContext: boolean;
  };
}
export interface Presentation<K extends Kind> {
  readonly display: Display[K];
  readonly camera: Camera;
}
type Target<K extends Kind> = {
  readonly kind: K;
  readonly diagramId: string;
  readonly revisionId: string;
};
export type NamedView<K extends Kind = Kind> = {
  [T in K]: Target<T> & Presentation<T> & {
    readonly version: 1;
    readonly id: string;
    readonly name: string;
    readonly projectId: string;
  }
}[K];
export interface ViewFile {
  readonly format: 'uml-named-view';
  readonly version: 1;
  readonly view: NamedView;
}

// Direct projection of the three optional native meta fields. Preserve absence.
export interface ProcessSource {
  readonly source?: string | Fields;
  readonly context?: Fields;
  readonly sourceStale?: boolean;
}
type NativeList = readonly Fields[];
interface Drawings {
  'state-machine': Fields & {
    readonly format: 'state-machine-diagram'; readonly version: 2;
    readonly nodes: NativeList; readonly edges: NativeList; readonly regions: NativeList;
    readonly metadata: Fields & { readonly modelId: string; readonly referenceDefinitions: NativeList };
  };
  sequence: Fields & {
    readonly format: 'sequence-diagram'; readonly version: 1;
    readonly diagramId: string; readonly lifelines: NativeList;
    readonly messages: NativeList; readonly fragments: NativeList;
  };
  activity: Fields & {
    readonly format: 'activity-diagram-layout'; readonly version: 2;
    readonly nodes: NativeList; readonly edges: NativeList; readonly lanes: NativeList;
  };
}
type Layouts<K extends Kind> = K extends 'sequence'
  ? { readonly localLayouts: Readonly<Record<string, Fields>> }
  : { readonly localLayouts?: never };
export type Content<K extends Kind> = {
  readonly drawing: Drawings[K];
  readonly process: ProcessSource;
  // Only external dependencies not already embedded in the native snapshot.
  readonly resources: readonly { readonly libraryId: string; readonly entryId: string; readonly data: Fields }[];
} & Layouts<K>;
export type Revision<K extends Kind = Kind> = {
  [T in K]: Target<T> & Content<T>
}[K];
export type Working<K extends Kind = Kind> = {
  [T in K]: Target<T> & {
    readonly display: Display[T];
    readonly camera: Camera | null; // Legacy load or a tab never measured.
    /** Preserve native SD pan/zoom until a hidden legacy tab has a measurable canvas. */
    readonly unmeasuredViewport?: { readonly zoom: number; readonly panX: number; readonly panY: number };
  }
}[K];
export type ProjectV2 = {
  readonly format: 'uml-behavioral-project';
  readonly version: 2;
  readonly projectId: string;
  readonly activeDiagram: Kind | Other;
  readonly diagrams: {
    readonly 'state-machine': Working<'state-machine'> | { readonly closed: true };
    readonly sequence: Working<'sequence'>;
    readonly activity: Working<'activity'>;
  } & Readonly<Partial<Record<Other, Fields>>>;
  readonly revisions: readonly Revision[];
  readonly views: readonly NamedView[];
  readonly parked: readonly { readonly id: string; readonly work: Working }[];
  readonly sharedLibraries?: Fields;
};

export type Session = Pick<ProjectV2, 'views' | 'parked' | 'projectId' | 'revisions'> & {
  ids: Record<Kind, string>;
  heads: Partial<Record<Kind, Working>>;
  selected: Partial<Record<Kind, string>>;
  lastCamera?: Partial<Record<Kind, Camera>>;
  status: 'clean' | 'dirty' | 'downloaded';
  sharedLibraries?: Fields;
  upgraded: boolean;
};

// Optional workspace extension. Native project snapshots carry the actual document.
export interface LiveView {
  camera: Camera | null;
  focusPath?: Occurrence;
  returnViews?: readonly import('../../sequence/editor/occurrence').ReturnView[];
  hierarchy?: Display['state-machine'];
}
export interface Snapshot {
  revision: Revision;
  work: Working;
}
