/** Assignment 2: non-destructive recursive display. Saved world coordinates are
 * converted to each region's local coordinates by an affine transform, never
 * rewritten or laid out again when navigation changes. */
import type { Point, RegionNode, StateMachineDocument, SubmachineDisplayMode, VisibleGraph, VisibleNode, VisibleRegion } from '../types/graph';
import { readHierarchyMetadata } from './hierarchyMetadata';
import { proxySize } from './regionGeometry';

export const displayModeOf = (r: RegionNode): SubmachineDisplayMode =>
  r.displayMode ?? (r.collapsed ? 'collapsed' : 'expanded');
export const isDisplayMode = (value: unknown): value is SubmachineDisplayMode =>
  typeof value === 'string' && ['expanded', 'collapsed', 'faded', 'hidden', 'compact'].includes(value);
type Transform = { s: number; x: number; y: number };
const identity: Transform = { s: 1, x: 0, y: 0 };
const at = (t: Transform, p: Point): Point => ({ x: p.x * t.s + t.x, y: p.y * t.s + t.y });
const box = <T extends Point & { width: number; height: number }>(t: Transform, r: T) =>
  ({ ...r, ...at(t, r), width: r.width * t.s, height: r.height * t.s });
type Scope = { path: string[]; t: Transform; opacity: number; barrier?: string };
const initial: Scope = { path: [], t: identity, opacity: 1 };

export function projectNavigationGraph(doc: StateMachineDocument, rootId?: string | null, showExternal = false): VisibleGraph {
  const graph: VisibleGraph = { regions: [], nodes: [], edges: [] };
  const regions = new Map(doc.regions.map(r => [r.id, r]));
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  const children = new Map<string | null, RegionNode[]>();
  const scopes = new Map<string, Scope>();
  const modes = new Map<string, SubmachineDisplayMode>();
  const visible = new Set<string>();
  const metadata = readHierarchyMetadata(doc)?.entryByRegionId;
  for (const r of doc.regions) children.set(r.parentId, [...(children.get(r.parentId) ?? []), r]);
  const memberScopes = new Map<string, Scope>();
  function walk(r: RegionNode, parent: Scope, focus = false) {
    if (scopes.has(r.id)) return;
    const mode = focus ? 'expanded' : displayModeOf(r);
    const path = [...parent.path, r.id];
    const self: Scope = { ...parent, path };
    scopes.set(r.id, self);
    modes.set(r.id, mode);
    let inside = self;
    if (parent.barrier) {
      inside = { ...self, barrier: parent.barrier };
    } else {
      visible.add(r.id);
      const { collapsed, collapsedRadius, collapsedPosition, ...view } = structuredClone(r);
      const center = collapsedPosition ?? { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      if (mode === 'collapsed') {
        const { radius, width, height } = proxySize(r);
        graph.nodes.push({ ...box(parent.t, { x: center.x - width / 2, y: center.y - radius, width, height }),
          id: r.id, label: r.anonymous ? '' : r.label, kind: 'collapsed-region', radius: radius * parent.t.s,
          regionId: focus ? null : r.parentId, sourceRegionId: r.id, opacity: parent.opacity, coordinateScale: parent.t.s,
          anonymous: r.anonymous, behaviors: r.behaviors, internalTransitions: r.internalTransitions });
      } else {
        let frame = box(parent.t, view);
        let separators = view.separatorSegments?.map(([a,b]): [Point,Point] => [at(parent.t,a),at(parent.t,b)]);
        if (mode === 'compact') {
          // Use the same state-sized allocation as collapse, centered at its saved proxy.
          const size = proxySize(r);
          const width = Math.max(112, size.width), height = Math.max(64, size.height);
          const local = { x: center.x - width/2, y: center.y - height/2, width, height };
          frame = box(parent.t, { ...view, ...local });
          const scale = Math.min((width-12)/Math.max(1,r.width), (height-22)/Math.max(1,r.height), 1);
          const x = local.x + (width-r.width*scale)/2 - r.x*scale;
          const y = local.y + 17 + (height-22-r.height*scale)/2 - r.y*scale;
          inside = { ...self, t: { s: parent.t.s*scale, x: parent.t.x+parent.t.s*x, y: parent.t.y+parent.t.s*y } };
          separators = view.separatorSegments?.map(([a,b]): [Point,Point] => [at(inside.t,a),at(inside.t,b)]);
        }
        const region: VisibleRegion = { ...frame, parentId: focus ? null : r.parentId,
          role: focus ? 'composite' : r.role ?? 'composite', displayMode: mode,
          coordinateScale: parent.t.s, opacity: parent.opacity,
          hierarchyBoundary: mode === 'expanded' && ((r.role !== 'orthogonal-region' && (r.displayMode !== undefined || !!r.submachineId || focus)) || !!metadata?.[r.id]),
          separatorSegments: mode === 'hidden' ? undefined : separators };
        graph.regions.push(region);
      }
      if (mode === 'collapsed' || mode === 'hidden') inside = { ...inside, barrier: r.id };
      if (mode === 'faded') inside = { ...inside, opacity: inside.opacity * 0.26 };
    }
    memberScopes.set(r.id, inside);
    for (const child of children.get(r.id) ?? []) walk(child, inside);
  }
  if (rootId && regions.has(rootId)) walk(regions.get(rootId)!, initial, true);
  else for (const r of children.get(null) ?? []) walk(r, initial);
  for (const n of doc.nodes) {
    const scope = n.regionId ? memberScopes.get(n.regionId) : rootId ? undefined : initial;
    if (!scope) continue;
    scopes.set(n.id, scope);
    if (scope.barrier) continue;
    visible.add(n.id);
    graph.nodes.push({ ...box(scope.t, structuredClone(n)), kind: 'state', coordinateScale: scope.t.s, opacity: scope.opacity });
  }
  const all = new Set([...regions.keys(), ...nodes.keys(), ...doc.edges.map(e=>e.id)]);
  const unique = (base: string) => { let id=base; while(all.has(id)) id+=':'; all.add(id); return id; };
  // For crossings of compact regions, connect to their frame, not the miniature
  // child endpoint. Within the shared region, retain internal endpoints.
  function endpoint(id: string, own: Scope, other: Scope): string {
    const common = own.path.findIndex((r,i)=>other.path[i]!==r);
    const branch = common === -1 ? [] : own.path.slice(common);
    const boundary = branch.find(r => modes.get(r)==='compact' || modes.get(r)==='hidden' || modes.get(r)==='collapsed');
    return boundary ?? own.barrier ?? id;
  }
  const displayScales = new Map([...graph.nodes, ...graph.regions].map(n => [n.id, n.coordinateScale ?? 1]));
  let incoming=0, outgoing=0;
  const root = rootId ? regions.get(rootId) : undefined;
  for (const edge of doc.edges) {
    const a=scopes.get(edge.source), b=scopes.get(edge.target);
    if (!a || !b) {
      if (!root || !showExternal || (!a && !b)) continue;
      const incomingEdge = !a;
      const inner = incomingEdge ? edge.target : edge.source;
      const external = incomingEdge ? edge.source : edge.target;
      if (!nodes.has(external) && !regions.has(external)) continue;
      const scope=(a??b)!;
      const innerDisplay=endpoint(inner,scope,initial);
      if (!visible.has(innerDisplay)) continue;
      const id=unique('__de_external:'+edge.id);
      const n=incomingEdge?incoming++:outgoing++;
      const label=nodes.get(external)?.label ?? regions.get(external)?.label ?? external;
      const marker: VisibleNode={ id, kind:'state', label:(incomingEdge?'From ':'To ')+label,
        x:incomingEdge?root.x-180:root.x+root.width+60,
        y:root.y+30+n*64, width:120,height:42,regionId:null,
        external:{endpointId:external,transitionId:edge.id,direction:incomingEdge?'incoming':'outgoing',internalEndpointId:inner,containingRegionId:root.id} };
      graph.nodes.push(marker);
      const {source,target,...rest}=structuredClone(edge);
      graph.edges.push({...rest, waypoints:[],labelOffset:undefined,originalSource:source,originalTarget:target,
        displaySource:incomingEdge?id:innerDisplay,displayTarget:incomingEdge?innerDisplay:id,isRedirected:true,isPeripheral:true});
      continue;
    }
    const displaySource=endpoint(edge.source,a,b), displayTarget=endpoint(edge.target,b,a);
    if (!visible.has(displaySource)||!visible.has(displayTarget)) continue;
    if (displaySource===displayTarget && (edge.source!==displaySource || edge.target!==displayTarget)) continue;
    const redirected=displaySource!==edge.source||displayTarget!==edge.target;
    const t=a.t.s<=b.t.s?a.t:b.t;
    const {source,target,...rest}=structuredClone(edge);
    graph.edges.push({...rest, originalSource:source,originalTarget:target,displaySource,displayTarget,
      isRedirected:redirected, waypoints:redirected?[]:rest.waypoints.map(p=>at(t,p)),
      labelOffset:redirected||!rest.labelOffset?undefined:{x:rest.labelOffset.x*t.s,y:rest.labelOffset.y*t.s},
      coordinateScale:redirected?Math.min(displayScales.get(displaySource) ?? 1, displayScales.get(displayTarget) ?? 1):t.s,opacity:Math.max(a.opacity,b.opacity)});
  }
  return graph;
}

/** Screen-space tolerance; nearest of concentric/adjacent boundaries wins. */
export function nearestRegionBoundary(regions: readonly VisibleRegion[], p: Point, tolerance: number): string | undefined {
  let best: string | undefined, distance=Infinity;
  for(const r of regions) {
    const dx=Math.max(r.x-p.x,0,p.x-r.x-r.width), dy=Math.max(r.y-p.y,0,p.y-r.y-r.height);
    const d=dx||dy?Math.hypot(dx,dy):Math.min(p.x-r.x,r.x+r.width-p.x,p.y-r.y,r.y+r.height-p.y);
    if(d<=tolerance && d<=distance){best=r.id;distance=d;}
  }
  return best;
}
