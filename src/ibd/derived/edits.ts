/**
 * IBD view edits (presentation only: one view, never structure) and container helpers.
 * Structural edits go through the canonical library — see src/ibd/canonical.ts.
 */
import type { Id, IbdModel } from './types';
import type { Point } from '../../types/graph';
import type { IbdScene } from './generate';
import { keyPath, pathKey, type CompartmentKind, type IbdView, type PortSide } from './view';

// ------------------------------------------------------------------------------------------------
// Containers: an occurrence path's owning context
// ------------------------------------------------------------------------------------------------

/**
 * The block owning a structure seen at `containerKey` ('' = the view's context; else the part
 * occurrence's type). New parts and connectors inside an expanded part are declared on its type.
 */
export function containerType(lib: IbdModel, view: IbdView, containerKey: string): Id | null {
  if (!containerKey) return view.contextId;
  const last = keyPath(containerKey).at(-1)!;
  return lib.properties.find((p) => p.id === last)?.typeId ?? null;
}

/** Deepest expanded part occurrence containing both keys ('' = the context). */
export function commonContainer(scene: IbdScene, a: string, b: string): string {
  const pa = keyPath(a);
  const pb = keyPath(b);
  let n = 0;
  while (n < pa.length && n < pb.length && pa[n] === pb[n]) n++;
  for (let k = n; k > 0; k--) {
    const key = pathKey(pa.slice(0, k));
    const part = scene.parts.find((p) => p.key === key);
    // The container must be an expanded part strictly above both ends.
    if (part?.expanded && k < pa.length && k < pb.length) return key;
  }
  return '';
}

// ------------------------------------------------------------------------------------------------
// Presentation edits (one view)
// ------------------------------------------------------------------------------------------------

const toggle = (list: string[], key: string, on: boolean) => (on ? [...new Set([...list, key])] : list.filter((k) => k !== key));

export const hideInView = (view: IbdView, key: string): IbdView => ({ ...view, hidden: toggle(view.hidden, key, true) });
export const showInView = (view: IbdView, key: string): IbdView => ({ ...view, hidden: toggle(view.hidden, key, false) });
export const setExpanded = (view: IbdView, key: string, on: boolean): IbdView => ({ ...view, expanded: toggle(view.expanded, key, on) });

export function setCompartment(view: IbdView, key: string, kind: CompartmentKind, on: boolean): IbdView {
  const current = view.compartments[key] ?? [];
  const next = on ? [...new Set([...current, kind])] : current.filter((k) => k !== kind);
  return { ...view, compartments: { ...view.compartments, [key]: next } };
}

/** Moves a part occurrence to a world-space center (stored relative to its containing part). */
export function movePart(view: IbdView, scene: IbdScene, key: string, center: Point): IbdView {
  const part = scene.parts.find((p) => p.key === key);
  if (!part) return view;
  const parent = part.parentKey ? scene.parts.find((p) => p.key === part.parentKey) : undefined;
  const rel = parent ? { x: center.x - parent.box.x, y: center.y - parent.box.y } : center;
  const stored = view.layout[key];
  return { ...view, layout: { ...view.layout, [key]: { ...stored, x: rel.x, y: rel.y } } };
}

/** Stores the current automatic positions so later refreshes keep them. */
export function pinLayout(view: IbdView, scene: IbdScene): IbdView {
  const layout = { ...view.layout };
  for (const part of scene.parts) {
    if (layout[part.key]) continue;
    const parent = part.parentKey ? scene.parts.find((p) => p.key === part.parentKey) : undefined;
    const cx = part.box.x + part.box.width / 2;
    const cy = part.box.y + part.box.height / 2;
    layout[part.key] = parent ? { x: cx - parent.box.x, y: cy - parent.box.y } : { x: cx, y: cy };
  }
  return { ...view, layout };
}

/** Moves a port occurrence to the nearest border of its owner at `point` (this occurrence only). */
export function movePort(view: IbdView, scene: IbdScene, key: string, point: Point): IbdView {
  const portOcc = scene.ports.find((p) => p.key === key);
  if (!portOcc || portOcc.parentPortKey) return view;
  const box = portOcc.ownerKey ? scene.parts.find((p) => p.key === portOcc.ownerKey)?.box : scene.frame;
  if (!box) return view;
  const distances: Record<PortSide, number> = {
    left: Math.abs(point.x - box.x),
    right: Math.abs(point.x - (box.x + box.width)),
    top: Math.abs(point.y - box.y),
    bottom: Math.abs(point.y - (box.y + box.height)),
  };
  const side = (Object.entries(distances).sort((a, b) => a[1] - b[1])[0][0]) as PortSide;
  const clamp = (v: number) => Math.min(0.95, Math.max(0.05, v));
  const offset = side === 'left' || side === 'right' ? clamp((point.y - box.y) / box.height) : clamp((point.x - box.x) / box.width);
  return { ...view, ports: { ...view.ports, [key]: { side, offset } } };
}

export function setPortSide(view: IbdView, key: string, side: PortSide): IbdView {
  return { ...view, ports: { ...view.ports, [key]: { side } } };
}

export function moveLabel(view: IbdView, key: string, dx: number, dy: number): IbdView {
  return { ...view, labels: { ...view.labels, [key]: { dx, dy } } };
}

/**
 * Drags the connector line at `from` to `to`: moves the bend there, else inserts one in the nearest
 * segment. The other corners of the current route are kept.
 */
export function dragBend(view: IbdView, scene: IbdScene, key: string, from: Point, to: Point): IbdView {
  const occ = scene.connectors.find((c) => c.key === key);
  if (!occ) return view;
  const bends = occ.points.slice(1, -1).map((p) => ({ ...p }));
  const near = bends.findIndex((p) => Math.hypot(p.x - from.x, p.y - from.y) <= 12);
  if (near >= 0) bends[near] = to;
  else {
    const distance = (a: Point, b: Point) => {
      const length2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const t = length2 ? Math.min(1, Math.max(0, ((from.x - a.x) * (b.x - a.x) + (from.y - a.y) * (b.y - a.y)) / length2)) : 0;
      return Math.hypot(from.x - a.x - t * (b.x - a.x), from.y - a.y - t * (b.y - a.y));
    };
    let segment = 0;
    for (let i = 1; i < occ.points.length - 1; i++) {
      if (distance(occ.points[i], occ.points[i + 1]) < distance(occ.points[segment], occ.points[segment + 1])) segment = i;
    }
    bends.splice(segment, 0, to);
  }
  return setBends(view, key, bends);
}

/** Resizes a part, keeping its top-left corner; the box never gets smaller than its contents. */
export function resizePart(view: IbdView, scene: IbdScene, key: string, width: number, height: number): IbdView {
  const part = scene.parts.find((p) => p.key === key);
  if (!part) return view;
  const parent = part.parentKey ? scene.parts.find((p) => p.key === part.parentKey) : undefined;
  const w = Math.max(20, width);
  const h = Math.max(20, height);
  const x = part.box.x + w / 2 - (parent?.box.x ?? 0);
  const y = part.box.y + h / 2 - (parent?.box.y ?? 0);
  return { ...view, layout: { ...view.layout, [key]: { x, y, width: w, height: h } } };
}

export function setBends(view: IbdView, connectorKey: string, bends: Point[] | null): IbdView {
  const next = { ...view.bends };
  if (bends) next[connectorKey] = bends;
  else delete next[connectorKey];
  return { ...view, bends: next };
}
