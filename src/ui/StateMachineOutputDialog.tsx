import { useLayoutEffect, useRef } from 'react';
import type { OutputAction, OutputScope } from '../editor/diagramOutput';

interface StateMachineOutputDialogProps {
  action: OutputAction;
  onConfirm: (scope: OutputScope) => void;
  onCancel: () => void;
}

export function StateMachineOutputDialog({ action, onConfirm, onCancel }: StateMachineOutputDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = action === 'print' ? 'Print' : 'Export to PDF';

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const cancel = () => {
    ref.current?.close();
    onCancel();
  };

  return (
    <dialog
      ref={ref}
      className="unified-modal state-machine-dialog"
      aria-labelledby="state-machine-output-title"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <div className="unified-modal-head">
        <h3 id="state-machine-output-title">{title}</h3>
      </div>
      <form onSubmit={(event) => {
        event.preventDefault();
        const scope = new FormData(event.currentTarget).get('output-scope');
        ref.current?.close();
        onConfirm(scope === 'current' ? 'current' : 'entire');
      }}>
        <fieldset className="state-machine-output-options">
          <legend>選擇輸出範圍</legend>
          <label>
            <input type="radio" name="output-scope" value="entire" defaultChecked />
            <span>Entire Diagram <small>整張圖，包含畫布外的內容</small></span>
          </label>
          <label>
            <input type="radio" name="output-scope" value="current" />
            <span>Current View <small>依目前縮放與平移裁切</small></span>
          </label>
        </fieldset>
        <div className="saved-actions">
          <button type="button" onClick={cancel}>取消</button>
          <button type="submit">{title}</button>
        </div>
      </form>
    </dialog>
  );
}
