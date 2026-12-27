/** Group C, Member 2: right-click behavior inspection and interaction name editor. */
import { useState, type FormEvent } from 'react';
import { behaviorInspection, interactionName } from '../editor/behaviorMenuModel';
import type { Point, TransitionEdge } from '../types/graph';

interface Props {
  edge: TransitionEdge;
  position?: Point;
  embedded?: boolean;
  onRename: (edgeId: string, newName: string) => void;
  onClose: () => void;
  onOpenReference?: (name: string) => void;
}

export function BehaviorContextMenu({ edge, position, embedded, onRename, onClose, onOpenReference }: Props) {
  const fields = behaviorInspection(edge);
  const referencedProcess = fields.referencedProcess;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(interactionName(edge));

  const commit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onRename(edge.id, name);
    onClose();
  };

  return (
    <div
      className={embedded ? "behavior-context-menu behavior-menu-embedded" : "context-menu behavior-context-menu"}
      role={embedded ? "group" : "menu"}
      aria-label={`Behavior for transition ${edge.id}`}
      style={position ? { left: position.x, top: position.y } : undefined}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="behavior-menu-title">
        Behavior <span className="behavior-edge-id">({edge.id})</span>
      </div>
      <dl className="behavior-menu-details">
        <dt>Precode</dt><dd>{fields.precode}</dd>
        <dt>Name</dt><dd>{fields.name}</dd>
        <dt>Behavior</dt>
        <dd>
          {referencedProcess && onOpenReference ? (
            <button type="button" onClick={() => onOpenReference(referencedProcess)}>
              {fields.behavior}
            </button>
          ) : fields.behavior}
        </dd>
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
            <button type="button" onClick={() => {
              setName(interactionName(edge));
              setEditing(false);
            }}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" role="menuitem" onClick={() => setEditing(true)}>
          Edit Interaction Name...
        </button>
      )}
    </div>
  );
}