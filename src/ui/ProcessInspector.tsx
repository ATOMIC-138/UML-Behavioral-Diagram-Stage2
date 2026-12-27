import { WeakOrderEditor } from './WeakOrderEditor';
import { generateIOD } from '../shared/iodAlgebra';
import { arrange } from '../shared/iodLayout';
import type { Drawing } from '../shared/interactionOverview';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DEFAULT_PROCESS_EXPRESSION, refreshDraft, type ProcessDraft } from '../shared/libraries/processWorkspace';
import { bindProcess, copyProcessGraph, insertProcessReference, movePicks, resolveProcessReference } from '../shared/libraries/process';
import { checkProcessDocument, diagramCheckOptions, processGenerationContext } from '../conversion/processDocument';
import { formatProcessDiagnostic, type CheckOptions, type ProcessCheck, type ProcessTarget } from '../conversion/processCompatibility';
import { generateProcessDiagram } from '../conversion/convertDiagram';
import type { ConvertibleDiagramKind, DiagramConversion } from '../conversion/convertDiagram';
import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import { activityCheck } from '../activity/weakSequence';
import type { Library, RecordData } from '../shared/libraries/model';
import { saveSharedProcess } from './saveSharedProcess';
import { iodBinder, iodCompatible, renameTokens } from '../shared/libraries/iod';
import { resolveActivityDraft } from '../activity/sharedSync';
import { loadActivityEngine } from '../activity/loadActivityEngine';
import { useOptionalStructure } from './mns/structureContext';

const kinds: Record<Exclude<ProcessTarget, 'IOD'>, ConvertibleDiagramKind> = {
  SD: 'sequence', SMD: 'state-machine', AD: 'activity',
};
export interface ProcessOpenRequest {
  definition: RecordData;
  target: ProcessTarget;
  keepDraft: boolean;
}

export function ProcessInspector({ initialTarget, loadCurrent, onIOD, onGenerated, library, onLibraryChange, draftRef, openRequest, onOpenRequestHandled }: {
  draftRef: { current: ProcessDraft | undefined };
  openRequest?: ProcessOpenRequest | null;
  onOpenRequestHandled?: () => void;
  initialTarget: ProcessTarget;
  library: Library;
  onLibraryChange: (library: Library) => void;
  loadCurrent: () => DiagramProcessAlgebra | null | undefined;
  onIOD?: (drawing: Drawing) => Promise<void>;
  onGenerated: (result: DiagramConversion) => void;
}) {
  const draft = draftRef.current;
  const [processId, setProcessId] = useState(draft?.processId ?? '');
  const [processName, setProcessName] = useState(draft?.processName ?? '');
  const [referenceId, setReferenceId] = useState(draft?.referenceId ?? '');
  const [picks, setPicks] = useState(draft?.picks ?? []);
  function describe(row: RecordData) {
    return library.processes.some(p => p.name === row.name && p.id !== row.id) || row.scope
      ? row.name + ' (' + (row.scope || 'global') + ', ' + row.id + ')' : row.name;
  }
  function saveProcess() {
    try {
      const name = processName.trim();
      if (!name) throw new Error('Enter a process name.');
      const existing = library.processes.find(row => row.id === processId);
      if (library.processes.some(row => row.name === name && row.id !== processId && (row.scope ?? '') === (existing?.scope ?? ''))) {
        throw new Error('The process name is already in use.');
      }

      const context = contextText.trim() ? JSON.parse(contextText) : project?.context ?? {};
      const next = { ...existing, id: existing?.id ?? crypto.randomUUID(), name,
        expression: source, references: existing?.references ?? [],
        ...(existing && existing.context === undefined && JSON.stringify(context) === '{}' ? {} : { context }) };
      onLibraryChange(saveSharedProcess(library, next, picks));
      setPicks([]);
      setProcessId(next.id);
      setNotice('Saved ' + name + ' to the Process Library.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }
  const [source, setSource] = useState(draft?.source ?? DEFAULT_PROCESS_EXPRESSION);
  const [target, setTarget] = useState<ProcessTarget>(draft?.target ?? initialTarget);
  const [result, setResult] = useState<ProcessCheck | null>(null);
  const [project, setProject] = useState<DiagramProcessAlgebra | null>(draft?.project ?? null);
  const [notice, setNotice] = useState('');
  const [definition, setDefinition] = useState('');
  const [contextText, setContextText] = useState(draft?.contextText ?? '');
  const details = useRef<HTMLDetailsElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  function loadDefinition(definition: RecordData) {
    setProcessId(definition.id);
    setProcessName(definition.name ?? '');
    setPicks([]);
    setProject(null);
    setSource(String(definition.expression));
    setContextText(JSON.stringify(definition.context ?? {}, null, 2));
    setResult(null);
    setDefinition('');
    setNotice('');
  }
  useLayoutEffect(() => {
    if (!openRequest) return;
    if (!openRequest.keepDraft) {
      loadDefinition(openRequest.definition);
      setReferenceId('');
    }
    setTarget(openRequest.target);
    if (details.current) details.current.open = true;
    input.current?.focus();
    onOpenRequestHandled?.();
  }, [openRequest, onOpenRequestHandled]);
  useLayoutEffect(() => {
    draftRef.current = { processId, processName, referenceId, source, contextText, target, project,
      ...(picks.length ? { picks } : {}) };
  }, [draftRef, processId, processName, referenceId, source, contextText, target, project, picks]);
  const owner = library.processes.find(row => row.id === processId);
  const refs = (owner?.references ?? []) as RecordData[];
  const unresolved = refs.filter(r => r.targetProcessId === null);
  const priorLibrary = useRef(library);
  useEffect(() => {
    const prior = priorLibrary.current;
    priorLibrary.current = library;
    if (prior.libraryId !== library.libraryId || prior === library) return;
    const old = prior.processes.find(row => row.id === processId);
    const refreshed = refreshDraft(draftRef.current!, prior, library);
    setProcessName(refreshed.processName);
    if (refreshed.source !== source) {
      setSource(refreshed.source);
      setPicks(refreshed.picks ?? []);
      setResult(null);
      return;
    }
    const names = new Map<string, string>();
    for (const row of prior.processes) {
      if (!row.name || (row.scope ?? '') !== (owner?.scope ?? '')) continue;
      const next = library.processes.find(p => p.id === row.id);
      if (next?.name && next.name !== row.name) names.set(row.name, next.name);
    }
    // A homonym in another scope must never rewrite a selected occurrence.
    for (const ref of [...refs, ...picks]) names.delete(String(ref.token));
    const priorRefs = (old?.references ?? []) as RecordData[];
    for (const ref of priorRefs) names.delete(String(ref.token));
    if (!names.size) return;
    try {
      for (const name of Object.keys(localOptions().definitions ?? {})) names.delete(name);
      const updated = renameTokens(source, names);
      setPicks(movePicks(source, updated, picks));
      setSource(updated);
      setResult(null);
    } catch { setNotice('Check the draft context before updating renamed references.'); }
  }, [library]);
  const structure = useOptionalStructure();
  const previousTarget = useRef(initialTarget);
  useEffect(() => {
    if (previousTarget.current === initialTarget) return;
    previousTarget.current = initialTarget;
    setTarget(initialTarget); setResult(null); setDefinition('');
  }, [initialTarget]);
  function attachStructureLibrary() {
    if (!structure?.lib) return;
    try {
      const base = contextText.trim() ? JSON.parse(contextText) : (project?.context ?? {});
      if (!base || typeof base !== 'object' || Array.isArray(base)) throw new Error('Check context must be a JSON object.');
      setContextText(JSON.stringify({ ...base, structureLibrary: structure.lib }, null, 2));
      setResult(null);
      setNotice('Attached the active v2 Structure Library to the check context.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }
  function localOptions(): CheckOptions {
    if (contextText.trim()) {
      const value = JSON.parse(contextText) as CheckOptions;
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Check context must be a JSON object.');
      for (const item of Object.values(value.definitions ?? {})) {
        if (!item || typeof item.source !== 'string' || !['interaction','SD','SMD','AD','IOD'].includes(item.kind)) {
          throw new Error('Each definition needs a kind and source.');
        }
      }
      if (value.inlineInteractions && (!Array.isArray(value.inlineInteractions) ||
        value.inlineInteractions.some(b => !Number.isInteger(b.start) || !Number.isInteger(b.end) || b.start < 0 || b.end < b.start))) {
        throw new Error('Inline boundaries need valid start and end offsets.');
      }
      return { ...value, ...diagramCheckOptions({ name: project?.name ?? 'Process', source, context: value as Record<string, unknown> }) };
    }
    return project ? diagramCheckOptions(project) : {};
  };
  function libraryDefinitions() {
    const defKind = target === 'IOD' ? 'SD' : target;
    if (unresolved.length) throw Error('Resolve pending process references before generation.');
    const selected = new Map<string, string>();
    for (const ref of [...refs, ...picks]) {
      const row = library.processes.find(p => p.id === ref.targetProcessId);
      if (!row?.name) throw Error('Missing linked process. Check the selected reference.');
      if (selected.has(row.name) && selected.get(row.name) !== row.id && target !== 'IOD')
        throw Error('This diagram requires distinct process names for different targets.');
      selected.set(row.name, row.id);
    }
    return Object.fromEntries(library.processes.flatMap(row => typeof row.expression === 'string' && row.name &&
      (selected.has(row.name) ? selected.get(row.name) === row.id : (row.scope ?? '') === (owner?.scope ?? '')) &&
      (target !== 'IOD' || iodCompatible(row))
      ? [[row.name, { kind: defKind, source: row.expression, ...(row.context ? { context: row.context } : {}) } as const]] : []));
  }
  function options(): CheckOptions {
    const local = localOptions();
    if (target === 'AD') {
      const context = resolveActivityDraft(source, local as Record<string, unknown>, library, processId, picks);
      return { ...local, definitions: diagramCheckOptions({name:'AD',source,context}).definitions,
        interactions: context.processId ? undefined : local.interactions,
        allowRecordedPrecedence: project?.source === source };
    }
    const definitions = libraryDefinitions();
    const merged = { ...definitions, ...local.definitions };
    for (const ref of [...refs, ...picks]) {
      const key = String(ref.token);
      if (Object.hasOwn(definitions, key)) merged[key] = definitions[key];
    }
    return { ...local, allowRecordedPrecedence: project?.source === source, definitions: merged };
  }
  function check() {
    try {
      const opts = options();
      const next = activityCheck(checkProcessDocument(source, target, opts), opts as Record<string, unknown>);
      setResult(next); setDefinition(''); setNotice('');
      return next;
    } catch (e) {
      setResult(null); setNotice(e instanceof Error ? e.message : String(e));
      return null;
    }
  }
  function load() {
    try {
      const current = loadCurrent();
      if (!current) { setNotice('The current diagram has no recorded process expression.'); return; }
      setPicks([]); setProject(current); setSource(current.source); setContextText(JSON.stringify(current.context, null, 2)); setResult(null); setDefinition('');
      setNotice((current.context.smdRecords as { mode?: string } | undefined)?.mode === 'authoredPaths'
        ? 'Loaded structural PA authored by diagram editing; the original behavior expression is retained in model records. Cross-diagram conversion requires behavioral PA.'
        : 'Loaded the recorded expression.');
    } catch (e) { setNotice(String(e)); }
  }
  async function generate() {
    const checked = check();
    if (!checked?.compatible) return;
    try {
      const model = {
        name: project?.name ?? 'Process', source, context: contextText.trim() ? JSON.parse(contextText) as Record<string, unknown> : project?.context ?? {},
      };
      const opts = options();
      const syntax = { allowRecordedPrecedence: opts.allowRecordedPrecedence };
      if (target === 'IOD') {
        if (!onIOD) throw Error('IOD workspace unavailable');
        const context = processGenerationContext(model.context, opts, libraryDefinitions());
        const caller = (picks.length || (refs.length && owner?.expression !== source))
          ? bindProcess(library, { ...owner, id: processId, expression: source, references: refs }, true, false, picks)
          : owner;
        const linked = (caller?.references ?? []) as RecordData[];
        const definitions = context.definitions as Record<string, unknown>;
        for (const ref of linked) {
          const p = library.processes.find(row => row.id === ref.targetProcessId);
          if (!p || !iodCompatible(p)) throw Error('Expected a linked SD definition.');
          const mixed = linked.some(r => r.token === ref.token && r.targetProcessId !== p.id);
          const key = mixed ? '@process:' + p.id : String(ref.token);
          definitions[key] = { kind: 'SD', source: p.expression, context: p.context };
        }
        const drawing = generateIOD(source, JSON.stringify(context), {},
          iodBinder(library, source, caller, localOptions().definitions ?? {}));
        if (!window.ActivityUML) await loadActivityEngine();
        await onIOD(arrange(drawing));
        setNotice('Generated an editable IOD. Undo restores the previous drawing.');
        return;
      }
      if (target === 'AD') {
        if (!window.ActivityUML) await loadActivityEngine();
        if (!window.ActivityUML) throw new Error('Activity diagram engine is unavailable.');
        const context = resolveActivityDraft(source, model.context, library, processId, picks);
        onGenerated(generateProcessDiagram({...model,context}, 'activity', syntax));
      } else {
        // Preserve full definition records for preview and later navigation.
        const context = processGenerationContext(model.context, opts, libraryDefinitions());
        onGenerated(generateProcessDiagram({ ...model, context }, kinds[target], syntax));
      }
    } catch (e) { setNotice(e instanceof Error ? e.message : String(e)); }
  }
  return <details className="process-inspector" ref={details}>
    <summary>Process Algebra · syntax and diagram compatibility</summary>
    <div className="process-inspector-body">
      <div className="process-inspector-actions">
        <label>Process Library <select value={processId} onChange={event => {
          const id = event.target.value;
          const definition = library.processes.find(row => row.id === id);
          if (definition) {
            loadDefinition(definition);
            return;
          }
          setProcessId(id);
          setProcessName('');
          if (target==='AD') {
            try {
              const base={...(contextText.trim()?JSON.parse(contextText):project?.context??{})};
              if (base.weakSequence) {
                delete base.weakSequence;
                setContextText(JSON.stringify(base,null,2));
                setNotice('Confirm dependencies for the new process.');
              }
            } catch { /* Preserve unfinished JSON edits. */ }
            setResult(null);
          }
        }}>
          <option value="">New / Save as copy</option>
          {library.processes.map(row => <option key={row.id} value={row.id}>{describe(row)}</option>)}
        </select></label>
        <label>Process name <input value={processName} onChange={event => setProcessName(event.target.value)} /></label>
        <select aria-label="Reference target" value={referenceId} onChange={event => setReferenceId(event.target.value)}>
          <option value="">Choose reference target</option>
          {library.processes.map(row => <option key={row.id} value={row.id}>{describe(row)}</option>)}
        </select>
        <button type="button" disabled={!referenceId} onClick={() => {
          const reference = library.processes.find(row => row.id === referenceId);
          if (!reference) return;
          const inserted = insertProcessReference(source, reference);
          setPicks([...picks, inserted.pick]);
          setSource(inserted.source);
          setResult(null);
        }}>Insert reference</button>
        {unresolved.map(ref => <button type="button" key={ref.id} onClick={() => {
          const chosen = library.processes.find(p => p.id === referenceId);
          if (!chosen || chosen.name !== ref.token) {
            setNotice('Choose a matching Reference target for ' + ref.token + '.'); return;
          }
          if (!window.confirm('Resolve ' + ref.id + ' to ' + chosen.name + ' (' + chosen.id +
              ')? This updates the saved reference.')) return;
          try {
            onLibraryChange(resolveProcessReference(library, processId, ref.id, chosen.id));
            setResult(null); setNotice('Resolved ' + ref.id + ' to ' + chosen.id);
          } catch (error) { setNotice(String(error)); }
        }}>Resolve ref {String(ref.token)} ({ref.id})</button>)}
        <button type="button" onClick={saveProcess}>Save to Process Library</button>
        <button type="button" disabled={!owner} onClick={() => {
          if (!owner) return;
          try {
            if (source !== owner.expression || processName !== owner.name ||
                JSON.stringify(JSON.parse(contextText || '{}')) !== JSON.stringify(owner.context ?? {}))
              throw Error('Save pending changes before making an independent copy.');
            const copy = copyProcessGraph(library, owner.id);
            onLibraryChange(copy.library);
            setProcessId(copy.root.id); setProcessName(copy.root.name!);
            setPicks([]); setSource(String(copy.root.expression)); setResult(null); setReferenceId('');
            setNotice('Copied the selected process and its referenced processes.');
          } catch (error) { setNotice(String(error)); }
        }}>Copy independent process graph</button>
      </div>
      <label>Process expression
        <textarea ref={input} value={source} rows={4} spellCheck={false}
          placeholder="e.g. i1 alt[g1,g2] i2 or i1 alt[g1,g2] i2 alt[g3] i3 alt[-] i4"
          onChange={e => { setPicks(movePicks(source, e.target.value, picks)); setSource(e.target.value); setResult(null); setDefinition(''); setNotice(''); }} />
      </label>
      <div className="process-inspector-actions">
        <button type="button" onClick={load}>Load current diagram</button>
        <label htmlFor="process-target-select">Target</label>
        <select id="process-target-select" value={target} onChange={e => { setTarget(e.target.value as ProcessTarget); setResult(null); setDefinition(''); }}>
          {(['SD','SMD','AD','IOD'] as const).map(t => <option key={t}>{t}</option>)}
        </select>
        {target==='AD' && <WeakOrderEditor key={JSON.stringify([library.libraryId,processId,source,picks,contextText])} read={()=>({
          source,context:resolveActivityDraft(source,contextText.trim()?JSON.parse(contextText):project?.context??{},library,processId,picks)
        })} apply={ctx=>{
          // Resolved definitions and the active library are preview-only.
          const base=contextText.trim()?JSON.parse(contextText):project?.context??{};
          setContextText(JSON.stringify({...base,weakSequence:ctx.weakSequence},null,2));
          setResult(null);setNotice('');
        }}/>}
        <button type="button" onClick={check}>Check</button>
        <button type="button" onClick={generate}>Generate preview</button>
      </div>
      <details>
        <summary>Model records, definitions and IOD boundaries</summary>
        <label>Optional model/check context (JSON)
          <textarea rows={4} value={contextText} spellCheck={false}
            placeholder={'{"definitions":{"ChargeCard":{"kind":"interaction","source":"i1"}}}'}
            onChange={e => { setContextText(e.target.value); setResult(null); setNotice(''); }} />
        </label>
        <button type="button" disabled={structure?.lib?.version !== 2} onClick={attachStructureLibrary}>
          Attach active Structure Library
        </button>
      </details>
      {notice && <p role="status">{notice}</p>}
      {result && <div aria-live="polite">
        <p>{result.validSyntax ? 'Valid process algebra.' : 'Syntax error.'} {result.validSyntax && (result.compatible ? 'Compatible with the selected diagram.' : 'The selected diagram cannot display this expression.')}</p>
        <ul>{result.diagnostics.map((d, i) => <li key={i}>
          <button type="button" onClick={() => {
            if (d.path?.length) setDefinition(d.source);
            else {
              setDefinition(''); input.current?.focus();
              input.current?.setSelectionRange(d.span.start.offset, d.span.end.offset);
            }
          }}>{formatProcessDiagnostic(d)}{d.origin ? ' Model element: ' + d.origin : ''}</button>
          {d.path?.length ? <button type="button" onClick={() => {
            setDefinition(d.source);
            requestAnimationFrame(() => {
              const el = document.getElementById('process-definition-source') as HTMLTextAreaElement | null;
              el?.focus(); el?.setSelectionRange(d.span.start.offset, d.span.end.offset);
            });
          }}>Locate in definition</button> : null}
        </li>)}</ul>
        {definition && <textarea id="process-definition-source" aria-label="Referenced definition" readOnly value={definition} rows={3} />}
      </div>}
    </div>
  </details>;
}

