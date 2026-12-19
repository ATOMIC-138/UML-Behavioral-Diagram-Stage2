import { useId, type KeyboardEvent, type PointerEvent } from 'react';
import { engine, type Snapshot } from './relationship-engine.mjs';

/** Render only relationships; retain the existing BddDrawing block boxes and viewport.
 * Caller must supply M/N's authoritative projection and existing blockBox geometry.
 */
export function SRelationshipLayer({ snapshot, onSelect, compactInterfaces = true }: {
  snapshot: Snapshot;
  onSelect: (relationshipId: string) => void;
  compactInterfaces?: boolean;
}) {
  const markerPrefix = 's-bdd-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const find = (target: EventTarget | null) => target instanceof Element
    ? target.closest('[data-bdd-relationship]')?.getAttribute('data-bdd-relationship') : null;
  const pointer = (event: PointerEvent<SVGGElement>) => {
    const id = find(event.target);
    if (id && event.button === 0) { event.stopPropagation(); onSelect(id); }
  };
  const key = (event: KeyboardEvent<SVGGElement>) => {
    const id = find(event.target);
    if (id && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onSelect(id); }
  };
  // The projection reader validates IDs, numeric coordinates, bounds and references;
  // engine escapes every semantic text/ID before constructing SVG markup.
  const validated = engine.readSnapshot(snapshot);
  const markup = engine.renderRelationships(validated.records, validated.definitions, validated.view,
    { prefix: markerPrefix, sets: validated.sets, compactInterfaces, interactive: true });
  return <g onPointerDown={pointer} onKeyDown={key} dangerouslySetInnerHTML={{ __html: markup }} />;
}
