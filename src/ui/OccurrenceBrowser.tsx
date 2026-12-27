import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Library } from '../shared/libraries/model';
import { occurrenceIndex, type Occurrence, type projectCanvases, type Results } from '../shared/libraries/occurrences';

type Props = { library: Library; recordId: string; read: () => ReturnType<typeof projectCanvases> };
export type DrawingFrame = HTMLIFrameElement & { occurrence?: Occurrence };

export function OccurrenceBrowser({ library, recordId, read }: Props) {
  const [results, setResults] = useState<Results>();
  const [opened, setOpened] = useState<Occurrence>();
  const opener = useRef<HTMLElement | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  function find() {
    const { canvases, issues } = read();
    const result = occurrenceIndex(library, canvases).get(recordId);
    return { entries: result?.entries ?? [], issues: [...new Set([...issues, ...(result?.issues ?? [])])] };
  }
  function open(entry: Occurrence) {
    const fresh = find();
    const matches = fresh.entries.filter(item => item.key === entry.key);
    if (matches.length !== 1) {
      setResults({ ...fresh, issues: ['Occurrence missing or ambiguous. Review the refreshed results.', ...fresh.issues] });
      return;
    }
    opener.current = document.activeElement as HTMLElement | null;
    setOpened(matches[0]);
  }
  useEffect(() => {
    if (!opened) return;
    const current = dialog.current!;
    current.showModal();
    return () => { current.close(); opener.current?.focus({ preventScroll: true }); };
  }, [opened]);
  return <section aria-label="Library occurrence search">
    <button type="button" onClick={() => setResults(find())}>Find occurrences</button>
    {results && <div aria-live="polite">
      {!results.entries.length && <p>No verified occurrences.</p>}
      {results.issues.map(issue => <p key={issue}>{issue}</p>)}
      {results.entries.map(entry => <button key={entry.key} type="button" onClick={() => open(entry)}>
        Open {entry.location} · {entry.id} · {entry.element}
      </button>)}
    </div>}
    {opened && createPortal(<dialog ref={dialog} aria-label="Library occurrence"
      style={{ width: '92vw', maxWidth: 'none', border: '1px solid #64748b', borderRadius: 8 }}
      onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); setOpened(undefined); }}>
      <button type="button" onClick={() => setOpened(undefined)}>Return to Library Manager</button>
      <p>{opened.location} · {opened.id} · {opened.element} (read-only)</p>
      {opened.source && <pre style={{ whiteSpace: 'pre-wrap' }}>{opened.source.text.slice(0, opened.source.start)}
        <mark>{opened.source.text.slice(opened.source.start, opened.source.end)}</mark>{opened.source.text.slice(opened.source.end)}</pre>}
      {opened.canvas && <iframe title="Selected diagram occurrence" style={{ width: '100%', height: '72vh', border: 0 }}
        ref={frame => {
          if (frame && !(frame as DrawingFrame).occurrence) {
            (frame as DrawingFrame).occurrence = opened;
            // Pass data only through this same-origin frame, never URL or browser storage.
            frame.src = location.pathname + '?library-occurrence';
          }
        }} />}
    </dialog>, document.body)}
  </section>;
}
