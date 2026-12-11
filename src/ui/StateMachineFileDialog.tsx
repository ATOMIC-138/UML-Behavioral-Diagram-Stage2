import { useLayoutEffect, useRef, useState } from 'react';

interface StateMachineFileDialogProps {
  kind: 'replace' | 'save-as';
  name: string;
  onCancel: () => void;
  onSubmit: (name: string) => string | undefined;
  onDiscard: () => void;
}

export function StateMachineFileDialog({ kind, name, onCancel, onSubmit, onDiscard }: StateMachineFileDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [filename, setFilename] = useState(name);
  const [error, setError] = useState<string>();
  const saveAs = kind === 'save-as';

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>(saveAs ? 'input' : '[data-cancel]')?.focus();
    return () => dialog.close();
  }, [saveAs]);

  const dismiss = (action: () => void) => {
    dialogRef.current?.close();
    action();
  };

  return (
    <dialog
      ref={dialogRef}
      className="unified-modal state-machine-dialog"
      aria-labelledby="state-machine-file-title"
      onCancel={(event) => {
        event.preventDefault();
        dismiss(onCancel);
      }}
    >
      <div className="unified-modal-head">
        <h3 id="state-machine-file-title">{saveAs ? '另存狀態機 JSON' : '有未儲存的變更'}</h3>
      </div>
      <form onSubmit={(event) => {
        event.preventDefault();
        const message = onSubmit(filename);
        if (message) setError(message);
        else dialogRef.current?.close();
      }}>
        {saveAs ? (
          <label className="inline-field">
            <span>檔名</span>
            <input value={filename} onChange={(event) => setFilename(event.target.value)} required />
            <span>.json</span>
          </label>
        ) : (
          <p>要先儲存「{name}」的變更嗎？</p>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="saved-actions">
          <button type="submit">{saveAs ? '另存' : '儲存'}</button>
          {!saveAs && <button type="button" onClick={() => dismiss(onDiscard)}>捨棄</button>}
          <button type="button" data-cancel onClick={() => dismiss(onCancel)}>取消</button>
        </div>
      </form>
    </dialog>
  );
}
