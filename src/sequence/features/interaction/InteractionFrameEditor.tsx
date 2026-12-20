import { useEffect, useRef, useState } from 'react';
import { newId } from '../../contracts/foundation.js';
import type { SequenceLayoutModel } from '../../types';
import { parameterDirections, storedInteractionDefinition, type FormalParameter } from './model';

interface Props {
  model: SequenceLayoutModel;
  onClose(): void;
  onSave(name: string, parameters: FormalParameter[]): boolean;
}

export function InteractionFrameEditor({ model, onClose, onSave }: Props) {
  const definition = storedInteractionDefinition(model);
  const [name, setName] = useState(definition?.name ?? (model.title || model.diagramId));
  const [parameters, setParameters] = useState(definition?.parameters ?? []);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const updateParameter = (id: string, patch: Partial<FormalParameter>) =>
    setParameters(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row));

  return (
    <dialog ref={dialog} className="dsd-interaction-frame-dialog" aria-label="Edit SD frame"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => event.stopPropagation()}>
      <form className="ie-card" onSubmit={event => {
        event.preventDefault();
        try {
          if (!onSave(name, parameters)) throw new Error('The diagram rejected this edit.');
          onClose();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }}>
        <div className="ie-header"><h2>SD frame and formal parameters</h2></div>
        <div className="ie-body">
          <label className="ie-field">
            <span>Interaction name</span>
            <input required value={name} onChange={event => setName(event.target.value)} />
          </label>
          {parameters.map((parameter, index) => (
            <fieldset key={parameter.id}>
              <legend>Parameter {index + 1}</legend>
              <div className="ie-grid3">
                <label className="ie-field"><span>Name</span>
                  <input required value={parameter.name} onChange={event => updateParameter(parameter.id, { name: event.target.value })} />
                </label>
                <label className="ie-field"><span>Direction</span>
                  <select value={parameter.direction} onChange={event => updateParameter(parameter.id, {
                    direction: event.target.value as FormalParameter['direction'],
                  })}>
                    {parameterDirections.map(direction => <option key={direction}>{direction}</option>)}
                  </select>
                </label>
                <label className="ie-field"><span>Type</span>
                  <input required value={parameter.type} onChange={event => updateParameter(parameter.id, { type: event.target.value })} />
                </label>
              </div>
              <button type="button" onClick={() => setParameters(rows => rows.filter(row => row.id !== parameter.id))}>
                Remove parameter
              </button>
            </fieldset>
          ))}
          <button type="button" onClick={() => {
            const parameter: FormalParameter = { id: newId('parameter'), name: '', direction: 'in', type: '' };
            setParameters(rows => [...rows, parameter]);
          }}>Add parameter</button>
          {error && <div className="ie-error" role="alert">{error}</div>}
        </div>
        <div className="ie-footer">
          <span className="ie-spacer" />
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="ie-primary">Save SD frame</button>
        </div>
      </form>
    </dialog>
  );
}
