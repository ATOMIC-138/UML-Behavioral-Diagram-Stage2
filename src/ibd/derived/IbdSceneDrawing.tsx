/**
 * Draws a generated IBD scene (src/ibd/generate.ts). Interaction is reported through `onElement`;
 * with `interactive` off (SVG export) nothing is focusable and no selection is drawn.
 */
import type { KeyboardEvent, PointerEvent } from 'react';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { polylinePath } from '../../editor/geometry';
import type { Point } from '../../types/graph';
import { directionGlyph, portLabelPosition, type IbdScene, type PartOccurrence, type PortOccurrence } from './generate';
import type { PortSide } from './view';

export type IbdElementKind = 'part' | 'port' | 'connector' | 'flow' | 'note' | 'label' | 'property' | 'resize';

interface Props {
  scene: IbdScene;
  view?: { x: number; y: number; scale: number };
  selected?: string | null;
  /** Highlighted as a pending connector / reconnection end. */
  source?: string | null;
  interactive?: boolean;
  onElement?: (kind: IbdElementKind, key: string, event?: PointerEvent<SVGGElement>) => void;
}

const OUT: Record<PortSide, Point> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 } };

export function IbdSceneDrawing({ scene, view = { x: 0, y: 0, scale: 1 }, selected = null, source = null, interactive = true, onElement }: Props) {
  const { frame, headingWidth, title } = scene;
  const itemProps = (kind: IbdElementKind, key: string, label: string) =>
    interactive
      ? {
          role: 'button',
          tabIndex: 0,
          'aria-label': label,
          'aria-pressed': selected === key || source === key,
          'data-key': key,
          onPointerDown: (event: PointerEvent<SVGGElement>) => onElement?.(kind, key, event),
          onKeyDown: (event: KeyboardEvent<SVGGElement>) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            event.stopPropagation();
            onElement?.(kind, key);
          },
        }
      : { 'data-key': key };

  const compartmentY = frame.y + frame.height - scene.frameCompartments.reduce((n, c) => n + (c.lines.length + 1) * 16, 0) - 12;
  return (
    <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`} className="ibd-scene">
      <rect className="ibd-frame" {...frame} />
      <path className="ibd-heading" d={`M ${frame.x} ${frame.y + 28} h ${headingWidth - 10} l 10 -10 v -18`} />
      <text className="ibd-title" x={frame.x + 10} y={frame.y + 19}>{title}</text>
      {scene.frameCompartments.length > 0 && (
        <g className="ibd-frame-compartments">
          <line className="ibd-divider" x1={frame.x} x2={frame.x + frame.width} y1={compartmentY - 6} y2={compartmentY - 6} />
          {scene.frameCompartments.flatMap((c, ci, all) => {
            const before = all.slice(0, ci).reduce((n, x) => n + (x.lines.length + 1) * 16, 0);
            return [c.title, ...c.lines].map((line, i) => (
              <text key={`${c.title}-${i}`} className={i === 0 ? 'ibd-compartment-title' : 'ibd-compartment-line'} x={frame.x + 12} y={compartmentY + 8 + before + i * 16}>{line}</text>
            ));
          })}
        </g>
      )}

      {scene.parts.map((p) => <PartShape key={p.key} part={p} itemProps={itemProps} />)}

      {scene.connectors.map((c) => (
        <g key={c.key} className={`ibd-connector${c.connector.kind === 'binding' ? ' ibd-binding' : ''}`} {...itemProps('connector', c.key, `Connector ${c.label || c.connector.id}`)}>
          <path className="ibd-connector-hit" d={polylinePath(c.points)} />
          <path className="ibd-connector-line ibd-outline" d={polylinePath(c.points)} />
          {c.ends.some((e) => !e.exact) && c.ends.map((e, i) => !e.exact && (
            <circle key={i} className="ibd-collapsed-end" cx={i === 0 ? c.points[0].x : c.points.at(-1)!.x} cy={i === 0 ? c.points[0].y : c.points.at(-1)!.y} r={3} />
          ))}
          {c.connector.directed && <ArrowHead at={c.points.at(-1)!} from={c.points.at(-2)!} />}
          {c.assemblies.map((s) => (
            <g key={s.name} className="ibd-assembly" data-interface={s.name}>
              <g transform={`translate(${s.at.x} ${s.at.y}) rotate(${s.angle})`}>
                <path className="ibd-assembly-gap" d="M -6 0 H 10" />
                <circle className="ibd-ball ibd-outline" r={6} />
                <path className="ibd-socket ibd-outline" d="M 0 -10 A 10 10 0 0 1 0 10" />
              </g>
              <text className="ibd-label" textAnchor="middle" x={s.labelAt.x} y={s.labelAt.y}>{s.name}</text>
            </g>
          ))}
          {c.endLabels.map((l, i) => <text key={i} className="ibd-label ibd-end-label" x={l.at.x} y={l.at.y}>{l.text}</text>)}
        </g>
      ))}

      {scene.connectors.flatMap((c) => c.flows.map((f) => (
        <g key={f.key} className="ibd-flow" {...itemProps('flow', f.key, `Item flow ${f.label}`)}>
          <path className="ibd-flow-marker" d="M 7 0 L -6 -6 L -6 6 Z" transform={`translate(${f.at.x} ${f.at.y}) rotate(${f.angle})`} />
          <text className="ibd-label ibd-flow-label" x={f.labelAt.x} y={f.labelAt.y} textAnchor="middle">{f.label}</text>
        </g>
      )))}

      {scene.connectors.filter((c) => c.label).map((c) => (
        <g key={`${c.key}!label`} className="ibd-connector-label" data-label-of={c.key} onPointerDown={interactive ? (event) => onElement?.('label', c.key, event) : undefined}>
          <text className="ibd-label" textAnchor="middle" x={c.labelAt.x} y={c.labelAt.y}>{c.label}</text>
        </g>
      ))}

      {scene.connectors.map((c) => c.property && (
        <g key={`${c.key}!property`} className="ibd-connector-property" data-property={c.property.id} onPointerDown={interactive ? (event) => onElement?.('property', c.key, event) : undefined}>
          <line className="ibd-note-anchor" x1={c.property.anchor.x} y1={c.property.anchor.y} x2={c.property.box.x + c.property.box.width / 2} y2={c.property.box.y + c.property.box.height / 2} />
          <rect className="ibd-part-box ibd-outline" {...c.property.box} />
          <text className="ibd-compartment-line" textAnchor="middle" dominantBaseline="central" x={c.property.box.x + c.property.box.width / 2} y={c.property.box.y + 13}>{c.property.label}</text>
        </g>
      ))}

      {interactive && scene.parts.filter((p) => p.key === selected).map((p) => (
        <rect key="resize" className="ibd-resize" aria-label={`Resize ${p.label}`} x={p.box.x + p.box.width - 5} y={p.box.y + p.box.height - 5} width={10} height={10}
          onPointerDown={(event) => onElement?.('resize', p.key, event as unknown as PointerEvent<SVGGElement>)} />
      ))}

      {scene.ports.map((p) => <PortShape key={p.key} port={p} itemProps={itemProps} />)}

      {scene.notes.map((n) => (
        <g key={n.id} className={`ibd-note ibd-note-${n.kind}`} {...itemProps('note', n.id, `Note ${n.lines[0] ?? ''}`)}>
          {n.anchors.map((a, i) => <line key={i} className="ibd-note-anchor" x1={n.box.x} y1={n.box.y + 12} x2={a.x} y2={a.y} />)}
          <path className="ibd-note-box" d={`M ${n.box.x} ${n.box.y} h ${n.box.width - 10} l 10 10 v ${n.box.height - 10} h ${-n.box.width} Z`} />
          {n.lines.map((line, i) => <text key={i} className="ibd-compartment-line" x={n.box.x + 10} y={n.box.y + 18 + i * 16}>{n.kind === 'constraint' ? `{${line}}` : line}</text>)}
        </g>
      ))}
    </g>
  );
}

type ItemProps = (kind: IbdElementKind, key: string, label: string) => Record<string, unknown>;

function PartShape({ part, itemProps }: { part: PartOccurrence; itemProps: ItemProps }) {
  const { box } = part;
  const kind = part.property.kind;
  const titleY = part.expanded ? box.y + 20 : part.compartments.length ? box.y + 22 : box.y + box.height / 2;
  let lineY = titleY + 14;
  return (
    <g className={`ibd-part ibd-part-${kind}${part.depth ? ' ibd-nested' : ''}`} {...itemProps('part', part.key, `${kind === 'reference' ? 'Reference' : kind === 'value' ? 'Value' : 'Part'} ${part.label}`)}>
      <rect className={`ibd-part-box ibd-outline${kind === 'reference' ? ' ibd-dashed' : ''}`} {...box} rx={kind === 'value' ? 6 : 0} />
      {part.type?.kind === 'actor' && <ActorFigure x={box.x + 16} y={box.y + box.height / 2} />}
      <text className="ibd-part-label" textAnchor="middle" dominantBaseline="central" x={box.x + box.width / 2 + (part.type?.kind === 'actor' ? 10 : 0)} y={titleY}>{part.label}</text>
      {part.multiplicity && <text className="ibd-label ibd-multiplicity" textAnchor="end" x={box.x + box.width - 6} y={box.y + 14}>{part.multiplicity}</text>}
      {part.hasInternals && !part.recursive && (
        <text className="ibd-expander" x={box.x + 6} y={box.y + 14}>{part.expanded ? '⊟' : '⊞'}</text>
      )}
      {part.usageCount > 0 && <text className="ibd-label ibd-usage" x={box.x + 6} y={box.y + box.height - 6}>{`⇢${part.usageCount}`}</text>}
      {part.compartments.map((c) => {
        const top = lineY;
        lineY += (c.lines.length + 1) * 16;
        return (
          <g key={c.title}>
            <line className="ibd-divider" x1={box.x} x2={box.x + box.width} y1={top - 4} y2={top - 4} />
            <text className="ibd-compartment-title" textAnchor="middle" x={box.x + box.width / 2} y={top + 9}>{c.title}</text>
            {c.lines.map((l, i) => <text key={i} className="ibd-compartment-line" x={box.x + 10} y={top + 25 + i * 16}>{l}</text>)}
          </g>
        );
      })}
    </g>
  );
}

function PortShape({ port, itemProps }: { port: PortOccurrence; itemProps: ItemProps }) {
  const { side, boundary, size, symbol } = port;
  // Everything outside an enlarged symbol (label, interfaces) starts from its outer edge.
  const point = port.attach;
  const n = OUT[side];
  const sign = boundary ? -1 : 1;
  const labelAt = portLabelPosition(port);
  const glyph = directionGlyph(port.direction, side, boundary);
  const interfaces = [
    ...port.provided.map((name) => ({ name, kind: 'provided' as const })),
    ...port.required.map((name) => ({ name, kind: 'required' as const })),
  ].filter((i) => !port.assembled.includes(i.name));
  return (
    <g className={`ibd-port ibd-port-${port.port.kind}${port.parentPortKey ? ' ibd-port-nested' : ''}`} {...itemProps('port', port.key, portAccessibleName(port))}>
      <rect className="ibd-port-hit" {...(symbol ?? { x: point.x - 11, y: point.y - 11, width: 22, height: 22 })} />
      <rect className="ibd-port-box ibd-outline" {...(symbol ?? { x: point.x - size / 2, y: point.y - size / 2, width: size, height: size })} />
      {symbol && port.compartments.flatMap((c, ci, all) => {
        const before = all.slice(0, ci).reduce((sum, x) => sum + x.lines.length + 1, 0);
        return [c.title, ...c.lines].map((line, i) => (
          <text key={`${c.title}-${i}`} className={i === 0 ? 'ibd-compartment-title' : 'ibd-compartment-line'} x={symbol.x + 8} y={symbol.y + 16 + (before + i) * 16}>{line}</text>
        ));
      })}
      {glyph && !symbol && <text className="ibd-port-glyph" textAnchor="middle" dominantBaseline="central" x={point.x} y={point.y + 0.5}>{glyph}</text>}
      {interfaces.map((itf, i) => {
        const len = 22 + i * 4;
        const shift = (i - (interfaces.length - 1) / 2) * 16;
        const base = { x: point.x + n.y * shift, y: point.y + n.x * shift };
        const end = { x: base.x + n.x * sign * len, y: base.y + n.y * sign * len };
        const angle = (Math.atan2(n.y * sign, n.x * sign) * 180) / Math.PI;
        return (
          <g key={`${itf.kind}-${itf.name}`} className={`ibd-interface ibd-${itf.kind}`}>
            <line className="ibd-outline" x1={base.x + n.x * sign * (size / 2)} y1={base.y + n.y * sign * (size / 2)} x2={end.x} y2={end.y} />
            {itf.kind === 'provided'
              ? <circle className="ibd-ball ibd-outline" cx={end.x + n.x * sign * 6} cy={end.y + n.y * sign * 6} r={6} />
              : <path className="ibd-socket ibd-outline" d="M 0 -8 A 8 8 0 0 1 0 8" transform={`translate(${end.x} ${end.y}) rotate(${angle})`} />}
            <text className="ibd-label" x={end.x + n.x * sign * 16 + (n.y ? 8 : 0)} y={end.y + n.y * sign * 18 + (n.x ? -8 : 0)}
              textAnchor={n.x * sign < 0 ? 'end' : 'start'}>{itf.name}</text>
          </g>
        );
      })}
      <text className="ibd-label ibd-port-label" textAnchor={labelAt.anchor} dominantBaseline="central" x={labelAt.x} y={labelAt.y}>{port.label}</text>
      {port.hasNested && !port.parentPortKey && <text className="ibd-label ibd-expander" x={point.x + 8} y={point.y + 16}>{port.expanded ? '⊟' : '⊞'}</text>}
    </g>
  );
}

function ActorFigure({ x, y }: Point) {
  return <path className="ibd-actor ibd-outline" d={`M ${x} ${y - 4} v 10 m -7 -6 h 14 m -7 6 l -6 8 m 6 -8 l 6 8 M ${x + 4} ${y - 8} a 4 4 0 1 1 -8 0 a 4 4 0 1 1 8 0`} />;
}

/** "Port name : Type" first (what people search for), the stereotype after it. */
export function portAccessibleName(port: PortOccurrence): string {
  const stereotype = port.port.kind === 'proxy' ? ' «proxy»' : port.port.kind === 'full' ? ' «full»' : '';
  const plain = port.label.replace(/^\^?(«proxy» |«full» )/, port.label.startsWith('^') ? '^' : '');
  return `${port.boundary ? 'Boundary port' : 'Port'} ${plain}${stereotype}`;
}

function ArrowHead({ at, from }: { at: Point; from: Point }) {
  const angle = (Math.atan2(at.y - from.y, at.x - from.x) * 180) / Math.PI;
  return <path className="ibd-arrow" d="M 0 0 L -10 -5 M 0 0 L -10 5" transform={`translate(${at.x} ${at.y}) rotate(${angle})`} />;
}

/** Bounding box of everything drawn (frame and notes). */
export function sceneBounds(scene: IbdScene) {
  const boxes = [scene.frame, ...scene.notes.map((n) => n.box), ...scene.connectors.flatMap((c) => (c.property ? [c.property.box] : []))];
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
}

const EXPORT_STYLE = `
.ibd-frame{fill:#fff;stroke:#26374a;stroke-width:1.5}.ibd-heading,.ibd-outline{stroke:#26374a;stroke-width:1.5;fill:none}
.ibd-part-box,.ibd-port-box,.ibd-ball{fill:#fff}.ibd-dashed{stroke-dasharray:6 4}.ibd-connector-hit,.ibd-port-hit{display:none}
.ibd-binding .ibd-connector-line{stroke-dasharray:2 3}.ibd-divider{stroke:#26374a;stroke-width:1}
text{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;fill:#26374a}.ibd-title{font-size:14px;font-weight:600}
.ibd-part-label{font-size:14px}.ibd-label,.ibd-compartment-line{font-size:12px}.ibd-compartment-title{font-size:11px;font-style:italic}
.ibd-port-glyph{font-size:9px}.ibd-flow-marker{fill:#26374a}.ibd-arrow{stroke:#26374a;stroke-width:1.5;fill:none}
.ibd-note-box{fill:#fffbe6;stroke:#26374a}.ibd-note-anchor{stroke:#26374a;stroke-dasharray:3 3}.ibd-collapsed-end{fill:#26374a}
.ibd-assembly-gap{stroke:#fff;stroke-width:4}.ibd-actor,.ibd-socket{fill:none}.ibd-expander,.ibd-usage{display:none}`;

/** Standalone SVG without selection, focus or editing handles. */
export function exportIbdSvg(scene: IbdScene): string {
  const b = sceneBounds(scene);
  const pad = 20;
  const box = { x: Math.floor(b.x - pad), y: Math.floor(b.y - pad), width: Math.ceil(b.width + pad * 2), height: Math.ceil(b.height + pad * 2) };
  const body = renderToStaticMarkup(h(IbdSceneDrawing, { scene, interactive: false }));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" width="${box.width}" height="${box.height}"><style>${EXPORT_STYLE}</style>${body}</svg>\n`;
}
