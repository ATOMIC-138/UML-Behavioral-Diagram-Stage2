/**
 * An IBD view: presentation only. It names the context block and stores what is visible and where —
 * never structural meaning. Occurrences are identified by their ID path from the context
 * (`R1/P1` = port P1 shown on role R1), so two uses of one declaration keep separate geometry.
 */
import type { Id } from './types';
import type { Point } from '../../types/graph';

export const PORT_SIDES = ['left', 'right', 'top', 'bottom'] as const;
export type PortSide = (typeof PORT_SIDES)[number];

export type CompartmentKind = 'values' | 'parts' | 'references' | 'operations' | 'constraints' | 'behaviors' | 'flows';
/** Compartments offered on parts and the frame, and on an enlarged port symbol. */
export const PART_COMPARTMENTS: CompartmentKind[] = ['values', 'parts', 'references', 'operations', 'constraints', 'behaviors'];
export const PORT_COMPARTMENTS: CompartmentKind[] = ['flows', 'values', 'parts', 'operations'];

export interface IbdView {
  id: Id;
  /** Diagram name, distinct from the context block's name. */
  name: string;
  contextId: Id;
  /** Occurrence keys hidden in this view (their declarations and connections remain). */
  hidden: string[];
  /** Part occurrences showing their internal structure; port occurrences showing nested ports. */
  expanded: string[];
  /** Compartments shown per occurrence key ('' = the context frame). */
  compartments: Record<string, CompartmentKind[]>;
  /**
   * Part centers and optional sizes. Top-level parts: world coordinates. Nested parts: relative to the
   * containing part box's top-left corner, so moving a part moves its contents.
   */
  layout: Record<string, { x: number; y: number; width?: number; height?: number }>;
  /** Port side and position along it (0..1). */
  ports: Record<string, { side: PortSide; offset?: number }>;
  /** Connector bend points (world), keyed by connector occurrence key. */
  bends: Record<string, Point[]>;
  /** Label offsets keyed by occurrence key (connectors, item flows, ports). */
  labels: Record<string, { dx: number; dy: number }>;
  [extra: string]: unknown;
}

export const pathKey = (path: Id[]) => path.join('/');
export const keyPath = (key: string): Id[] => (key ? key.split('/') : []);

/** Connector occurrence key: the occurrence that owns it ('' = the context) and the connector ID. */
export const connectorKey = (prefix: Id[], connectorId: Id) => `${pathKey(prefix)}#${connectorId}`;

export function newView(id: Id, contextId: Id, name = ''): IbdView {
  return { id, name, contextId, hidden: [], expanded: [], compartments: {}, layout: {}, ports: {}, bends: {}, labels: {} };
}

/** Hidden when the key or one of its ancestors is hidden. */
export function isHiddenIn(view: IbdView, key: string): boolean {
  return view.hidden.some((h) => key === h || key.startsWith(`${h}/`));
}

/** Drops geometry and visibility choices (used by "regenerate from the library"). */
export function withoutGeometry(view: IbdView): IbdView {
  return { ...view, layout: {}, ports: {}, bends: {}, labels: {} };
}
