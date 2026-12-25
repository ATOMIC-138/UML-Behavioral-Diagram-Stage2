import { TransitionInspectionLabels } from './TransitionInspectionLabels';
/**
 * UML 2.5 drawing of a VisibleGraph, ported from Group N's SVG renderer
 * (yyyunx/pretty-state-machine-diagrams, src/renderer/renderer.py).
 *
 * Seven layers, bottom to top, in Group N's order: containers, regions, edges,
 * symbols, node-labels, region-labels, edge-labels.
 *
 * The base look is set with SVG presentation attributes so that an exported file
 * is complete on its own; src/index.css only adds editor states on top. Without
 * `interaction` the output is the exported picture: no handlers or hit areas.
 */
import type { VisibleEdge, VisibleGraph, VisibleNode, VisibleRegion } from '../types/graph';
import type { StateEligibility, StateId } from '../types/hierarchy';
import type { CanvasHandlers } from './DiagramCanvas';
import { boxCenter, contentBoxes, polylinePath, type Box, type DrawnEdge } from './geometry';
import { AugmentedEdgeLabel, labelEvents } from './TransitionLabelShape';
import {
  barBounds,
  computeNodeLabelBox,
  computeRegionLabelBox,
  cornerRadius,
  formatBehaviorLines,
  formatInternalTransitionLines,
  formatTransitionLabel,
  formatVertexTitle,
  resolveShapeKind,
  wrapTextLines,
} from './umlGeometry';

export const UML_THEME = {
  ink: '#20252b',
  line: '#303840',
  separator: '#68727d',
  divider: '#9aa2aa',
  surface: '#ffffff',
  /** Collapsed states, and the transitions redirected to them, keep Group M's indigo. */
  region: '#6366f1',
  regionText: '#4338ca',
  proxyFill: '#eef2ff',
  accent: '#2563eb',
  font: "Inter, 'Segoe UI', 'Noto Sans TC', sans-serif",
} as const;

/** Outer UML state-machine frame, including the optional protocol designation. */
export function MachineFrame({ graph, name, protocol = false }: { graph: VisibleGraph; name: string; protocol?: boolean }) {
  const boxes = drawnBoxes(graph);
  const left = boxes.length ? Math.min(...boxes.map((box) => box.x)) : 0;
  const top = boxes.length ? Math.min(...boxes.map((box) => box.y)) : 0;
  const right = boxes.length ? Math.max(...boxes.map((box) => box.x + box.width)) : 120;
  const bottom = boxes.length ? Math.max(...boxes.map((box) => box.y + box.height)) : 80;
  const x = left - 24;
  const y = top - 32;
  const width = Math.max(120, right - left + 48);
  const height = Math.max(80, bottom - top + 56);
  const heading = `stm ${name}${protocol ? ' {protocol}' : ''}`;
  return (
    <g data-machine-frame="true" aria-label={heading} pointerEvents="none">
      <rect x={x} y={y} width={width} height={height} fill="none" stroke={UML_THEME.line} strokeWidth={1.5} />
      <text x={x + 12} y={y + 19} fill={UML_THEME.ink} fontFamily={UML_THEME.font} fontSize={14} fontWeight={600}>{heading}</text>
    </g>
  );
}

export interface UmlInteraction {
  handlers: CanvasHandlers;
  selectedNodeId?: string;
  selectedEdgeId?: string;
  selectedRegionId?: string;
  pendingSource?: string | null;
  viewportScale: number;
  activeRegionId?: string | null;
  eligibility?: ReadonlyMap<StateId, StateEligibility> | null;
}

export interface UmlDiagramProps {
  graph: VisibleGraph;
  /** `drawEdges(graph)`; passed in so the canvas and its handles agree. */
  edges: DrawnEdge[];
  interaction?: UmlInteraction;
}

const localBox = <T extends Box>(b: T, scale: number): T => ({
  ...b, x: b.x/scale, y: b.y/scale, width: b.width/scale, height: b.height/scale,
});
const worldBox = <T extends Box>(b: T, scale: number): T => localBox(b, 1/scale);
const localNode = (node: VisibleNode, scale: number): VisibleNode =>
  ({ ...localBox(node, scale), radius: node.radius === undefined ? undefined : node.radius/scale });
const scaleTransform = (scale: number) => scale === 1 ? undefined : `scale(${scale})`;

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** Parents first, so that nested regions are painted (and right-clicked) on top. */
function outermostFirst(regions: VisibleRegion[]): VisibleRegion[] {
  const byId = new Map(regions.map((region) => [region.id, region]));
  const depth = (region: VisibleRegion) => {
    let count = 0;
    for (let id = region.parentId; id && count < regions.length; id = byId.get(id)?.parentId ?? null) count++;
    return count;
  };
  return [...regions].sort((a, b) => depth(a) - depth(b));
}

/** Open "V" arrow heads, as UML draws transitions. */
export function ArrowMarkers() {
  return (
    <>
      {[
        { id: 'arrow', color: UML_THEME.line },
        { id: 'arrow-selected', color: UML_THEME.accent },
      ].map(({ id, color }) => (
        <marker
          key={id}
          id={id}
          markerWidth="10"
          markerHeight="9"
          refX="9"
          refY="4.5"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M1,1 L9,4.5 L1,8" fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      ))}
    </>
  );
}

function Lines({
  x,
  y,
  lines,
  size,
  lineHeight,
  anchor = 'middle',
  weight,
  color = UML_THEME.ink,
}: {
  x: number;
  /** Baseline of the first line. */
  y: number;
  lines: string[];
  size: number;
  lineHeight: number;
  anchor?: 'start' | 'middle';
  weight?: number;
  color?: string;
}) {
  return (
    <text xmlSpace="preserve" textAnchor={anchor} fontSize={size} fontWeight={weight} fill={color}>
      {lines.map((line, index) => (
        <tspan key={index} x={x} y={y + index * lineHeight}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** A name on a white card, for labels that sit across a border or a line. */
function Plate({ box, text, size, weight }: { box: Box; text: string; size: number; weight?: number }) {
  const lines = wrapTextLines(text);
  return (
    <>
      <rect x={box.x} y={box.y} width={box.width} height={box.height} fill={UML_THEME.surface} />
      <Lines
        x={box.x + box.width / 2}
        y={box.y + (box.height - 14 * lines.length) / 2 + 11}
        lines={lines}
        size={size}
        lineHeight={14}
        weight={weight}
      />
    </>
  );
}

// --- 1. containers ----------------------------------------------------------

function Containers({ graph, interaction }: UmlDiagramProps) {
  return outermostFirst(graph.regions).map((region) => {
    const box = { x: region.x, y: region.y, width: region.width, height: region.height };
    const active = interaction?.activeRegionId === region.id;
    const scale = region.coordinateScale ?? 1;
    const dotted = active || (region.displayMode ? region.displayMode === 'expanded' && region.hierarchyBoundary : region.hierarchyBoundary);
    const outline = { ...box, rx: cornerRadius(region, true) };
    return (
      <g
        key={region.id}
        className={classes(
          'region',
          region.role ?? 'composite',
          interaction?.selectedRegionId === region.id && 'selected',
          interaction?.pendingSource === region.id && 'pending',
        )}
        data-region-id={region.id}
        data-display-mode={region.displayMode}
        opacity={region.opacity}
        onContextMenu={interaction && ((event) => interaction.handlers.onRegionContextMenu(event, region.id))}
        onPointerDown={interaction && ((event) => interaction.handlers.onRegionPointerDown?.(event, region.id))}
      >
        {dotted ? (
          <>
            <rect
              {...outline}
              className={classes('region-outline', active && 'region-outline-active')}
              fill="none"
              pointerEvents="none"
              stroke={UML_THEME.region}
              strokeWidth={1.5*scale}
              strokeDasharray={`0 ${5*scale}`}
              strokeLinecap="round"
            />
            {interaction && (
              <rect {...outline} className="region-hit" fill="none" stroke="transparent"
                strokeWidth={Math.min(10 / interaction.viewportScale, 40)} pointerEvents="stroke" aria-hidden="true" />
            )}
          </>
        ) : region.role === 'orthogonal-region' && (!region.displayMode || region.displayMode === 'expanded') ? (
          // Only its separators are visible; this keeps it clickable.
          interaction && <rect className="shape" {...box} fill="none" pointerEvents="all" />
        ) : (
          <rect
            className="shape surface"
            {...box}
            rx={cornerRadius(region, true)}
            fill={UML_THEME.surface}
            stroke={UML_THEME.ink}
            strokeWidth={1.5*scale}
          />
        )}
      </g>
    );
  });
}

// --- 2. region separators ---------------------------------------------------

function Separators({ graph }: UmlDiagramProps) {
  return graph.regions.flatMap((region) =>
    (region.separatorSegments ?? []).map(([a, b], index) => (
      <line
        key={`${region.id}-${index}`}
        className="separator"
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke={UML_THEME.separator}
        opacity={region.opacity}
        strokeWidth={1.2*(region.coordinateScale ?? 1)}
        strokeDasharray={`${6*(region.coordinateScale ?? 1)} ${5*(region.coordinateScale ?? 1)}`}
      />
    )),
  );
}

// --- 3. edges ---------------------------------------------------------------

/** Hover text: which states the transition joins, and the label it is drawn with. */
function edgeTitle(edge: VisibleEdge): string {
  const label = formatTransitionLabel(edge);
  const kind = edge.transitionKind === 'local' ? ' [local]' : '';
  return `${edge.originalSource} → ${edge.originalTarget}${kind}${label ? `：${label}` : ''}`;
}

function Edges({ edges, interaction }: UmlDiagramProps) {
  return edges.map(({ edge, points }) => {
    const selected = interaction?.selectedEdgeId === edge.id;
    const path = polylinePath(points);
    return (
      <g
        key={edge.id}
        className={classes('edge', selected && 'selected', edge.isRedirected && 'redirected')}
        data-edge-id={edge.id}
        opacity={edge.opacity}
        data-peripheral={edge.isPeripheral || undefined}
        data-transition-kind={edge.transitionKind ?? 'external'}
        onPointerDown={interaction && ((event) => interaction.handlers.onEdgePointerDown(event, edge))}
        onDoubleClick={interaction && ((event) => interaction.handlers.onEdgeDoubleClick(event, edge))}
        onContextMenu={interaction && ((event) => interaction.handlers.onEdgeContextMenu?.(event, edge))}
      >
        {interaction && <title>{edgeTitle(edge)}</title>}
        <path
          className="edge-line"
          d={path}
          fill="none"
          stroke={edge.isRedirected ? UML_THEME.region : UML_THEME.line}
          strokeWidth={1.55*(edge.coordinateScale ?? 1)}
          strokeLinecap="round"
          strokeLinejoin="round"
          markerEnd={`url(#${selected ? 'arrow-selected' : 'arrow'})`}
        />
        {/* Wide invisible stroke so thin lines are easy to hit at any zoom. */}
        {interaction && (
          <path
            className="edge-hit"
            d={path}
            fill="none"
            stroke="transparent"
            strokeWidth={14 / interaction.viewportScale}
          />
        )}
      </g>
    );
  });
}

// --- 4. symbols -------------------------------------------------------------

function cross(cx: number, cy: number, arm: number): string {
  return `M ${cx - arm} ${cy - arm} L ${cx + arm} ${cy + arm} M ${cx + arm} ${cy - arm} L ${cx - arm} ${cy + arm}`;
}

function VertexSymbol({ node, hitArea }: { node: VisibleNode; hitArea: boolean }) {
  const { x, y, width, height } = node;
  const { x: cx, y: cy } = boxCenter(node);
  const radius = Math.min(width, height) / 2;
  const outline = { stroke: UML_THEME.ink, strokeWidth: 1.5 };
  const hollow = { className: 'shape surface', fill: UML_THEME.surface, ...outline };
  const solid = { className: 'shape', fill: UML_THEME.ink, ...outline };
  // Thin or open symbols would be hard to grab without their whole box.
  const hit = hitArea && <rect x={x} y={y} width={width} height={height} fill="none" pointerEvents="all" />;
  const kind = resolveShapeKind(node);

  switch (kind) {
    case 'collapsed-region':
      return (
        <>
          <circle
            className="shape surface"
            cx={cx}
            cy={cy}
            r={node.radius ?? width / 2}
            fill={UML_THEME.proxyFill}
            stroke={UML_THEME.regionText}
            strokeWidth={3}
          />
          <g textAnchor="middle" pointerEvents="none">
            <text x={cx} y={cy - 7} fontSize={16} fill={UML_THEME.regionText}>
              ⊕
            </text>
            <text x={cx} y={cy + 13} fontSize={12} fill={UML_THEME.ink}>
              {node.label ?? node.id}
            </text>
          </g>
        </>
      );
    case 'choice':
      return (
        <path {...hollow} d={`M ${cx} ${y} L ${x + width} ${cy} L ${cx} ${y + height} L ${x} ${cy} Z`} />
      );
    case 'fork':
    case 'join':
      return (
        <>
          <rect {...barBounds(node)} className="shape" fill={UML_THEME.ink} />
          {hit}
        </>
      );
    case 'initial':
    case 'junction':
      return (
        <>
          <circle {...solid} cx={cx} cy={cy} r={radius} />
          {hit}
        </>
      );
    case 'final':
      return (
        <>
          <circle {...hollow} cx={cx} cy={cy} r={radius * 0.96} />
          <circle cx={cx} cy={cy} r={radius * 0.62} fill={UML_THEME.ink} />
          {hit}
        </>
      );
    case 'shallowHistory':
    case 'deepHistory':
      return (
        <>
          <circle {...hollow} cx={cx} cy={cy} r={radius} />
          <text x={cx} y={cy + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill={UML_THEME.ink}>
            {kind === 'shallowHistory' ? 'H' : 'H*'}
          </text>
          {hit}
        </>
      );
    case 'entryPoint':
    case 'exitPoint':
      return (
        <>
          <circle {...hollow} cx={cx} cy={cy} r={radius} />
          {kind === 'exitPoint' && <path d={cross(cx, cy, radius * 0.56)} stroke={UML_THEME.ink} strokeWidth={1.8} />}
          {hit}
        </>
      );
    case 'terminate':
      return (
        <>
          <path className="shape" d={cross(cx, cy, radius * 0.8)} stroke={UML_THEME.ink} strokeWidth={1.8} />
          {hit}
        </>
      );
    case 'submachine': {
      const ix = x + width - 26;
      const iy = y + height - 13;
      return (
        <>
          <rect {...hollow} x={x} y={y} width={width} height={height} rx={cornerRadius(node)} />
          <g data-submachine-icon="true" pointerEvents="none">
            <rect x={ix} y={iy} width={8} height={6} rx={2} fill={UML_THEME.surface} stroke={UML_THEME.line} strokeWidth={1.1} />
            <rect x={ix + 12} y={iy} width={8} height={6} rx={2} fill={UML_THEME.surface} stroke={UML_THEME.line} strokeWidth={1.1} />
            <line x1={ix + 8} y1={iy + 3} x2={ix + 12} y2={iy + 3} stroke={UML_THEME.line} strokeWidth={1.1} />
          </g>
        </>
      );
    }
    default:
      return (
        <>
          <rect {...hollow} x={x} y={y} width={width} height={height} rx={cornerRadius(node)} />
          {node.showCompositeIndicator && (
            <text
              data-composite-indicator="true"
              x={x + width - 10}
              y={y + height - 6}
              textAnchor="middle"
              fontSize={12}
              fill={UML_THEME.regionText}
              pointerEvents="none"
            >
              ⊕
            </text>
          )}
        </>
      );
  }
}

function Symbols({ graph, interaction }: UmlDiagramProps) {
  return graph.nodes.map((node) => {
    const eligibility = node.kind === 'state' ? interaction?.eligibility?.get(node.id) : undefined;
    return (
      <g
        key={node.id}
        className={classes(
          'node',
          node.kind === 'state' ? 'state' : 'collapsed',
          node.isUserCreated && 'user-created',
          interaction?.selectedNodeId === node.id && 'selected',
          interaction?.pendingSource === node.id && 'pending',
          eligibility && 'eligibility-' + eligibility,
        )}
        data-node-id={node.id}
        data-external-endpoint={node.external?.endpointId}
        data-external-transition={node.external?.transitionId}
        data-external-internal={node.external?.internalEndpointId}
        data-external-region={node.external?.containingRegionId}
        data-external-direction={node.external?.direction}
        opacity={node.opacity}
        transform={scaleTransform(node.coordinateScale ?? 1)}
        data-kind={resolveShapeKind(node)}
        data-eligibility={eligibility}
        onClick={node.kind === 'state' && interaction?.handlers.onStateClick
          ? (event) => interaction.handlers.onStateClick?.(event, node.id)
          : undefined}
        onPointerDown={interaction && ((event) => interaction.handlers.onNodePointerDown(event, node))}
        onContextMenu={interaction && ((event) => interaction.handlers.onNodeContextMenu(event, node))}
      >
        {interaction && <title>{`${node.label ?? node.id} (${Math.round(node.x)}, ${Math.round(node.y)})`}</title>}
        <VertexSymbol node={localNode(node, node.coordinateScale ?? 1)} hitArea={interaction !== undefined} />
      </g>
    );
  });
}

// --- 5. node labels (including the header of composite states) --------------

function Divider({ box, y }: { box: Box; y: number }) {
  return <line x1={box.x + 1} y1={y} x2={box.x + box.width - 1} y2={y} stroke={UML_THEME.divider} strokeWidth={1} />;
}

/** Behaviors above internal transitions, each list under its own rule. */
function Compartments({ box, top, behaviors, internal }: { box: Box; top: number; behaviors: string[]; internal: string[] }) {
  if (behaviors.length + internal.length === 0) return null;
  const split = behaviors.length > 0 && internal.length > 0;
  // The second rule gets the 8px that node and header sizes reserve for it.
  const internalTop = split ? top + behaviors.length * 13 + 8 : top;
  const list = (lines: string[], y: number) => (
    <Lines x={box.x + 8} y={y + 14} lines={lines} size={9.5} lineHeight={13} anchor="start" />
  );
  return (
    <>
      <Divider box={box} y={top} />
      {behaviors.length > 0 && list(behaviors, top)}
      {split && <Divider box={box} y={internalTop} />}
      {internal.length > 0 && list(internal, internalTop)}
    </>
  );
}

/**
 * Where a composite is named: centred on its top border, or beside an entry/exit
 * point sitting there, which the name would otherwise hide.
 */
export function compositeNameBox(region: VisibleRegion, nodes: VisibleNode[]): Box | null {
  const centred = computeRegionLabelBox(region);
  if (!centred) return null;
  const level = nodes.filter(
    (node) =>
      ['entryPoint', 'exitPoint'].includes(resolveShapeKind(node)) &&
      node.y < centred.y + centred.height &&
      node.y + node.height > centred.y,
  );
  const free = (x: number) => level.every((port) => x + centred.width <= port.x || x >= port.x + port.width);
  const inside = (x: number) => x >= region.x + 8 && x + centred.width <= region.x + region.width - 8;
  const options = [centred.x, ...level.flatMap((port) => [port.x - centred.width - 4, port.x + port.width + 4])]
    .filter(free)
    .sort((a, b) => Math.abs(a - centred.x) - Math.abs(b - centred.x));
  return { ...centred, x: options.find(inside) ?? options[0] ?? centred.x };
}

/** Every box something is drawn in, including names that stick out of their shapes. */
export function drawnBoxes(graph: VisibleGraph): Box[] {
  const nodeNames = graph.nodes.map(node => {
    const scale = node.coordinateScale ?? 1;
    const b = node.kind === 'state' ? computeNodeLabelBox(localNode(node, scale)) : null;
    return b ? worldBox(b, scale) : null;
  });
  const regionNames = graph.regions.map(region => {
    const scale = region.coordinateScale ?? 1;
    const local = localBox(region, scale);
    const b = region.role === 'orthogonal-region' ? computeRegionLabelBox(local) :
      compositeNameBox(local, graph.nodes.map(n=>localNode(n,scale)));
    return b ? worldBox(b, scale) : null;
  });
  return [...contentBoxes(graph), ...[...nodeNames, ...regionNames].filter((box): box is Box => box !== null)];
}

function CompositeHeader({ region, nodes, interaction }: {
  region: VisibleRegion;
  nodes: VisibleNode[];
  interaction?: UmlInteraction;
}) {
  const labelBox = compositeNameBox(region, nodes);
  const top = Math.max(17, (labelBox?.height ?? 0) / 2 + 7);
  return (
    <>
      <Compartments
        box={region}
        top={region.y + top}
        behaviors={region.displayMode === "hidden" || region.displayMode === "compact" ? [] : formatBehaviorLines(region.behaviors)}
        internal={region.displayMode === "hidden" || region.displayMode === "compact" ? [] : formatInternalTransitionLines(region.internalTransitions)}
      />
      {labelBox && (
        <g
          pointerEvents={region.hierarchyBoundary && interaction ? 'visiblePainted' : undefined}
          onContextMenu={region.hierarchyBoundary && interaction
            ? (event) => interaction.handlers.onRegionContextMenu(event, region.id)
            : undefined}
          onPointerDown={region.hierarchyBoundary && interaction
            ? (event) => interaction.handlers.onRegionPointerDown?.(event, region.id)
            : undefined}
        >
          <Plate box={labelBox} text={region.label!} size={12} weight={600} />
        </g>
      )}
    </>
  );
}

function NodeText({ node }: { node: VisibleNode }) {
  if (node.kind === 'collapsed-region') return null;
  if (node.umlKind === 'pseudostate' || node.umlKind === 'final') {
    const box = computeNodeLabelBox(node);
    return box ? <Plate box={box} text={node.label!} size={11} /> : null;
  }
  const title = formatVertexTitle(node);
  const titleLines = title ? wrapTextLines(title) : [];
  const behaviors = formatBehaviorLines(node.behaviors);
  const internal = formatInternalTransitionLines(node.internalTransitions);
  const bare = behaviors.length === 0 && internal.length === 0;
  const { x: cx, y: cy } = boxCenter(node);
  return (
    <>
      {title && (
        <Lines
          x={cx}
          y={bare ? cy - ((titleLines.length - 1) * 14) / 2 + 4 : node.y + 17}
          lines={titleLines}
          size={12}
          lineHeight={14}
        />
      )}
      <Compartments
        box={node}
        top={node.y + (title ? 28 + (titleLines.length - 1) * 14 : 8)}
        behaviors={behaviors}
        internal={internal}
      />
    </>
  );
}

function NodeLabels({ graph, interaction }: UmlDiagramProps) {
  return (
    <>
      {graph.regions
        .filter((region) => region.role !== 'orthogonal-region')
        .map((region) => (
          <g key={region.id} data-node-label-id={region.id} opacity={region.opacity} transform={scaleTransform(region.coordinateScale ?? 1)}>
            <CompositeHeader region={localBox(region,region.coordinateScale ?? 1)}
              nodes={graph.nodes.map(n=>localNode(n,region.coordinateScale ?? 1))} interaction={interaction} />
          </g>
        ))}
      {graph.nodes.map((node) => (
        <g key={node.id} data-node-label-id={node.id} opacity={node.opacity} transform={scaleTransform(node.coordinateScale ?? 1)}>
          <NodeText node={localNode(node,node.coordinateScale ?? 1)} />
        </g>
      ))}
    </>
  );
}

// --- 6. region names --------------------------------------------------------

/** Parallel regions are named in the gap of their separator; composites are named above. */
function RegionNames({ graph }: UmlDiagramProps) {
  return graph.regions.map((region) => {
    const box = region.role === 'orthogonal-region' ? computeRegionLabelBox(localBox(region, region.coordinateScale ?? 1)) : null;
    return box ? (
      <g key={region.id} data-region-label-id={region.id} opacity={region.opacity} transform={scaleTransform(region.coordinateScale ?? 1)}>
        <Plate box={box} text={region.label!} size={11} weight={600} />
      </g>
    ) : null;
  });
}

// --- 7. transition labels ---------------------------------------------------

function EdgeLabels(props: UmlDiagramProps) {
  const { graph, edges, interaction } = props;
  return <>
    <MainLabels {...props} />
    {interaction && edges.map(({ edge, points, labelBox }) =>
      edge.interaction && !edge.isPeripheral && (edge.coordinateScale ?? 1) === 1 && points.length > 0 ? (
        <g key={edge.id} onContextMenu={event => interaction.handlers.onEdgeContextMenu?.(event, edge)}>
          <TransitionInspectionLabels interaction={edge.interaction} points={points}
            nodes={labelBox ? [...graph.nodes, labelBox] : graph.nodes} />
        </g>
      ) : null)}
  </>;
}

function MainLabels({ edges, interaction }: UmlDiagramProps) {
  return edges.map(({ edge, labelLines, labelBox, labelStyle }) => {
    if (!labelLines || !labelBox) return null;
    const scale = edge.coordinateScale ?? 1;
    const local = localBox(labelBox, scale);
    const handlers = edge.isPeripheral || scale !== 1 ? undefined : interaction;
    return <g key={edge.id} opacity={edge.opacity} transform={scaleTransform(scale)}>
      {labelStyle ? (
        <AugmentedEdgeLabel edge={edge} lines={labelLines} box={local} style={labelStyle} interaction={handlers} />
      ) : (
        <g className={classes('edge-label', interaction?.selectedEdgeId === edge.id && 'selected')}
          data-edge-label-id={edge.id} {...labelEvents(edge, local, handlers)}>
          <rect {...local} rx={3} fill={UML_THEME.surface} />
          <Lines x={local.x + local.width / 2} y={local.y + 12} lines={labelLines}
            size={10.5} lineHeight={12} color={UML_THEME.line} />
        </g>
      )}
    </g>;
  });
}

const LAYERS = [
  { name: 'containers', Layer: Containers, passive: false },
  { name: 'regions', Layer: Separators, passive: true },
  { name: 'edges', Layer: Edges, passive: false },
  { name: 'symbols', Layer: Symbols, passive: false },
  { name: 'node-labels', Layer: NodeLabels, passive: true },
  { name: 'region-labels', Layer: RegionNames, passive: true },
  { name: 'edge-labels', Layer: EdgeLabels, passive: false },
];

export function UmlDiagram(props: UmlDiagramProps) {
  return (
    <g fontFamily={UML_THEME.font}>
      {LAYERS.map(({ name, Layer, passive }) => (
        // Passive layers let clicks through to the shape underneath.
        <g key={name} data-layer={name} pointerEvents={passive ? 'none' : undefined}>
          <Layer {...props} />
        </g>
      ))}
    </g>
  );
}
