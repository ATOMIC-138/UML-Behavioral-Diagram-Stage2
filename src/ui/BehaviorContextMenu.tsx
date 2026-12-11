/** Group C, Member 2: right-click behavior inspection and interaction name editor. */
import { useState, type FormEvent } from 'react';
import { behaviorInspection } from '../editor/behaviorMenuModel';
import type { Point, TransitionEdge } from '../types/graph';

interface Props {
  edge: TransitionEdge;
  position: Point;
  onRename: (edgeId: string, newName: string) => void;
  onClose: () => void;
  onOpenReference?: (name: string) => void;
}

export function BehaviorContextMenu({ edge, position, onRename, onClose, onOpenReference }: Props) {
  const definition = edge.augmentedInteraction?.behavior?.definition;
  const fields = behaviorInspection(edge);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(edge.augmentedInteraction?.behavior?.name ?? '');

  const commit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onRename(edge.id, name);
    onClose();
  };

  return (
    <div
      className="context-menu behavior-context-menu"
      role="menu"
      aria-label={`Behavior for transition ${edge.id}`}
      style={{ left: position.x, top: position.y }}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}
    >
      <div className="behavior-menu-title">Behavior <span className="behavior-edge-id">({edge.id})</span></div>
      <dl className="behavior-menu-details">
        <dt>Precode</dt><dd>{fields.precode}</dd>
        <dt>Name</dt><dd>{fields.name}</dd>
        <dt>Behavior</dt><dd>{definition?.kind === 'reference' && onOpenReference ? (
          <button type="button" onClick={() => onOpenReference(definition.value)}>{fields.behavior}</button>
        ) : fields.behavior}</dd>
        <dt>Postcode</dt><dd>{fields.postcode}</dd>
      </dl>
      {editing ? (
        <form className="behavior-edit-form" onSubmit={commit}>
          <label htmlFor="interaction-name-input">Interaction name</label>
          <input
            id="interaction-name-input"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Enter interaction name"
            maxLength={200}
          />
          <div className="behavior-menu-actions">
            <button type="submit">Save name</button>
            <button type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" role="menuitem" onClick={() => setEditing(true)}>Edit Interaction Name...</button>
      )}
    </div>
  );
}
