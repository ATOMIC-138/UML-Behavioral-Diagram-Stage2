import { useId, type PointerEvent } from 'react';
import type { Viewport } from '../editor/geometry';
import { blockBox, relationshipEnds, RELATIONSHIPS, valueLines } from './model';
import type { Block, BlockDefinitionDocument, Relationship, Selection } from './model';

interface Props {
  doc: BlockDefinitionDocument;
  view: Viewport;
  selection: Selection | null;
  source: string | null;
  onBlock: (block: Block, event?: PointerEvent<SVGGElement>) => void;
  onRelationship: (link: Relationship) => void;
}

export function BddDrawing({ doc, view, selection, source, onBlock, onRelationship }: Props) {
  const marker = useId();
  const boxes = new Map(doc.blocks.map((block) => [block.id, blockBox(block)]));
  return (
    <>
      <defs>
        <marker
          id={`${marker}-part`}
          viewBox="-1 -6 16 12"
          refX="0"
          refY="0"
          markerWidth="16"
          markerHeight="12"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M0 0 L7 -4.5 L14 0 L7 4.5 Z" fill="#26374a" />
        </marker>
        <marker
          id={`${marker}-parent`}
          viewBox="-1 -7 16 14"
          refX="14"
          refY="0"
          markerWidth="16"
          markerHeight="14"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M0 -5.5 L14 0 L0 5.5 Z" fill="white" stroke="#26374a" />
        </marker>
        <marker
          id={`${marker}-dependency`}
          viewBox="-1 -6 13 12"
          refX="10"
          refY="0"
          markerWidth="13"
          markerHeight="12"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M0 -5 L10 0 L0 5" fill="none" stroke="#26374a" />
        </marker>
      </defs>
      <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
        {doc.relationships.map((link) => {
          const from = boxes.get(link.source);
          const to = boxes.get(link.target);
          const ends = from && to && relationshipEnds(from, to);
          if (!ends) return null;
          const { start, end } = ends;
          const path = `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
          const selected = selection?.type === 'relationship' && selection.id === link.id;
          return (
            <g
              key={link.id}
              data-bdd-relationship={link.id}
              className={selected ? 'bdd-link is-selected' : 'bdd-link'}
              role="button"
              tabIndex={0}
              aria-label={link.label || RELATIONSHIPS[link.kind]}
              aria-pressed={selected}
              onPointerDown={(event) => {
                if (event.button === 0) {
                  event.stopPropagation();
                  onRelationship(link);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onRelationship(link);
                }
              }}
            >
              <path d={path} fill="none" stroke="transparent" strokeWidth={15} />
              <path
                d={path}
                className="bdd-link-line"
                fill="none"
                strokeDasharray={link.kind === 'dependency' ? '6 4' : undefined}
                markerStart={link.kind === 'composition' ? `url(#${marker}-part)` : undefined}
                markerEnd={
                  link.kind === 'generalization'
                    ? `url(#${marker}-parent)`
                    : link.kind === 'dependency'
                      ? `url(#${marker}-dependency)`
                      : undefined
                }
              />
              {link.label && (
                <text
                  className="bdd-link-label"
                  x={(start.x + end.x) / 2}
                  y={(start.y + end.y) / 2 - 8}
                  textAnchor="middle"
                >
                  {link.label}
                </text>
              )}
            </g>
          );
        })}
        {doc.blocks.map((block) => {
          const box = boxes.get(block.id)!;
          const values = valueLines(block);
          const name = block.name.trim() || 'Block';
          const selected = selection?.type === 'block' && selection.id === block.id;
          const center = box.width / 2;
          return (
            <g
              key={block.id}
              data-bdd-block={block.id}
              transform={`translate(${box.x} ${box.y})`}
              className={selected || source === block.id ? 'bdd-block is-selected' : 'bdd-block'}
              role="button"
              tabIndex={0}
              aria-label={name}
              aria-pressed={selected}
              onPointerDown={(event) => onBlock(block, event)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onBlock(block);
                }
              }}
            >
              <rect width={box.width} height={box.height} className="bdd-block-outline" />
              <text x={center} y="22" textAnchor="middle" className="bdd-stereotype">
                «block»
              </text>
              <text x={center} y="43" textAnchor="middle" className="bdd-block-name">
                {name}
              </text>
              {values.length > 0 && (
                <>
                  <line x1={0} x2={box.width} y1={58} y2={58} className="bdd-block-rule" />
                  <text x={center} y="77" textAnchor="middle" className="bdd-stereotype">
                    values
                  </text>
                  {values.map((line, i) => (
                    <text key={i} x={14} y={98 + i * 18} className="bdd-value">
                      {line}
                    </text>
                  ))}
                </>
              )}
            </g>
          );
        })}
      </g>
    </>
  );
}
