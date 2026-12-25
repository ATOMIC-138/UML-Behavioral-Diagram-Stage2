import {
  sizes,
  type Drawing,
  type Node,
  type Flow,
  type Point,
} from './interactionOverview';
type Box = Point & { width: number; height: number; type: string; id: string };
type Route = { sourcePort: unknown; targetPort: unknown; waypoints: Point[] };
type Engine = {
  layout(input: unknown, options: unknown): { nodes: Box[] };
  routeEdge(a: Box, b: Box, obstacles: Box[], options: object): Route;
  edgePolyline(route: Route, a: Box, b: Box): Point[];
};
export function activity() {
  return window as unknown as {
    ActivityLayout: Engine;
    PrettyAD: { symbols: { drawNode: (n: object) => string } };
  };
}
export function dimensions(n: Node) {
  if (n.kind === 'Note') return [Math.max(160, n.label.length * 8 + 32), 48];
  if (n.expanded || n.inline) return [n.width ?? 384, n.height ?? 232];
  if (n.kind === 'Interaction Use') return [n.width ?? 180, n.height ?? 68];
  return sizes[n.kind].map((v) => 2 * v);
}
const symbols = {
  Note: 'note',
  Initial: 'initial',
  Final: 'activityFinal',
  'Flow Final': 'flowFinal',
  'Decision / Merge': 'decision',
  'Fork / Join': 'fork',
  'Interaction Use': 'action',
  'Inline SD': 'action',
  'Inline Interaction': 'action',
};
export function box(n: Node): Box {
  const [width, height] = dimensions(n);
  return {
    id: n.id,
    type: symbols[n.kind],
    x: n.x - width / 2,
    y: n.y - height / 2,
    width,
    height,
  };
}
export function arrange(d: Drawing): Drawing {
  if (!d.nodes.length) return d;
  const engine = activity().ActivityLayout;
  const input = {
    lanes: [{ id: 'iod', name: '' }],
    nodes: d.nodes
      .filter((n) => n.kind !== 'Note')
      .map((n) => ({ ...box(n), label: '', lane: 'iod' })),
    edges: d.flows,
  };
  // AD measures its own symbols. Reserve the extra footprint of the SD frames.
  const sized = new Map(d.nodes.map((n) => [n.id, box(n)]));
  const result = engine.layout(input, {
    nodeMargin: (n: Box) => {
      const frame = sized.get(n.id)!;
      return {
        x: Math.max(0, (frame.width - n.width) / 2) + 22,
        y: Math.max(0, (frame.height - n.height) / 2) + 22,
      };
    },
  });
  const positions = new Map(result.nodes.map((n) => [n.id, n]));
  return {
    ...d,
    nodes: d.nodes.map((n) => {
      const p = positions.get(n.id);
      if (!p) return n; // notes keep their manual position
      return { ...n, x: p.x + p.width / 2, y: p.y + p.height / 2 };
    }),
  };
}
export function route(f: Flow, boxes: Box[]) {
  const a = boxes.find((n) => n.id === f.from)!,
    b = boxes.find((n) => n.id === f.to)!;
  const engine = activity().ActivityLayout;
  const path = engine.routeEdge(
    a,
    b,
    boxes.filter((n) => n !== a && n !== b),
    {},
  );
  return engine.edgePolyline(
    f.via?.length ? { ...path, waypoints: f.via } : path,
    a,
    b,
  );
}
export function bounds(d: Drawing) {
  const rects = d.nodes.map(box);
  const points = d.flows.flatMap((f) => f.via ?? []);
  const x =
    Math.min(
      ...rects.map((n) => n.x),
      ...points.map((p) => p.x),
      ...(rects.length ? [] : [80]),
    ) - 72;
  const y =
    Math.min(
      ...rects.map((n) => n.y),
      ...points.map((p) => p.y),
      ...(rects.length ? [] : [96]),
    ) - 88;
  return {
    x,
    y,
    width: Math.max(
      320,
      ...rects.map((n) => n.x + n.width - x + 72),
      ...points.map((p) => p.x - x + 72),
      rects.length ? 0 : 960,
    ),
    height: Math.max(
      200,
      ...rects.map((n) => n.y + n.height - y + 72),
      ...points.map((p) => p.y - y + 72),
      rects.length ? 0 : 560,
    ),
  };
}
