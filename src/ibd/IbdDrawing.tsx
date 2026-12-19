import type { KeyboardEvent, PointerEvent } from 'react';
import { boxCenter, type Box, type Viewport } from '../editor/geometry';
import { textWidth } from '../editor/umlGeometry';
import type { Point } from '../types/graph';
import { PORT_SIDES, type InternalBlockDocument, type Port } from './model';

const qualifiedName = (name: string, type: string, fallback: string) =>
  type.trim() ? `${name.trim()} : ${type.trim()}`.trimStart() : name.trim() || fallback;

function labelWidth(ports: Port[]) {
  return ports.reduce((width, port) => Math.max(width, textWidth(qualifiedName(port.name, port.type, 'port'), 12)), 0);
}

export function internalBlockLayout(doc: InternalBlockDocument) {
  const portsByOwner = new Map<string | null, Port[]>();
  for (const port of doc.ports) {
    const group = portsByOwner.get(port.partId);
    if (group) group.push(port);
    else portsByOwner.set(port.partId, [port]);
  }
  const parts = doc.parts.map((part) => {
    const label = qualifiedName(part.name, part.type, 'part');
    const ports = portsByOwner.get(part.id) ?? [];
    const count = (side: Port['side']) => ports.filter((port) => port.side === side).length;
    const width = Math.max(140, textWidth(label, 15) + 36, (Math.max(count('top'), count('bottom')) + 1) * (labelWidth(ports) + 16));
    const height = Math.max(72, (Math.max(count('left'), count('right')) + 1) * 26);
    const box = { x: part.x - width / 2, y: part.y - height / 2, width, height };
    return { part, ports, label, box };
  });
  const title = `ibd [block] ${doc.blockName.trim() || 'Block'}`;
  const headingWidth = textWidth(title, 14) + 32;
  const boundaryPorts = portsByOwner.get(null) ?? [];
  const horizontalPortCount = Math.max(...['top', 'bottom'].map((side) => boundaryPorts.filter((port) => port.side === side).length));
  const verticalPortCount = Math.max(...['left', 'right'].map((side) => boundaryPorts.filter((port) => port.side === side).length));
  const sideMargin = Math.max(64, labelWidth(doc.ports) + 26);
  const x = parts.reduce((left, { box }) => Math.min(left, box.x - sideMargin), 0);
  const y = parts.reduce((top, { box }) => Math.min(top, box.y - 76), 0);
  const right = parts.reduce((edge, { box }) => Math.max(edge, box.x + box.width + sideMargin), 600);
  const bottom = parts.reduce((edge, { box }) => Math.max(edge, box.y + box.height + 60), 375);
  const frame = {
    x, y,
    width: Math.max(right - x, headingWidth + (horizontalPortCount + 1) * (labelWidth(boundaryPorts) + 32)),
    height: Math.max(bottom - y, 32 + (verticalPortCount + 1) * 28),
  };
  const attachPorts = (box: Box, ports: Port[], boundary = false) => PORT_SIDES.flatMap((side) => {
    const group = ports.filter((port) => port.side === side);
    return group.map((port, index) => {
      const fraction = (index + 1) / (group.length + 1);
      const verticalInset = boundary ? 32 : 0;
      const horizontalInset = boundary && side === 'top' ? headingWidth : 0;
      const across = box.x + horizontalInset + (box.width - horizontalInset) * fraction;
      const down = box.y + verticalInset + (box.height - verticalInset) * fraction;
      const point = {
        left: { x: box.x, y: down }, right: { x: box.x + box.width, y: down },
        top: { x: across, y: box.y }, bottom: { x: across, y: box.y + box.height },
      }[side];
      return { port, point, boundary, label: qualifiedName(port.name, port.type, 'port') };
    });
  });
  const ports = [...attachPorts(frame, boundaryPorts, true), ...parts.flatMap(({ box, ports }) => attachPorts(box, ports))];
  return { parts, ports, frame, title, headingWidth };
}

function clippedPoint(center: Point, toward: Point, box?: Box): Point {
  if (!box) return center;
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const scale = Math.max(1, 2 * Math.abs(dx) / box.width, 2 * Math.abs(dy) / box.height);
  return { x: center.x + dx / scale, y: center.y + dy / scale };
}

interface Props {
  doc: InternalBlockDocument;
  layout: ReturnType<typeof internalBlockLayout>;
  view: Viewport;
  selected: string | null;
  source: string | null;
  onElement: (id: string, event?: PointerEvent<SVGGElement>) => void;
}

export function IbdDrawing({ doc, layout, view, selected, source, onElement }: Props) {
  const { frame, parts, ports, title, headingWidth } = layout;
  const partBoxes = new Map(parts.map(({ part, box }) => [part.id, box]));
  const centers = new Map([...parts.map(({ part, box }) => [part.id, boxCenter(box)] as const),
    ...ports.map(({ port, point }) => [port.id, point] as const)]);
  const itemProps = (id: string, label: string) => ({
    role: 'button', tabIndex: 0, 'aria-label': label, 'aria-pressed': selected === id || source === id,
    onPointerDown: (event: PointerEvent<SVGGElement>) => onElement(id, event),
    onKeyDown: (event: KeyboardEvent<SVGGElement>) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      onElement(id);
    },
  });

  return (
    <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
      <rect className="ibd-frame" {...frame} />
      <path className="ibd-heading" d={`M ${frame.x} ${frame.y + 28} h ${headingWidth - 10} l 10 -10 v -18`} />
      <text className="ibd-title" x={frame.x + 10} y={frame.y + 19}>{title}</text>
      {doc.connectors.map((link) => {
        const from = centers.get(link.source);
        const to = centers.get(link.target);
        if (!from || !to) return null;
        const start = clippedPoint(from, to, partBoxes.get(link.source));
        const end = clippedPoint(to, from, partBoxes.get(link.target));
        const line = { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
        return (
          <g key={link.id} className="ibd-connector" {...itemProps(link.id, `Connector ${link.name || link.id}`)}>
            <line className="ibd-connector-hit" {...line} />
            <line className="ibd-connector-line ibd-outline" {...line} />
            {link.name && <text className="ibd-label" textAnchor="middle" x={(start.x + end.x) / 2} y={(start.y + end.y) / 2 - 7}>{link.name}</text>}
          </g>
        );
      })}
      {parts.map(({ part, label, box }) => (
        <g key={part.id} className="ibd-part" {...itemProps(part.id, `Part ${label}`)}>
          <rect className="ibd-part-box ibd-outline" {...box} />
          <text className="ibd-part-label" textAnchor="middle" dominantBaseline="central" x={part.x} y={part.y}>{label}</text>
        </g>
      ))}
      {ports.map(({ port, point, boundary, label }) => {
        const direction = boundary ? -1 : 1;
        const dx = port.side === 'left' ? -11 * direction : port.side === 'right' ? 11 * direction : 0;
        const dy = port.side === 'top' ? -15 * direction : port.side === 'bottom' ? 15 * direction : 0;
        return (
          <g key={port.id} className="ibd-port" {...itemProps(port.id, `${boundary ? 'Boundary port' : 'Port'} ${label}`)}>
            <rect className="ibd-port-hit" pointerEvents="all" x={point.x - 11} y={point.y - 11} width={22} height={22} />
            <rect className="ibd-port-box ibd-outline" x={point.x - 5} y={point.y - 5} width={10} height={10} />
            <text className="ibd-label" textAnchor={dx < 0 ? 'end' : dx > 0 ? 'start' : 'middle'} dominantBaseline="central" x={point.x + dx} y={point.y + dy}>{label}</text>
          </g>
        );
      })}
    </g>
  );
}
