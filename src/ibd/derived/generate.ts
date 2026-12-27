/**
 * Generates an Internal Block Diagram scene from the Structure Library and a view.
 *
 * Order (task §9): resolve the context's owned and inherited features → place parts (nested ones on
 * demand, stopping at an already visited type) → place ports by role path → resolve connector ends →
 * attach item flows, interfaces and notes. Positions come from the view when stored, else from an
 * automatic layout; refreshing keeps every stored adjustment.
 */
import { textWidth } from '../../editor/umlGeometry';
import {
  type ResolvedFeature,
  classifier,
  effectiveFeatures,
  effectiveFlows,
  featuresOf,
  generalsOf,
  multiplicityText,
  nameOf,
  portDirection,
  redefinedIds,
  resolveRedefined,
  typeLabel,
  usagesOf,
} from './queries';
import type { Classifier, Connector, FlowDirection, Id, ItemFlow, Port, Property, IbdModel } from './types';
import type { Point } from '../../types/graph';
import { connectorKey, isHiddenIn, pathKey, PORT_SIDES, type IbdView, type PortSide } from './view';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PartOccurrence {
  key: string;
  path: Id[];
  property: Property;
  type?: Classifier;
  inheritedFrom?: Id;
  parentKey: string | null;
  depth: number;
  box: Box;
  label: string;
  multiplicity: string;
  /** Internal structure shown inside the box. */
  expanded: boolean;
  /** The type has internal parts that could be shown. */
  hasInternals: boolean;
  /** Expansion stopped: the type already appears among this occurrence's ancestors. */
  recursive: boolean;
  compartments: Array<{ title: string; lines: string[] }>;
  usageCount: number;
}

export interface PortOccurrence {
  key: string;
  path: Id[];
  port: Port;
  /** '' = the context frame (boundary port). */
  ownerKey: string;
  inheritedFrom?: Id;
  boundary: boolean;
  side: PortSide;
  point: Point;
  /** Nested port: the parent port occurrence. */
  parentPortKey?: string;
  size: number;
  label: string;
  direction: FlowDirection | null;
  expanded: boolean;
  hasNested: boolean;
  provided: string[];
  required: string[];
  usageCount: number;
  /** Interfaces drawn on an assembly connector instead of at this port. */
  assembled: string[];
  /** Compartments shown inside an enlarged symbol, and its box (outside a part, inside the frame). */
  compartments: Array<{ title: string; lines: string[] }>;
  symbol?: Box;
  /** Where connectors and interface symbols attach. */
  attach: Point;
}

export interface ConnectorEndOccurrence {
  /** Full path from the context. */
  path: Id[];
  /** The occurrence drawn for this end: exact, or the nearest visible ancestor when collapsed. */
  key: string;
  exact: boolean;
  point: Point;
}

export interface ItemFlowMarker {
  flow: ItemFlow;
  key: string;
  at: Point;
  /** Direction of travel, in degrees. */
  angle: number;
  label: string;
  labelAt: Point;
}

export interface ConnectorOccurrence {
  key: string;
  prefix: Id[];
  connector: Connector;
  ends: [ConnectorEndOccurrence, ConnectorEndOccurrence];
  points: Point[];
  label: string;
  labelAt: Point;
  endLabels: Array<{ text: string; at: Point }>;
  flows: ItemFlowMarker[];
  /** Delegation joins the owner's boundary port to its inside; every other connector is an assembly. */
  role: 'assembly' | 'delegation';
  /** Interfaces one end provides and the other requires: drawn as a ball in a socket. */
  assemblies: Array<{ name: string; at: Point; labelAt: Point; /** Degrees, from the providing to the requiring end. */ angle: number }>;
  /** Declared connector property: its box, joined to the connector by a dotted line. */
  property?: { id: Id; label: string; box: Box; anchor: Point };
}

export interface NoteOccurrence {
  id: Id;
  box: Box;
  lines: string[];
  kind: 'comment' | 'constraint';
  anchors: Point[];
}

export interface IbdScene {
  contextId: Id;
  context?: Classifier;
  title: string;
  frame: Box;
  headingWidth: number;
  frameCompartments: Array<{ title: string; lines: string[] }>;
  parts: PartOccurrence[];
  ports: PortOccurrence[];
  connectors: ConnectorOccurrence[];
  notes: NoteOccurrence[];
  /** Connectors kept in the model but not drawn (an end is hidden in this view). */
  hiddenConnectors: Id[];
  warnings: string[];
}

const PART_MIN_WIDTH = 150;
const PART_MIN_HEIGHT = 64;
const PORT = 12;
const NESTED_PORT = 9;
const GAP_X = 150;
const GAP_Y = 70;
const PAD = 28;
const HEADER = 34;

const LABEL_FONT = 12;

function labelFor(lib: IbdModel, p: Property): string {
  // Property-specific type: "[Base]" (the local specialization does not change other uses of Base).
  const typeText = p.specificType
    ? `[${typeLabel(lib, p.specificType.baseTypeId)}]`
    : p.typeId ? typeLabel(lib, p.typeId) : p.legacyTypeName ? `${p.legacyTypeName}?` : '';
  const actor = classifier(lib, p.typeId)?.kind === 'actor' ? '«actor» ' : '';
  // An unnamed role shows ": Type" — no invented role name.
  const head = typeText ? (p.name ? `${p.name} : ${typeText}` : `: ${typeText}`) : p.name || ':';
  const bound = p.boundTo?.length ? ` = ${p.boundTo.map((id) => nameOf(lib, id) || id).join('.')}${p.boundMultiplicity ? ` ${multiplicityText(p.boundMultiplicity)}` : ''}` : '';
  if (p.kind !== 'value') return `${actor}${head}${bound}`;
  const unit = classifier(lib, p.typeId)?.unit;
  return `${head}${p.defaultValue ? ` = ${p.defaultValue}` : ''}${unit ? ` [${unit}]` : ''}${bound}`;
}

const portKindStereotype = (p: Port) => (p.kind === 'proxy' ? '«proxy» ' : p.kind === 'full' ? '«full» ' : '');

export function portLabel(lib: IbdModel, p: Port): string {
  const type = p.typeId ? `${p.isConjugated ? '~' : ''}${typeLabel(lib, p.typeId)}` : '';
  const mult = p.multiplicity && !(p.multiplicity.lower === 1 && p.multiplicity.upper === 1) ? ` ${multiplicityText(p.multiplicity)}` : '';
  return `${portKindStereotype(p)}${p.name}${type ? ` : ${type}` : ''}${mult}`;
}

const plainMultiplicity = (m: Property['multiplicity']) => (m && !(m.lower === 1 && m.upper === 1) ? ` ${multiplicityText(m)}` : '');

/** Compartments of a port symbol: its own effective flows (conjugation applied) and its type's features. */
function portCompartments(lib: IbdModel, p: Port, kinds: string[] | undefined) {
  return (kinds ?? []).flatMap((kind) => {
    if (kind === 'flows') {
      return [{ title: 'flow properties', lines: effectiveFlows(lib, p).map(({ flow, direction }) => `${direction} ${flow.name}${flow.typeId ? ` : ${typeLabel(lib, flow.typeId)}` : ''}`) }];
    }
    if (kind === 'operations') return [{ title: 'operations', lines: effectiveFeatureLines(lib, p) }];
    return compartmentsFor(lib, p.typeId, [kind]);
  });
}

/** Size of an enlarged port symbol; null for the ordinary square. */
function portSymbolSize(lib: IbdModel, p: Port, kinds: string[] | undefined) {
  const compartments = portCompartments(lib, p, kinds);
  if (!compartments.length) return null;
  const lines = compartments.flatMap((c) => [c.title, ...c.lines]);
  return { compartments, width: Math.max(90, ...lines.map((l) => textWidth(l, 12) + 20)), height: lines.length * 16 + 10 };
}

function compartmentsFor(lib: IbdModel, typeId: Id | null | undefined, kinds: string[] | undefined) {
  if (!kinds?.length || !typeId) return [];
  const out: Array<{ title: string; lines: string[] }> = [];
  for (const kind of kinds) {
    if (kind === 'values') {
      const lines = featuresOf(lib, typeId, 'properties')
        .filter(({ record }) => record.kind === 'value')
        .map(({ record, inheritedFrom }) => `${inheritedFrom ? '^' : ''}${labelFor(lib, record)}`);
      out.push({ title: 'values', lines });
    } else if (kind === 'parts' || kind === 'references') {
      out.push({
        title: kind,
        lines: featuresOf(lib, typeId, 'properties')
          .filter(({ record }) => record.kind === (kind === 'parts' ? 'part' : 'reference'))
          .map(({ record, inheritedFrom }) => `${inheritedFrom ? '^' : ''}${labelFor(lib, record)}${plainMultiplicity(record.multiplicity)}`),
      });
    } else if (kind === 'operations') {
      out.push({
        title: 'operations',
        lines: featuresOf(lib, typeId, 'operations').map(({ record }) =>
          `${record.kind === 'reception' ? '«signal» ' : ''}${record.name}(${(record.parameters ?? [])
            .filter((p) => p.direction !== 'return')
            .map((p) => `${p.name}${p.typeId ? ` : ${typeLabel(lib, p.typeId)}` : ''}`)
            .join(', ')})`),
      });
    } else if (kind === 'constraints') {
      out.push({ title: 'constraints', lines: (classifier(lib, typeId)?.constraints ?? []).map((c) => `{${c.name ? `${c.name}: ` : ''}${c.expression}}`) });
    } else if (kind === 'behaviors') {
      out.push({
        title: 'behaviors',
        lines: (classifier(lib, typeId)?.behaviors ?? []).map((b) => `${b.classifierBehavior ? '«classifierBehavior» ' : ''}${b.name}`),
      });
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// Parts: tree with sizes (bottom-up), relative positions, then absolute boxes (top-down)
// ------------------------------------------------------------------------------------------------

interface PartNode {
  occurrence: PartOccurrence;
  children: PartNode[];
  /** Center relative to the container (world for top level, parent box top-left for nested). */
  rel: Point;
  width: number;
  height: number;
  portSides: Record<PortSide, number>;
}

/** In → left, out → right (boundary ports too: inputs enter on the left of the frame). */
function defaultSide(direction: FlowDirection | null, boundary: boolean): PortSide {
  if (direction === 'in') return 'left';
  if (direction === 'out') return 'right';
  return boundary ? 'left' : 'right';
}

/**
 * Columns by connection order: a part receiving from another goes to its right. Undirected links keep
 * connected parts in neighbouring columns. Unconnected parts go to the first column.
 */
function autoArrange(nodes: PartNode[], links: Array<{ from: string; to: string; directed: boolean }>, origin: Point, gapX = GAP_X) {
  const ids = nodes.map((n) => n.occurrence.key);
  const column = new Map<string, number>(ids.map((id) => [id, 0]));
  const relax = () => {
    for (let pass = 0; pass < ids.length; pass++) {
      let changed = false;
      for (const link of links) {
        if (!column.has(link.from) || !column.has(link.to) || link.from === link.to) continue;
        const want = column.get(link.from)! + 1;
        if (link.directed && column.get(link.to)! < want && want <= ids.length) {
          column.set(link.to, want);
          changed = true;
        }
      }
      if (!changed) break;
    }
  };
  relax();
  // Undirected: pull isolated-in-column neighbours next to each other.
  for (const link of links) {
    if (link.directed || !column.has(link.from) || !column.has(link.to)) continue;
    if (column.get(link.from) !== column.get(link.to)) continue;
    column.set(link.to, column.get(link.from)! + 1);
    // Keep what the moved part feeds to its right.
    relax();
  }
  const columns = new Map<number, PartNode[]>();
  for (const n of nodes) {
    const c = column.get(n.occurrence.key)!;
    columns.set(c, [...(columns.get(c) ?? []), n]);
  }
  const order = [...columns.keys()].sort((a, b) => a - b);
  let x = origin.x;
  const heights = order.map((c) => columns.get(c)!.reduce((h, n) => h + n.height + GAP_Y, -GAP_Y));
  const tallest = Math.max(0, ...heights);
  const placed = new Map<string, Point>();
  order.forEach((c, i) => {
    const group = columns.get(c)!;
    const width = Math.max(...group.map((n) => n.width));
    let y = origin.y + (tallest - heights[i]) / 2;
    for (const n of group) {
      placed.set(n.occurrence.key, { x: x + width / 2, y: y + n.height / 2 });
      y += n.height + GAP_Y;
    }
    x += width + gapX;
  });
  return placed;
}

const overlaps = (a: Box, b: Box, margin = 8) =>
  a.x < b.x + b.width + margin && b.x < a.x + a.width + margin && a.y < b.y + b.height + margin && b.y < a.y + a.height + margin;

const boxAt = (center: Point, width: number, height: number): Box => ({ x: center.x - width / 2, y: center.y - height / 2, width, height });

export function generateIbd(lib: IbdModel, view: IbdView): IbdScene {
  const warnings: string[] = [];
  const context = classifier(lib, view.contextId);
  const title = `ibd [block] ${context ? typeLabel(lib, context.id) : '(missing block)'}${view.name ? ` [${view.name}]` : ''}`;
  const headingWidth = textWidth(title, 14) + 32;
  if (!context) {
    warnings.push(`The context block ${view.contextId} is not in the library.`);
    return {
      contextId: view.contextId, title, headingWidth, frame: { x: 0, y: 0, width: 600, height: 360 },
      frameCompartments: [], parts: [], ports: [], connectors: [], notes: [], hiddenConnectors: [], warnings,
    };
  }

  const hidden = (key: string) => isHiddenIn(view, key);
  const expanded = new Set(view.expanded);

  // Ports of a type, as occurrences under an owner key (sides / sizes resolved later).
  const portSpecs = (typeId: Id | null | undefined, ownerKey: string, ownerPath: Id[], boundary: boolean) =>
    featuresOf(lib, typeId, 'ports')
      .map(({ record, inheritedFrom }) => ({ record, inheritedFrom, path: [...ownerPath, record.id] }))
      .filter((s) => !hidden(pathKey(s.path)))
      .map((s) => {
        const key = pathKey(s.path);
        const direction = portDirection(lib, s.record);
        const side = view.ports[key]?.side ?? defaultSide(direction, boundary);
        return { ...s, key, ownerKey, boundary, direction, side };
      });

  type PortSpec = ReturnType<typeof portSpecs>[number];
  const portSpecsByOwner = new Map<string, PortSpec[]>();

  // Connectors owned by a type, as (prefix, connector) pairs, for links between children.
  // (A specialization inherits its generals' internal connectors.)
  const connectorsOwnedBy = (typeId: Id) => {
    const owners = new Set<Id>([typeId, ...generalsOf(lib, typeId).map((g) => g.id)]);
    return lib.connectors.filter((c) => owners.has(c.ownerId));
  };

  function buildPart(record: Property, inheritedFrom: Id | undefined, path: Id[], parentKey: string | null, ancestors: Set<Id>, depth: number): PartNode {
    const key = pathKey(path);
    const type = classifier(lib, record.typeId);
    const internal = record.typeId ? featuresOf(lib, record.typeId, 'properties').filter(({ record: r }) => r.kind !== 'value') : [];
    const recursive = !!record.typeId && ancestors.has(record.typeId);
    const isExpanded = expanded.has(key) && internal.length > 0 && !recursive;
    const ports = record.kind === 'value' ? [] : portSpecs(record.typeId, key, path, false);
    portSpecsByOwner.set(key, ports);
    const compartments = compartmentsFor(lib, record.typeId, view.compartments[key]);
    const occurrence: PartOccurrence = {
      key, path, property: record, type, inheritedFrom, parentKey, depth,
      box: { x: 0, y: 0, width: 0, height: 0 },
      label: `${inheritedFrom ? '^' : ''}${labelFor(lib, record)}`,
      multiplicity: record.multiplicity && !(record.multiplicity.lower === 1 && record.multiplicity.upper === 1) ? multiplicityText(record.multiplicity) : '',
      expanded: isExpanded, hasInternals: internal.length > 0, recursive,
      compartments, usageCount: usagesOf(lib, record.id).length,
    };
    if (recursive && expanded.has(key)) warnings.push(`${occurrence.label}: not expanded — its type already appears above it.`);
    const children = isExpanded
      ? internal.filter(({ record: r }) => !hidden(pathKey([...path, r.id])))
          .map(({ record: r, inheritedFrom: from }) => buildPart(r, from, [...path, r.id], key, new Set([...ancestors, record.typeId!]), depth + 1))
      : [];
    const portSides = Object.fromEntries(PORT_SIDES.map((s) => [s, ports.filter((p) => p.side === s).length])) as Record<PortSide, number>;
    const portLabelWidth = Math.max(0, ...ports.map((p) => textWidth(portLabel(lib, p.record), LABEL_FONT)));
    const lines = compartments.flatMap((c) => [c.title, ...c.lines]);
    const textW = Math.max(textWidth(occurrence.label, 14) + 40, ...lines.map((l) => textWidth(l, 12) + 24));
    let width = Math.max(PART_MIN_WIDTH, textW, (Math.max(portSides.top, portSides.bottom) + 1) * (portLabelWidth * 0.6 + 24));
    let height = Math.max(PART_MIN_HEIGHT, (Math.max(portSides.left, portSides.right) + 1) * 26, ...ports.map((p) => (Math.max(portSides.left, portSides.right) + 1) * ((portSymbolSize(lib, p.record, view.compartments[p.key])?.height ?? 0) + 8)), 40 + lines.length * 16);
    if (children.length) {
      // Children are arranged inside, relative to this box's top-left.
      arrange(children, record.typeId ? connectorsOwnedBy(record.typeId) : [], path, { x: PAD + 20, y: HEADER + 12 + lines.length * 16 });
      const right = Math.max(...children.map((c) => c.rel.x + c.width / 2));
      const bottom = Math.max(...children.map((c) => c.rel.y + c.height / 2));
      width = Math.max(width, right + PAD + 20);
      height = Math.max(height, bottom + PAD);
    }
    const stored = view.layout[key];
    if (stored?.width) width = Math.max(width, stored.width);
    if (stored?.height) height = Math.max(height, stored.height);
    return { occurrence, children, rel: { x: 0, y: 0 }, width, height, portSides };
  }

  /** Sets `rel` for the nodes of one container: stored positions first, automatic ones for the rest. */
  function arrange(nodes: PartNode[], connectors: Connector[], prefix: Id[], origin: Point) {
    const keyOf = (path: Id[]) => {
      const first = path[0];
      return pathKey([...prefix, first]);
    };
    const links = connectors.map((c) => {
      const flow = lib.itemFlows.find((f) => f.connectorId === c.id);
      const a = keyOf(c.ends[0].path);
      const b = keyOf(c.ends[1].path);
      const portOf = (end: Connector['ends'][number]) => lib.ports.find((p) => p.id === end.path[end.path.length - 1]);
      const pa = portOf(c.ends[0]);
      const pb = portOf(c.ends[1]);
      const da = pa ? portDirection(lib, pa) : null;
      const db = pb ? portDirection(lib, pb) : null;
      if (flow) return flow.sourceEnd === 0 ? { from: a, to: b, directed: true } : { from: b, to: a, directed: true };
      if (da === 'out' || db === 'in') return { from: a, to: b, directed: true };
      if (da === 'in' || db === 'out') return { from: b, to: a, directed: true };
      return { from: a, to: b, directed: !!c.directed };
    });
    // Room between columns for the facing ports' labels and the item-flow labels on the connector.
    const labelRoom = Math.max(0, ...nodes.flatMap((n) => (portSpecsByOwner.get(n.occurrence.key) ?? []).map((p) => Math.max(textWidth(portLabel(lib, p.record), LABEL_FONT), portSymbolSize(lib, p.record, view.compartments[p.key])?.width ?? 0))));
    const auto = autoArrange(nodes, links, origin, Math.min(460, Math.max(GAP_X, labelRoom * 2 + 90)));
    const placedBoxes: Box[] = [];
    for (const n of nodes) {
      const stored = view.layout[n.occurrence.key];
      if (stored) {
        n.rel = { x: stored.x, y: stored.y };
        placedBoxes.push(boxAt(n.rel, n.width, n.height));
      }
    }
    for (const n of nodes) {
      if (view.layout[n.occurrence.key]) continue;
      let at = auto.get(n.occurrence.key)!;
      // New content goes where nothing manual already is.
      while (placedBoxes.some((b) => overlaps(b, boxAt(at, n.width, n.height)))) at = { x: at.x, y: at.y + GAP_Y };
      n.rel = at;
      placedBoxes.push(boxAt(at, n.width, n.height));
    }
    return nodes;
  }

  const topLevel = featuresOf(lib, context.id, 'properties')
    .filter(({ record }) => !hidden(pathKey([record.id])))
    .map(({ record, inheritedFrom }) => buildPart(record, inheritedFrom, [record.id], null, new Set([context.id]), 0));
  const contextConnectors = connectorsOwnedBy(context.id);
  arrange(topLevel, contextConnectors, [], { x: 120, y: 90 });

  // Absolute boxes, top-down.
  const parts: PartOccurrence[] = [];
  const absolutize = (n: PartNode, origin: Point) => {
    const center = { x: origin.x + n.rel.x, y: origin.y + n.rel.y };
    n.occurrence.box = boxAt(center, n.width, n.height);
    parts.push(n.occurrence);
    for (const child of n.children) absolutize(child, { x: n.occurrence.box.x, y: n.occurrence.box.y });
  };
  for (const n of topLevel) absolutize(n, { x: 0, y: 0 });
  const partByKey = new Map(parts.map((p) => [p.key, p]));

  // ----------------------------------------------------------------------------------------------
  // Frame
  // ----------------------------------------------------------------------------------------------
  const boundarySpecs = portSpecs(context.id, '', [], true);
  portSpecsByOwner.set('', boundarySpecs);
  const frameCompartments = compartmentsFor(lib, context.id, view.compartments['']);
  const allPortLabelWidth = Math.max(60, ...[...portSpecsByOwner.values()].flat().map((p) => textWidth(portLabel(lib, p.record), LABEL_FONT)));
  const symbolWidth = Math.max(0, ...[...portSpecsByOwner.values()].flat().map((p) => portSymbolSize(lib, p.record, view.compartments[p.key])?.width ?? 0));
  const margin = Math.max(Math.min(220, allPortLabelWidth + 40), symbolWidth ? symbolWidth + 60 : 0);
  const topLevelBoxes = parts.filter((p) => p.depth === 0).map((p) => p.box);
  const compLines = frameCompartments.flatMap((c) => [c.title, ...c.lines]);
  const left = Math.min(0, ...topLevelBoxes.map((b) => b.x - margin));
  const top = Math.min(0, ...topLevelBoxes.map((b) => b.y - 70));
  const right = Math.max(left + Math.max(600, headingWidth + 120), ...topLevelBoxes.map((b) => b.x + b.width + margin));
  const bottomContent = Math.max(top + 360, ...topLevelBoxes.map((b) => b.y + b.height + 60));
  const bottom = bottomContent + (compLines.length ? compLines.length * 16 + 24 : 0);
  const sideCount = (s: PortSide) => boundarySpecs.filter((p) => p.side === s).length;
  const frame: Box = {
    x: left, y: top,
    width: Math.max(right - left, headingWidth + (Math.max(sideCount('top'), sideCount('bottom')) + 1) * 90),
    height: Math.max(bottom - top, 48 + (Math.max(sideCount('left'), sideCount('right')) + 1) * 30),
  };

  // ----------------------------------------------------------------------------------------------
  // Ports: refine undirected sides toward their peer, then distribute along each side.
  // ----------------------------------------------------------------------------------------------
  const ownerBox = (ownerKey: string) => (ownerKey === '' ? frame : partByKey.get(ownerKey)?.box);
  const allConnectorPairs: Array<{ prefix: Id[]; connector: Connector }> = [
    ...contextConnectors.map((c) => ({ prefix: [] as Id[], connector: c })),
    ...parts.filter((p) => p.expanded && p.property.typeId).flatMap((p) => connectorsOwnedBy(p.property.typeId!).map((c) => ({ prefix: p.path, connector: c }))),
  ];
  const centerOfPath = (path: Id[]): Point | undefined => {
    for (let n = path.length; n > 0; n--) {
      const part = partByKey.get(pathKey(path.slice(0, n)));
      if (part) return { x: part.box.x + part.box.width / 2, y: part.box.y + part.box.height / 2 };
    }
    return undefined;
  };
  for (const specs of portSpecsByOwner.values()) {
    for (const spec of specs) {
      if (view.ports[spec.key] || spec.direction === 'in' || spec.direction === 'out') continue;
      const box = ownerBox(spec.ownerKey);
      if (!box) continue;
      const peer = allConnectorPairs.map(({ prefix, connector: c }) => {
        const ends = c.ends.map((e) => [...prefix, ...e.path]);
        const mine = ends.findIndex((e) => pathKey(e) === spec.key);
        return mine < 0 ? undefined : centerOfPath(ends[1 - mine]);
      }).find(Boolean);
      if (!peer) continue;
      const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const dx = peer.x - c.x;
      const dy = peer.y - c.y;
      // The border nearest the peer: for a part, the side facing it; for the frame, the closest edge.
      spec.side = Math.abs(dx) * box.height >= Math.abs(dy) * box.width ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top';
    }
  }
  const ports: PortOccurrence[] = [];
  for (const [ownerKey, specs] of portSpecsByOwner) {
    const box = ownerBox(ownerKey);
    if (!box) continue;
    for (const side of PORT_SIDES) {
      const group = specs.filter((s) => s.side === side);
      group.sort((a, b) => (view.ports[a.key]?.offset ?? 2) - (view.ports[b.key]?.offset ?? 2));
      group.forEach((spec, i) => {
        const fraction = view.ports[spec.key]?.offset ?? (i + 1) / (group.length + 1);
        const inset = ownerKey === '' ? HEADER : 0;
        const along = (len: number, start: number) => start + Math.min(len - 10, Math.max(10, len * fraction));
        const point = {
          left: { x: box.x, y: along(box.height - inset, box.y + inset) },
          right: { x: box.x + box.width, y: along(box.height - inset, box.y + inset) },
          top: { x: along(box.width, box.x), y: box.y },
          bottom: { x: along(box.width, box.x), y: box.y + box.height },
        }[side];
        const nested = nestedPortsOf(lib, spec.record);
        const isExpanded = expanded.has(spec.key) && nested.length > 0;
        const enlarged = portSymbolSize(lib, spec.record, view.compartments[spec.key]);
        const symbol = enlarged ? symbolBox(point, side, spec.boundary, enlarged.width, enlarged.height) : undefined;
        ports.push({
          key: spec.key, path: spec.path, port: spec.record, ownerKey, inheritedFrom: spec.inheritedFrom,
          boundary: spec.boundary, side, point, size: PORT,
          label: `${spec.inheritedFrom ? '^' : ''}${portLabel(lib, spec.record)}`,
          direction: spec.direction, expanded: isExpanded, hasNested: nested.length > 0,
          provided: (spec.record.provided ?? []).map((id) => typeLabel(lib, id) || nameOf(lib, id)),
          required: (spec.record.required ?? []).map((id) => typeLabel(lib, id) || nameOf(lib, id)),
          usageCount: usagesOf(lib, spec.record.id).length,
          assembled: [], compartments: enlarged?.compartments ?? [], symbol, attach: symbol ? outerEdge(symbol, side, spec.boundary) : point,
        });
        if (isExpanded) {
          // Nested ports sit on the outside of the parent port, along the same border.
          const outwardSign = spec.boundary ? -1 : 1;
          const visibleNested = nested.filter(({ record }) => !hidden(pathKey([...spec.path, record.id])));
          visibleNested.forEach(({ record, inheritedFrom }, j) => {
            const shift = (j - (visibleNested.length - 1) / 2) * (NESTED_PORT + 4);
            const off = (PORT / 2 + NESTED_PORT / 2) * outwardSign;
            const at = side === 'left' || side === 'right'
              ? { x: point.x + (side === 'left' ? -off : off), y: point.y + shift }
              : { x: point.x + shift, y: point.y + (side === 'top' ? -off : off) };
            const path = [...spec.path, record.id];
            ports.push({
              key: pathKey(path), path, port: record, ownerKey, inheritedFrom, boundary: spec.boundary, side, point: at,
              parentPortKey: spec.key, size: NESTED_PORT, label: portLabel(lib, record), direction: portDirection(lib, record),
              expanded: false, hasNested: nestedPortsOf(lib, record).length > 0,
              provided: (record.provided ?? []).map((id) => typeLabel(lib, id) || nameOf(lib, id)),
              required: (record.required ?? []).map((id) => typeLabel(lib, id) || nameOf(lib, id)),
              usageCount: usagesOf(lib, record.id).length, assembled: [], compartments: [], attach: at,
            });
          });
        }
      });
    }
  }
  const portByKey = new Map(ports.map((p) => [p.key, p]));

  // ----------------------------------------------------------------------------------------------
  // Connectors
  // ----------------------------------------------------------------------------------------------
  const hiddenConnectors: Id[] = [];
  const connectors: ConnectorOccurrence[] = [];
  const obstacleBoxes = [
    ...parts.map((p) => ({ key: p.key, box: p.box })),
    ...ports.flatMap((p) => (p.symbol ? [{ key: p.key, box: p.symbol }] : [])),
  ];
  // Text already placed. Later labels take the first free position near their default one.
  const taken: Box[] = [...ports.map(portLabelBox), ...ports.flatMap((p) => (p.symbol ? [p.symbol] : []))];
  const place = (text: string, options: Point[]): Point => {
    const w = textWidth(text, LABEL_FONT);
    const box = (p: Point): Box => ({ x: p.x - w / 2, y: p.y - 11, width: w, height: 14 });
    const at = options.find((p) => !taken.some((t) => overlaps(box(p), t, 1))) ?? options[0];
    taken.push(box(at));
    return at;
  };
  for (const { prefix, connector: c } of allConnectorPairs) {
    const key = connectorKey(prefix, c.id);
    const resolved = c.ends.map((end) => {
      // Stored ends keep the general feature's ID; draw them on the feature that redefines it here.
      const full = canonicalPath(lib, context.id, [...prefix, ...end.path]);
      if (hidden(pathKey(full))) return null;
      for (let n = full.length; n > 0; n--) {
        const k = pathKey(full.slice(0, n));
        const portOcc = portByKey.get(k);
        if (portOcc) return { path: full, key: k, exact: n === full.length, point: portOcc.attach, box: undefined as Box | undefined };
        const partOcc = partByKey.get(k);
        if (partOcc) return { path: full, key: k, exact: n === full.length, point: { x: partOcc.box.x + partOcc.box.width / 2, y: partOcc.box.y + partOcc.box.height / 2 }, box: partOcc.box };
      }
      // A boundary port of the context.
      const boundary = portByKey.get(pathKey(full));
      return boundary ? { path: full, key: boundary.key, exact: true, point: boundary.attach, box: undefined } : null;
    });
    if (resolved.some((r) => r === null)) {
      hiddenConnectors.push(c.id);
      continue;
    }
    const [a, b] = resolved as NonNullable<(typeof resolved)[number]>[];
    if (a.key === b.key) {
      hiddenConnectors.push(c.id);
      continue;
    }
    const start = a.box ? clip(a.point, b.point, a.box) : a.point;
    const end = b.box ? clip(b.point, a.point, b.box) : b.point;
    const sideOf = (k: string) => portByKey.get(k)?.side;
    const exclude = new Set([...ancestorsOf(a.key), ...ancestorsOf(b.key), a.key, b.key]);
    const points = view.bends[key]
      ? [start, ...view.bends[key], end]
      : route(start, end, sideOf(a.key), sideOf(b.key), !!portByKey.get(a.key)?.boundary, !!portByKey.get(b.key)?.boundary,
          obstacleBoxes.filter((o) => !exclude.has(o.key)).map((o) => o.box), connectors.length);
    const typeName = c.typeId ? typeLabel(lib, c.typeId) || nameOf(lib, c.typeId) : '';
    const text = `${c.kind === 'binding' ? '«equal» ' : ''}${c.name}${typeName ? ` : ${typeName}` : ''}`;
    const mid = longestSegmentMidpoint(points);
    const endLabels = c.ends.flatMap((end, i) => {
      const parts: string[] = [];
      const bound = end.associationEndId ? associationEndName(lib, end.associationEndId) : '';
      if (end.role || bound) parts.push(end.role || bound);
      if (end.multiplicity) parts.push(multiplicityText(end.multiplicity));
      if (!parts.length) return [];
      const at = i === 0 ? points[0] : points[points.length - 1];
      const next = i === 0 ? points[1] : points[points.length - 2];
      const ux = Math.sign(next.x - at.x);
      const uy = Math.sign(next.y - at.y);
      const text = parts.join(' ');
      // Below the line: the port's own label is above it.
      const half = textWidth(text, LABEL_FONT) / 2;
      const center = ux ? { x: at.x + ux * (half + 14), y: at.y + 15 } : { x: at.x + half + 8, y: at.y + uy * 20 };
      const placed = place(text, [center, { x: center.x, y: center.y + 15 }, { x: center.x, y: center.y + 30 }]);
      return [{ text, at: { x: placed.x - half, y: placed.y } }];
    });
    const flows = lib.itemFlows.filter((f) => f.connectorId === c.id).map((flow, i, all): ItemFlowMarker => {
      const forward = flow.sourceEnd === 0;
      const seg = longestSegment(points);
      const t = 0.5 + (i - (all.length - 1) / 2) * Math.min(0.3, 56 / Math.max(1, seg.length));
      const at = { x: seg.a.x + (seg.b.x - seg.a.x) * t, y: seg.a.y + (seg.b.y - seg.a.y) * t };
      const angleForward = (Math.atan2(seg.b.y - seg.a.y, seg.b.x - seg.a.x) * 180) / Math.PI;
      const angle = forward ? angleForward : angleForward + 180;
      const conveyed = flow.conveyed.map((id) => typeLabel(lib, id) || nameOf(lib, id)).join(', ');
      const item = flow.itemProperty ? `${flow.itemProperty.name}${flow.itemProperty.typeId ? ` : ${typeLabel(lib, flow.itemProperty.typeId)}` : ''}` : '';
      const flowKey = `${key}~${flow.id}`;
      const offset = view.labels[flowKey] ?? { dx: 0, dy: 0 };
      const vertical = Math.abs(seg.b.x - seg.a.x) < Math.abs(seg.b.y - seg.a.y);
      // Several flows on one connector: labels alternate on either side of the line.
      const side = i % 2 === 0 ? 1 : -1;
      return {
        flow, key: flowKey, at, angle,
        label: item ? `${item} (${conveyed})` : conveyed,
        labelAt: (() => {
          const base = { x: at.x + (vertical ? 12 * side : 0), y: at.y + (vertical ? 4 : 18) };
          const p = place(item ? `${item} (${conveyed})` : conveyed, [base, { x: base.x, y: base.y + 15 }, { x: base.x, y: base.y + 30 }, { x: base.x, y: at.y - 12 }]);
          return { x: p.x + offset.dx, y: p.y + offset.dy };
        })(),
      };
    });
    const portA = portByKey.get(a.key);
    const portB = portByKey.get(b.key);
    const assemblies = !(a.exact && b.exact && portA && portB) ? [] : ([[portA, portB, 0], [portB, portA, 180]] as const).flatMap(([from, to, turn]) =>
      from.provided.filter((name) => to.required.includes(name)).map((name) => {
        from.assembled.push(name);
        to.assembled.push(name);
        return { name, turn };
      })).map(({ name, turn }, i) => {
      const seg = longestSegment(points);
      // Clear of the item-flow markers around the middle.
      const t = Math.min(0.9, (flows.length ? 0.28 : 0.5) + i * Math.min(0.2, 36 / Math.max(1, seg.length)));
      return {
        name, at: { x: seg.a.x + (seg.b.x - seg.a.x) * t, y: seg.a.y + (seg.b.y - seg.a.y) * t },
        labelAt: (() => { const c = { x: seg.a.x + (seg.b.x - seg.a.x) * t, y: seg.a.y + (seg.b.y - seg.a.y) * t }; return place(name, [16, 31, 46].map((dy) => ({ x: c.x, y: c.y - dy })).concat({ x: c.x, y: c.y + 26 })); })(),
        angle: (Math.atan2(seg.b.y - seg.a.y, seg.b.x - seg.a.x) * 180) / Math.PI + turn,
      };
    });
    const labelText = text.trim();
    const freeLabel = labelText ? place(labelText, [10, 25, 40, 55].map((dy) => ({ x: mid.x, y: mid.y - dy })).concat({ x: mid.x, y: mid.y + 34 })) : mid;
    const labelMove = view.labels[key] ?? { dx: 0, dy: 0 };
    const labelAt = { x: freeLabel.x + labelMove.dx, y: freeLabel.y + labelMove.dy };
    let connectorProperty: ConnectorOccurrence['property'];
    if (c.property) {
      const propertyText = `${c.property.name}${c.property.typeId ? ` : ${typeLabel(lib, c.property.typeId)}` : ''}`;
      const offset = view.labels[`${key}!property`] ?? { dx: 0, dy: -64 };
      const width = textWidth(propertyText, LABEL_FONT) + 24;
      connectorProperty = { id: c.property.id, label: propertyText, anchor: mid, box: { x: mid.x + offset.dx - width / 2, y: mid.y + offset.dy - 13, width, height: 26 } };
    }
    connectors.push({
      role: c.ends.some((e) => !!lib.ports.find((p) => p.id === e.path[0])) ? 'delegation' : 'assembly', assemblies, property: connectorProperty,
      key, prefix, connector: c, ends: [stripBox(a), stripBox(b)], points,
      label: labelText, labelAt, endLabels, flows,
    });
  }

  // ----------------------------------------------------------------------------------------------
  // Notes and constraints annotating visible elements
  // ----------------------------------------------------------------------------------------------
  const visibleAnchor = (id: Id): Point | undefined => {
    // An occurrence path: the element, or the nearest visible part around it when collapsed.
    if (!hidden(id)) {
      for (let path = id.split('/'); path.length; path = path.slice(0, -1)) {
        const portAt = portByKey.get(pathKey(path));
        if (portAt) return portAt.point;
        const partAt = partByKey.get(pathKey(path));
        if (partAt) return { x: partAt.box.x + partAt.box.width, y: partAt.box.y };
      }
    }
    const conn = connectors.find((c) => c.connector.id === id);
    if (conn) return longestSegmentMidpoint(conn.points);
    return undefined;
  };
  let noteY = frame.y + HEADER + 16;
  const notes: NoteOccurrence[] = lib.comments
    .filter((n) => (n.ownerId === context.id && !n.annotated.length) || n.annotated.some((id) => visibleAnchor(id)))
    .map((n) => {
      const lines = n.body.split('\n');
      const width = Math.max(120, ...lines.map((l) => textWidth(l, 12) + 28));
      const box = { x: frame.x + frame.width + 30, y: noteY, width, height: lines.length * 16 + 20 };
      noteY += box.height + 16;
      const moved = view.labels[n.id];
      if (moved) {
        box.x += moved.dx;
        box.y += moved.dy;
      }
      return { id: n.id, box, lines, kind: n.kind ?? 'comment', anchors: n.annotated.map(visibleAnchor).filter(Boolean) as Point[] };
    });

  return {
    contextId: context.id, context, title, frame, headingWidth, frameCompartments,
    parts, ports, connectors, notes, hiddenConnectors, warnings,
  };

  /**
   * Boxes a connector end may cross: the containers around it, and the part itself when the end is a
   * part (the line is clipped to it). A port's own part stays an obstacle — a line never runs through it.
   */
  function ancestorsOf(key: string): string[] {
    const containers = (partKey: string): string[] => {
      const out: string[] = [];
      let parent = partByKey.get(partKey)?.parentKey ?? null;
      while (parent) {
        out.push(parent);
        parent = partByKey.get(parent)?.parentKey ?? null;
      }
      return out;
    };
    const portOcc = portByKey.get(key);
    if (portOcc) return portOcc.ownerKey ? containers(portOcc.ownerKey) : [];
    return partByKey.has(key) ? [key, ...containers(key)] : [];
  }
}

const stripBox = (e: { path: Id[]; key: string; exact: boolean; point: Point }): ConnectorEndOccurrence => ({
  path: e.path, key: e.key, exact: e.exact, point: e.point,
});

/** Where a port's label is drawn (shared by the drawing and the label placement). */
export function portLabelPosition(p: Pick<PortOccurrence, 'attach' | 'side' | 'boundary' | 'size' | 'symbol'>): { x: number; y: number; anchor: 'start' | 'middle' | 'end' } {
  if (p.symbol) return { x: p.symbol.x + p.symbol.width / 2, y: p.symbol.y - 9, anchor: 'middle' };
  // Labels sit outside a part, inside the frame.
  const n = NORMAL[p.side];
  const sign = p.boundary ? -1 : 1;
  return {
    x: p.attach.x + n.x * sign * (p.size / 2 + 6),
    y: p.attach.y + n.y * sign * (p.size / 2 + 10) + (n.y === 0 ? -12 : 0),
    anchor: n.x * sign < 0 ? 'end' : n.x * sign > 0 ? 'start' : 'middle',
  };
}

function portLabelBox(p: PortOccurrence): Box {
  const at = portLabelPosition(p);
  const width = textWidth(p.label, LABEL_FONT);
  return { x: at.anchor === 'start' ? at.x : at.anchor === 'end' ? at.x - width : at.x - width / 2, y: at.y - 7, width, height: 14 };
}

/** An enlarged port symbol straddles the border: it grows outside a part, and inside the frame. */
function symbolBox(at: Point, side: PortSide, boundary: boolean, width: number, height: number): Box {
  const n = NORMAL[side];
  const sign = boundary ? -1 : 1;
  const overlap = PORT / 2;
  const reach = (len: number, dir: number) => (dir === 0 ? -len / 2 : dir > 0 ? -overlap : overlap - len);
  return { x: at.x + reach(width, n.x * sign), y: at.y + reach(height, n.y * sign), width, height };
}

/** Middle of the symbol's far edge, away from its owner's border. */
function outerEdge(box: Box, side: PortSide, boundary: boolean): Point {
  const n = NORMAL[side];
  const sign = boundary ? -1 : 1;
  return { x: box.x + box.width / 2 + (n.x * sign * box.width) / 2, y: box.y + box.height / 2 + (n.y * sign * box.height) / 2 };
}

function associationEndName(lib: IbdModel, endId: Id): string {
  for (const a of lib.associations) {
    const end = a.ends.find((e) => e.id === endId);
    if (end) return end.role || typeLabel(lib, end.typeId);
  }
  return nameOf(lib, endId);
}

function clip(center: Point, toward: Point, box: Box): Point {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const scale = Math.max(1, (2 * Math.abs(dx)) / box.width, (2 * Math.abs(dy)) / box.height);
  return { x: center.x + dx / scale, y: center.y + dy / scale };
}

function longestSegment(points: Point[]) {
  let best = { a: points[0], b: points[points.length - 1], length: 0 };
  for (let i = 1; i < points.length; i++) {
    const length = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (length > best.length) best = { a: points[i - 1], b: points[i], length };
  }
  return best;
}

function longestSegmentMidpoint(points: Point[]): Point {
  const { a, b } = longestSegment(points);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

const NORMAL: Record<PortSide, Point> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 } };

function segmentHits(a: Point, b: Point, box: Box): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  return maxX > box.x + 1 && minX < box.x + box.width - 1 && maxY > box.y + 1 && minY < box.y + box.height - 1;
}

/** Orthogonal route leaving each port along its border normal; tries a few shapes and avoids unrelated boxes. */
function route(start: Point, end: Point, sideA: PortSide | undefined, sideB: PortSide | undefined, boundaryA: boolean, boundaryB: boolean, obstacles: Box[], lane = 0): Point[] {
  const stub = 18;
  const out = (p: Point, side: PortSide | undefined, boundary: boolean) => {
    if (!side) return p;
    const n = NORMAL[side];
    const s = boundary ? -stub : stub;
    return { x: p.x + n.x * s, y: p.y + n.y * s };
  };
  const a1 = out(start, sideA, boundaryA);
  const b1 = out(end, sideB, boundaryB);
  // Connectors sharing a gap get their own channel (lane 0, +1, -1, +2…) instead of overlapping.
  const laneShift = (lane % 2 === 0 ? 1 : -1) * Math.ceil(lane / 2) * 12;
  const midX = (a1.x + b1.x) / 2 + laneShift;
  const midY = (a1.y + b1.y) / 2 + laneShift;
  const candidates: Point[][] = [
    [a1, { x: midX, y: a1.y }, { x: midX, y: b1.y }, b1],
    [a1, { x: a1.x, y: midY }, { x: b1.x, y: midY }, b1],
    [a1, { x: b1.x, y: a1.y }, b1],
    [a1, { x: a1.x, y: b1.y }, b1],
  ];
  const tops = obstacles.map((o) => o.y);
  const bottoms = obstacles.map((o) => o.y + o.height);
  if (obstacles.length) {
    const above = Math.min(...tops, a1.y, b1.y) - 24;
    const below = Math.max(...bottoms, a1.y, b1.y) + 24;
    candidates.push([a1, { x: a1.x, y: above }, { x: b1.x, y: above }, b1]);
    candidates.push([a1, { x: a1.x, y: below }, { x: b1.x, y: below }, b1]);
  }
  const clear = (pts: Point[]) => pts.every((p, i) => i === 0 || obstacles.every((o) => !segmentHits(pts[i - 1], p, o)));
  const chosen = candidates.find(clear) ?? candidates[0];
  const pts = [start, ...chosen, end];
  // Drop repeated and collinear points.
  return pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true;
    const prev = pts[i - 1];
    const next = pts[i + 1];
    if (Math.abs(p.x - prev.x) < 0.5 && Math.abs(p.y - prev.y) < 0.5) return false;
    return !((Math.abs(prev.x - p.x) < 0.5 && Math.abs(p.x - next.x) < 0.5) || (Math.abs(prev.y - p.y) < 0.5 && Math.abs(p.y - next.y) < 0.5));
  });
}

/**
 * Nested ports of a port: ports declared on the port's type, and ports owned by the port itself
 * (the canonical model records nested ports with the port as owner).
 */
/**
 * Rewrites a stored occurrence path (roles, then ports) so that each step names the feature that is
 * effective at that point: an inherited feature redefined further down is replaced by its redefiner.
 * Steps that do not resolve are kept unchanged (the connector then falls back as usual).
 */
export function canonicalPath(lib: IbdModel, contextId: Id, path: Id[]): Id[] {
  const out: Id[] = [];
  let typeId: Id | null = contextId;
  let port: Port | null = null;
  for (let i = 0; i < path.length; i++) {
    const id = path[i];
    if (!port) {
      const prop: ResolvedFeature<Property> | undefined = resolveRedefined(lib, typeId, 'properties', id);
      if (prop) { out.push(prop.record.id); typeId = prop.record.typeId; continue; }
      const own: ResolvedFeature<Port> | undefined = resolveRedefined(lib, typeId, 'ports', id);
      if (!own) return [...out, ...path.slice(i)];
      out.push(own.record.id);
      port = own.record;
      continue;
    }
    const nested: ResolvedFeature<Port> | undefined = nestedPortsOf(lib, port).find((f) => f.record.id === id)
      ?? lib.ports.filter((x) => x.ownerId === port!.id && redefinedIds(x).includes(id)).map((record) => ({ record }))[0]
      ?? resolveRedefined(lib, port.typeId, 'ports', id);
    if (!nested) return [...out, ...path.slice(i)];
    out.push(nested.record.id);
    port = nested.record;
  }
  return out;
}

export function nestedPortsOf(lib: IbdModel, p: Port): Array<ResolvedFeature<Port>> {
  const owned = lib.ports.filter((x) => x.ownerId === p.id).map((record) => ({ record }));
  return [...owned, ...featuresOf(lib, p.typeId, 'ports')];
}

/** Counts used by tests and the status bar. */
export function sceneCounts(scene: IbdScene) {
  return {
    parts: scene.parts.length,
    ports: scene.ports.length,
    portDeclarations: new Set(scene.ports.map((p) => p.port.id)).size,
    connectors: scene.connectors.length,
    itemFlows: scene.connectors.reduce((n, c) => n + c.flows.length, 0),
  };
}

export function directionGlyph(direction: FlowDirection | null, side: PortSide, boundary: boolean): string {
  if (!direction || direction === 'inout') return direction ? '↔' : '';
  const outward = direction === 'out' ? !boundary : boundary;
  const arrows: Record<PortSide, [string, string]> = { left: ['←', '→'], right: ['→', '←'], top: ['↑', '↓'], bottom: ['↓', '↑'] };
  return outward ? arrows[side][0] : arrows[side][1];
}

export function effectiveFeatureLines(lib: IbdModel, p: Port): string[] {
  return effectiveFeatures(lib, p).map(({ operation, direction }) => `${direction === 'required' ? 'reqd' : direction === 'provided' ? 'prov' : 'prov/reqd'} ${operation.name}()`);
}
