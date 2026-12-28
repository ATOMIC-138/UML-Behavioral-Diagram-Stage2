import { captureActivityConstraints } from '../shared/libraries/activityConstraints';
import { useEffect, useLayoutEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { LibraryDraft } from '../shared/libraries/libraryDraftWorkspace';
import stationExample from '../../examples/group-c-libraries/LibraryExample.json';
import { saveSharedProcess } from './saveSharedProcess';
import { OccurrenceBrowser } from './OccurrenceBrowser';
import { UsageReassignment } from './UsageReassignment';
import { stableDrawing, type CanvasUpdate } from '../shared/libraries/activityReassignment';
import type { projectCanvases } from '../shared/libraries/occurrences';
import { downloadFile } from '../shared/download';
import { captureSequenceConstraints, restoreSequenceConstraints } from '../shared/libraries/sequenceConstraints';
import { planSharedDefinitionEdit } from '../shared/libraries/sharedDefinitionEdit';
import { occurrenceImpact, removedSites, collections, exportRecords, libraryIssues, mergeLibrary, previewImport, readLibrary, splitUsage, usesOf,
  type Collection, type Library, type RecordData } from '../shared/libraries/model';

const labels: Record<Collection, string> = {
  processes: 'Process', interactions: 'Interaction', conditions: 'Condition',
  structure: 'Structure', usages: 'Interaction Usage Table',
};

type Draft = LibraryDraft;

function changed(library: Library, draft: Draft) {
  if (draft.id === null) return false;
  const live = library[draft.kind].find(row => row.id === draft.id);
  return !live || JSON.stringify(live) !== draft.original;
}

export function LibraryManager({ library, onChange, pending, onPending, readCanvases, onReassign, drafts, setDrafts }: {
  drafts: Map<string, Draft>;
  setDrafts: Dispatch<SetStateAction<Map<string, Draft>>>;
  readCanvases?: () => ReturnType<typeof projectCanvases>;
  library: Library;
  onReassign?: (library: Library, updates: CanvasUpdate[]) => void;
  onChange: (library: Library) => void;
  pending: Library | null;
  onPending: (library: Library | null) => void;
}) {
  const [kind, setKind] = useState<Collection>('processes');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [siteId, setSiteId] = useState('');
  const [pre, setPre] = useState('');
  const [post, setPost] = useState('');
  const [conditionId, setConditionId] = useState('');
  // Only dirty records own a snapshot. Clean selections read live undo/redo state.
  const [newKey, setNewKey] = useState('');
  const key = selected === null ? newKey : JSON.stringify([kind,selected]);
  const liveRow = library[kind].find(row => row.id === selected);
  const local = drafts.get(key);
  const draft = local?.text ?? (liveRow ? JSON.stringify(liveRow, null, 2) : '');
  const stale = local && (local.stale || changed(library,local));

  // Remember deletion/replacement even if another operation later restores the same ID.
  useLayoutEffect(() => {
    let next: Map<string,Draft> | undefined;
    for (const [id, entry] of drafts) {
      if (!entry.stale && changed(library,entry)) {
        next ??= new Map(drafts);
        next.set(id, {...entry, stale:true});
      }
    }
    if (next) setDrafts(next);
  }, [library,drafts]);

  function discard() {
    const next = new Map(drafts);
    next.delete(key);
    setDrafts(next);
    setMessage('');
  }

  function changeDraft(text: string) {
    if (!stale && liveRow && text === JSON.stringify(liveRow, null, 2)) return discard();
    const entry = local ?? {kind, id:selected, original:JSON.stringify(liveRow)};
    setDrafts(new Map(drafts).set(key, {...entry,text}));
  }

  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState(new Map<string, 'keep' | 'update' | 'copy'>());
  const [reviewedImport, setReviewedImport] = useState<Library | null>(null);
  useEffect(() => {
    if (pending) setOpen(true);
  }, [pending]);
  const decisions = reviewedImport === pending ? choices : new Map();
  let preview: ReturnType<typeof previewImport> = [];
  let previewError = '';
  if (pending) {
    try { preview = previewImport(library, pending); }
    catch (error) { previewError = error instanceof Error ? error.message : String(error); }
  }
  const selectedUsage = kind === 'usages' ? library.usages.find(row => row.id === selected) : undefined;
  // Draft shortcuts bypass edit(row). Never carry another usage's wrapper across records.
  const wrapper = selectedUsage?.wrapper as { pre?: string; post?: string } | null | undefined;
  const savedCondition = selectedUsage?.conditionId;
  useLayoutEffect(() => {
    setSiteId('');
    setPre(wrapper?.pre ?? '');
    setPost(wrapper?.post ?? '');
    setConditionId(typeof savedCondition === 'string' ? savedCondition : '');
  }, [key, local !== undefined, wrapper?.pre, wrapper?.post, savedCondition]);

  const filtered = library[kind].filter(row => JSON.stringify(row).toLowerCase().includes(query.toLowerCase()));

  function attempt(action: () => void) {
    try {
      setMessage('');
      action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  function edit(row: RecordData) {
    setSiteId('');
    setSelected(row.id);
    setMessage('');
  }

  function create() {
    const fields = {
      processes: { expression: '', references: [] },
      interactions: { kind: 'action' },
      conditions: { triggers: [], guard: null },
      structure: { kind: 'block' },
      usages: { interactionId: '', conditionId: null, wrapper: null, sites: [] },
    };
    const id = crypto.randomUUID();
    const row = { id, ...(kind === 'processes' ? {name:'NewProcess'} : {}), ...fields[kind] };
    setSelected(null);
    setNewKey(id);
    setMessage('');
    setDrafts(new Map(drafts).set(id, {kind, id:null, text:JSON.stringify(row, null, 2)}));
  }

  function protectSites(next: Library) {
    const removed = removedSites(library,next);
    if (removed.length) throw Error('Reassign or unlink these occurrences first: ' +
      removed.map(s => [s.diagram || s.processId, s.element || s.token, s.id].join(' ')).join(', '));
    return next;
  }

  function save() {
    if (stale) throw new Error('Record changed or deleted. Discard the draft and reload before saving.');
    const row: RecordData = JSON.parse(draft);
    if (selected !== null && !liveRow) throw new Error('The selected record is no longer available.');
    if (selected !== null && row.id !== selected) throw new Error('An existing record ID is immutable.');
    // Rebinding a live usage through raw JSON would bypass the impact review.
    if (kind === 'usages' && liveRow && (liveRow.sites as RecordData[]).length &&
        (row.interactionId !== liveRow.interactionId || row.conditionId !== liveRow.conditionId))
      throw Error('Discard the draft and use Preview reassignment to change an existing usage binding.');
    if (selected === null && library[kind].some(entry => entry.id === row.id)) throw new Error('That ID already exists.');
    const next = kind === 'processes' ? saveSharedProcess(library, row) : readLibrary({ ...library, [kind]: [
      ...library[kind].map(entry => entry.id === selected ? row : entry), ...(selected === null ? [row] : []),
    ] });
    const issues = libraryIssues(protectSites(next));
    if (issues.length) throw new Error(issues.join('\n'));
    if(liveRow && (kind==='interactions'||kind==='conditions') && readCanvases) {
      const planned=planSharedDefinitionEdit(library,next,kind,liveRow.id,readCanvases());
      if(planned.impact.length && !window.confirm('Update the shared definition and these occurrences?\n'+planned.impact.join('\n'))) return;
      if(planned.canvasUpdates.length) {
        if(!onReassign) throw Error('Native diagram update unavailable.');
        onReassign(planned.candidate,planned.canvasUpdates);
      } else onChange(next);
    } else onChange(next);
    discard();
    edit(row);
  }

  function remove() {
    if (!selected || stale) return;
    const next = { ...library, [kind]: library[kind].filter(row => row.id !== selected) };
    if (next.importSources) next.importSources = next.importSources.filter(s => s.localId !== selected);
    const issues = libraryIssues(protectSites(next));
    if (issues.length) throw new Error(issues.join('\n'));
    if (window.confirm(local ? 'Delete this record and its unsaved draft?' : 'Delete this library record?')) {
      onChange(next);
      setSelected(null);
      discard();
      setNewKey('');
    }
  }

  function captureAD() {
    const drawing = readCanvases?.().canvases.find(c => c.key === 'activity')?.drawing;
    if (!drawing) throw Error('No current Activity drawing to inspect.');
    const captured=captureActivityConstraints(library,drawing);
    if(captured.warnings.length)throw Error(captured.warnings.join('\n'));
    if(captured.library!==library)onChange(captured.library);
    else setMessage('No new matching AD interrupts.');
  }
  function captureSD() {
    const drawing = readCanvases?.().canvases.find(c => c.key === 'sequence')?.drawing;
    if (!drawing) throw Error('No current Sequence drawing to inspect.');
    const captured = captureSequenceConstraints(library,drawing);
    if (captured.warnings.length) throw Error(captured.warnings.join('\n'));
    if (captured.library !== library) onChange(captured.library);
  }

  function restoreSD() {
    const canvas = readCanvases?.().canvases.find(c => c.key === 'sequence');
    if (!canvas || !onReassign) throw Error('No current Sequence drawing to update.');
    const before=stableDrawing(canvas.drawing);
    const after=restoreSequenceConstraints(library,before);
    if (JSON.stringify(before)===JSON.stringify(after)) { setMessage('No new matching SD orderings.'); return; }
    if (window.confirm('Restore imported SD orderings to the current drawing? Existing messages and layout are kept.')) onReassign(library,[{key:canvas.key,before,after}]);
  }

  function download(selectedOnly: boolean) {
    const drawing = readCanvases?.().canvases.find(c => c.key === 'sequence')?.drawing;
    const captured = drawing ? captureSequenceConstraints(library, drawing) : {library,warnings:[]};
    if (captured.warnings.length && !window.confirm('Some native SD constraints could not be captured. Export existing records only?\n' + captured.warnings.join('\n'))) return;
    const bundle = exportRecords(captured.library, selectedOnly && selected ? [selected] : undefined);
    downloadFile('shared-libraries.json', JSON.stringify(bundle, null, 2), 'application/json');
  }

  return <details className="process-inspector" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Shared Libraries</summary>
    <div className="process-inspector-body">
      <div className="process-inspector-actions">
        <label>Library <select value={kind} onChange={event => {
          setKind(event.target.value as Collection);
          setSelected(null);
          setNewKey('');
          setMessage('');
        }}>
          {collections.map(key => <option value={key} key={key}>{labels[key]}</option>)}
        </select></label>
        <label>Filter library records <input value={query} onChange={event => setQuery(event.target.value)} /></label>
        <button type="button" onClick={create}>New record</button>
        {kind === "usages" && <><button type="button" onClick={() => attempt(captureSD)}>Capture SD orderings</button><button type="button" onClick={() => attempt(restoreSD)}>Restore SD orderings</button><button type="button" onClick={() => attempt(captureAD)}>Capture AD interrupts</button></>}
        <button type="button" onClick={() => download(false)}>Export all</button>
        <button type="button" onClick={() => attempt(() => onPending(readLibrary(stationExample)))}>Preview Station example</button>
      </div>
      {library.usages.some(u => (u.sites as RecordData[]).some(s => s.legacyConflict)) &&
        <p role="status">Legacy differences preserved. Filter the Interaction Usage Table by legacyConflict to review.</p>}
      <ul aria-label="Library records">
        {filtered.map(row => <li key={row.id}>
          <button type="button" onClick={() => edit(row)}>{row.name || row.id}</button>{' '}
          {row.name && <small>{row.id}</small>}
        </li>)}
      </ul>
      {drafts.size > 0 && <div className="process-inspector-actions">
        <span>Uncommitted drafts (saved with project)</span>
        {[...drafts].map(([id, entry], index) =>
          <button type="button" key={id} aria-pressed={id === key} onClick={() => {
            setKind(entry.kind);
            setSelected(entry.id);
            setNewKey(entry.id === null ? id : '');
            setMessage('');
            setSiteId('');
          }}>{labels[entry.kind]} · {entry.id ?? 'New ' + (index+1)}{entry.stale ? ' (changed)' : ''}</button>)}
      </div>}
      {(local || liveRow) && <>
        {stale && <p role="status">The source record changed or was deleted. Copy your text or discard this draft to reload.</p>}
        <label>Record JSON <textarea rows={8} value={draft} spellCheck={false}
          onChange={event => changeDraft(event.target.value)} /></label>
        <div className="process-inspector-actions">
          <button type="button" onClick={() => attempt(save)}>Save record</button>
          {local && <button type="button" onClick={discard}>Discard draft</button>}
          <button type="button" disabled={!liveRow || stale} onClick={() => attempt(remove)}>Delete record</button>
          <button type="button" disabled={!liveRow} onClick={() => download(true)}>Export with dependencies</button>
        </div>
        {selected && library.importSources?.filter(s => s.localId === selected).map(s =>
          <div key={JSON.stringify([s.libraryId, s.recordId])}>Imported from {s.libraryId} · {s.recordId}</div>)}
        {selected && liveRow && readCanvases &&
          <OccurrenceBrowser key={selected} library={library} recordId={selected} read={readCanvases} />}
        {selected && occurrenceImpact(library, selected).map(site =>
          <div key={site.id}>Occurrence {site.id} · {String(site.diagram || site.processId || '')} {String(site.diagramId || '')} {String(site.element || site.token || '')}</div>)}
        {selected && usesOf(library, selected).map(({ kind: usedIn, row }) =>
          <button type="button" key={row.id} onClick={() => { setKind(usedIn); edit(row); }}>
            Used by {row.name || row.id}
          </button>)}
      </>}
      {selectedUsage && <div className="process-inspector-actions">
        <select aria-label="Occurrence" value={siteId}
          onChange={event => setSiteId(event.target.value)}>
          <option value="">Choose occurrence</option>
          {(selectedUsage.sites as RecordData[]).map(site =>
            <option key={site.id} value={site.id}>{site.id}</option>)}
        </select>
        <select aria-label="Occurrence condition" value={conditionId}
          onChange={event => setConditionId(event.target.value)}>
          <option value="">No condition</option>
          {library.conditions.map(row => <option key={row.id} value={row.id}>{row.name || row.id}</option>)}
        </select>
        <label>Pre-code<textarea value={pre} onChange={e=>setPre(e.target.value)} /></label>
        <label>Post-code<textarea value={post} onChange={e=>setPost(e.target.value)} /></label>
        <button type="button" disabled={!siteId || !!local} onClick={() => attempt(() => {
          onChange(splitUsage(library, selectedUsage.id, siteId,
            { conditionId: conditionId || null, wrapper: pre || post ? { ...(pre ? {pre} : {}), ...(post ? {post} : {}) } : null }));
          setSiteId('');
          setSelected(null);
          setNewKey('');
        })}>Edit this use</button>
      </div>}
      {readCanvases && <UsageReassignment library={library} usage={selectedUsage} read={readCanvases} onChange={onChange} onReassign={onReassign} disabled={!!local} />}
      {pending && <section aria-label="Library import preview">
        <h2>Import preview</h2>
        <p>Source library {pending.libraryId}</p>
        {previewError && <p role="alert">{previewError}</p>}
        <ul>{preview.map(({ row, sourceId, status, existing, tracked, nameConflict, idConflict }) => <li key={sourceId}>
          {row.name || row.id} ({sourceId}): {status}
          {tracked && <span> · linked to {row.id}</span>}
          {!tracked && status === 'identical' && <span> · new source, reuse {row.id}</span>}
          {nameConflict && <p>Process name already used by {nameConflict.id} in scope {String(row.scope || '(global)')}.</p>}
          {status === 'conflict' && <>
            <details><summary>Compare records</summary><pre>{JSON.stringify({ existing, incoming: row }, null, 2)}</pre></details>
            <select aria-label={'Resolve ' + sourceId} value={decisions.get(sourceId) ?? ''}
              onChange={event => {
                setReviewedImport(pending);
                setChoices(new Map(decisions).set(sourceId, event.target.value as 'keep' | 'update' | 'copy'));
              }}>
              <option value="" disabled>Choose an action</option>
              {idConflict && <option value="keep">Keep existing</option>}
              {!nameConflict && <option value="update">Update</option>}
              <option value="copy">{nameConflict ? 'Import with unique name' : 'Import as new'}</option>
            </select>
          </>}
        </li>)}</ul>
        <button type="button" disabled={!!previewError} onClick={() => attempt(() => {
          onChange(protectSites(mergeLibrary(library, pending, decisions)));
          onPending(null);
        })}>Commit import</button>
        <button type="button" onClick={() => { onPending(null); setMessage(''); }}>Cancel import</button>
      </section>}
      {message && <p role="alert" style={{ whiteSpace: 'pre-wrap' }}>{message}</p>}
    </div>
  </details>;
}
