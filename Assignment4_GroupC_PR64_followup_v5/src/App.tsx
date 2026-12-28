import { useCallback, useEffect, useRef, useState } from 'react';
import { convertDiagram, isConvertible, type ConvertibleDiagramKind, type DiagramConversion } from './conversion/convertDiagram';
import { ProcessInspector, type ProcessOpenRequest } from './ui/ProcessInspector';
import type { ProcessTarget } from './conversion/processCompatibility';
import { openConversionPreview } from './conversion/preview';
import {
  detectDiagramKind,
  type DiagramKind,
  type DiagramWorkspaceHandle,
} from './shared/diagramContract';
import { downloadFile } from './shared/download';
import { decodeProjectFile, isProjectFile, isProjectKind, prepareDecodedProject, saveSession } from './shared/projectDocument';
import { capture, emptySession, newDrawing, supportsViews } from './shared/namedViews/store';
import { isViewFile, needsProject, readViewFile, stageLocatedProject } from './shared/namedViews/portable';
import type { NamedView, ProjectV2, Session } from './shared/namedViews/types';
import { applyWorking, NamedViews } from './ui/NamedViews';
import { ImportView } from './ui/ImportView';
import { InteractionOverviewWorkspace, type IodHandle } from './ui/InteractionOverviewWorkspace';
import { ActivityWorkspace, type ActivityWorkspaceHandle } from './ui/ActivityWorkspace';
import { StructureProvider, SharedBlockDefinitionWorkspace, SharedInternalBlockWorkspace } from './ui/mns/SharedWorkspaces.jsx';
import type { StructureHandle } from './ui/mns/structureContext';
import { collectBehaviorEvidence } from './ui/mns/behaviorEvidence';

import { migrateInteractions } from './shared/libraries/interactionMigration';
import { captureSequenceConstraints } from './shared/libraries/sequenceConstraints';
import { migrateProcesses, browserDefinitions } from './shared/libraries/processMigration';
import { hasProcessDraftEdits, readProcessWorkspace, refreshDraft, snapshotDraft, type ProcessDraft } from './shared/libraries/processWorkspace';
import { projectOperationLinks } from './shared/libraries/operationLinks';
import { SharedLibraryContext } from './ui/sharedLibraryContext';
import { ProjectLibraryManager } from './ui/ProjectLibraryManager';
import { readLibraryDraftWorkspace, snapshotLibraryDraftWorkspace, type LibraryDraft } from './shared/libraries/libraryDraftWorkspace';
import type { CanvasUpdate } from './shared/libraries/activityReassignment';
import { stageNativeReassignment } from './shared/libraries/activityReassignmentProject';
import { planSharedDefinitionEdit } from './shared/libraries/sharedDefinitionEdit';
import { projectCanvases } from './shared/libraries/occurrences';
import { collections, emptyLibrary, isLibrary, readLibrary, type Library } from './shared/libraries/model';

const hasLibraryData = (lib: Library) => collections.some(k => lib[k].length > 0);



import { FileButton } from './ui/FileButton';
import { SequenceWorkspace } from './ui/SequenceWorkspace';
import { StateMachineWorkspace, type StateMachineWorkspaceHandle } from './ui/StateMachineWorkspace';

const PROJECT_OPEN_TIMEOUT_MS = 15_000;

const processTargets: Partial<Record<DiagramKind, ProcessTarget>> = { 'state-machine': 'SMD', sequence: 'SD', activity: 'AD', 'interaction-overview': 'IOD' };

const TABS: Array<{ id: DiagramKind; label: string; subtitle: string }> = [
  { id: 'state-machine', label: 'State Machine Diagram', subtitle: '狀態機圖' },
  { id: 'sequence', label: 'Sequence Diagram', subtitle: '循序圖' },
  { id: 'activity', label: 'Activity Diagram', subtitle: '活動圖' },
  { id: 'interaction-overview', label: 'Interaction Overview Diagram', subtitle: 'IOD' },
  { id: 'block-definition', label: 'Block Definition Diagram', subtitle: 'BDD' },
  { id: 'internal-block', label: 'Internal Block Diagram', subtitle: 'IBD' },
];

const KIND_LABELS: Record<DiagramKind, string> = {
  'state-machine': 'State Machine Diagram',
  sequence: 'Sequence Diagram',
  activity: 'Activity Diagram',
  'interaction-overview': 'Interaction Overview Diagram',
  'block-definition': 'Block Definition Diagram',
  'internal-block': 'Internal Block Diagram',
};

/** Unified Stage 2 behavioral-diagram application built on the State Machine base. */
export function App({ preview = null }: { preview?: DiagramConversion | null } = {}) {
  const [activeTab, setActiveTab] = useState<DiagramKind>(preview?.kind ?? 'state-machine');
  const [globalNotice, setGlobalNotice] = useState<{ text: string; isError: boolean } | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);
  const [conversionError, setConversionError] = useState<string | null>(null);
  const [conversionTarget, setConversionTarget] = useState<ConvertibleDiagramKind | ''>('');
  const [previewLink, setPreviewLink] = useState<string | null>(null);

  const [projectFilename, setProjectFilename] = useState('behavioral-diagrams.project.json');
  const [session, setSession] = useState(emptySession);
  // A restored snapshot can reuse both IDs. Only successful restores end a draft session.
  const [librarySession, setLibrarySession] = useState(0);
  const [library, setLibrary] = useState(emptyLibrary);
  const [libraryDrafts, setLibraryDrafts] = useState(new Map<string, LibraryDraft>());
  const draftRef = useRef<ProcessDraft | undefined>(undefined);
  const [processOpenRequest, setProcessOpenRequest] = useState<ProcessOpenRequest | null>(null);
  const handleProcessOpened = useCallback(() => setProcessOpenRequest(null), []);
  const [processIssues, setProcessIssues] = useState<string[]>([]);
  const [pendingLibrary, setPendingLibrary] = useState<Library | null>(null);
  const hadExchangeRef = useRef(false);
  const libraryEditedRef = useRef(false);
  function changeLibrary(next: Library) {
    if (draftRef.current && !processTargets[activeTab])
      draftRef.current = refreshDraft(draftRef.current, library, next);
    libraryEditedRef.current = true;
    setLibrary(next);
    setSession(current => ({ ...current, status: 'dirty' }));
  }
  const [incoming, setIncoming] = useState<NamedView>();
  const viewPicker = useRef<HTMLInputElement>(null);
  const newMachine = useCallback(() => setSession(s => newDrawing(s, 'state-machine')), []);
  const newSequence = useCallback(() => setSession(s => newDrawing(s, 'sequence')), []);
  const newActivity = useCallback(() => setSession(s => newDrawing(s, 'activity')), []);

  useEffect(() => {
    if (session.status !== 'dirty') return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [session.status]);
  const openFileSequence = useRef(0);
  // Activity mounts asynchronously. All other project editors expose their handles on the initial render.
  const [activityInitialization, setActivityInitialization] = useState<string | null>();
  const [pendingProject, setPendingProject] = useState<{
    request: number;
    filename: string;
    decoded: ReturnType<typeof decodeProjectFile>;
  } | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const smRef = useRef<StateMachineWorkspaceHandle>(null);
  const seqRef = useRef<DiagramWorkspaceHandle>(null);
  const actRef = useRef<ActivityWorkspaceHandle>(null);
  const iodRef = useRef<IodHandle>(null);
  const bddRef = useRef<DiagramWorkspaceHandle>(null);
  const ibdRef = useRef<DiagramWorkspaceHandle>(null);
  const structureRef = useRef<StructureHandle | null>(null);
  const workspaces = { 'state-machine': smRef, sequence: seqRef, activity: actRef, 'interaction-overview': iodRef, 'block-definition': bddRef, 'internal-block': ibdRef };

  function readLibraryCanvases() {
    return projectCanvases(session, kind => kind === "activity"
      ? actRef.current?.inspectDrawing() : workspaces[kind].current?.exportProjectSnapshot?.());
  }
  function updateSharedDefinition(kind:"interactions"|"conditions",id:string,next:Library) {
    const plan=planSharedDefinitionEdit(library,next,kind,id,readLibraryCanvases());
    if(plan.canvasUpdates.length) reassignNativeActivity(plan.candidate,plan.canvasUpdates);
    else changeLibrary(next);
  }

  function reassignNativeActivity(next:Library,updates:CanvasUpdate[]) {
    const lives:Parameters<typeof stageNativeReassignment>[2]={};
    const rollbacks:(()=>void)[]=[];
    for(const kind of ['activity','sequence','state-machine'] as const) {
      if(!updates.some(u=>u.key===kind)) continue;
      const editor=workspaces[kind].current;
      if(!editor?.getLiveView || !editor.exportProjectSnapshot || !editor.prepareProjectSnapshot)
        throw Error('The '+kind+' editor is unavailable.');
      const raw=editor.exportProjectSnapshot(), view=editor.getLiveView();
      const oldWork=capture(session,kind,raw,view).work;
      const restore=editor.prepareProjectSnapshot(raw,oldWork);
      const restoreState=editor.captureEditorState?.();
      rollbacks.push(()=>{restore();restoreState?.();});
      lives[kind]={drawing:raw,view,prepare:(drawing,work)=>kind==='activity'
        ? actRef.current!.prepareSharedReassignment(drawing,work)
        : editor.prepareProjectSnapshot!(drawing,work)};
    }
    const staged=stageNativeReassignment(session,updates,lives);
    const nextDraft=draftRef.current && !processTargets[activeTab]?refreshDraft(draftRef.current,library,next):draftRef.current;
    try { staged.commit(); } catch (error) {
      for(const rollback of rollbacks.reverse()) rollback();
      throw error;
    }
    draftRef.current=nextDraft;
    libraryEditedRef.current=true;
    setLibrary({...next,structure:library.structure});
    setSession(staged.session);
  }

  useEffect(() => {
    if (!preview) return;
    document.title = `${preview.name} — ${KIND_LABELS[preview.kind]}`;
    if (preview.kind === 'activity' && preview.activityProjection) {
      actRef.current?.importGeneratedPreview(preview.file, `${preview.name}.json`, preview.activityProjection);
      return;
    }
    const ref = preview.kind === 'state-machine' ? smRef : preview.kind === 'sequence' ? seqRef : actRef;
    ref.current?.importJsonText(preview.file, `${preview.name}.json`);
  }, [preview]);

  function switchTab(kind: DiagramKind) {
    if (kind === activeTab) return;
    // Once hidden the SVG measures 0 × 0. Keep the last visible camera for project saves.
    if (supportsViews(activeTab)) {
      try {
        const camera = workspaces[activeTab].current?.getLiveView?.().camera;
        if (camera) setSession(s => ({ ...s, lastCamera: { ...s.lastCamera, [activeTab]: camera } }));
      } catch {
        // An unmounted editor or a drag in progress has no settled camera.
      }
    }
    setActiveTab(kind);
  }

  function navigateToDiagram(kind: DiagramKind) {
    switchTab(kind);
    setConversionTarget('');
    setConversionError(null);
    setPreviewLink(null);
  }

  function openBehavior(kind: ConvertibleDiagramKind, behaviorId: string) {
    const definition = library.processes.find(row => row.id === behaviorId);
    if (!definition) throw Error(`Process Library definition "${behaviorId}" was not found. Select an available process for this behavior.`);
    const draft = draftRef.current;
    const saved = draft && library.processes.find(row => row.id === draft.processId);
    const hasEdits = !!draft && hasProcessDraftEdits(draft, saved);
    const keepDraft = hasEdits && draft?.processId === behaviorId;
    if (hasEdits && !keepDraft && !window.confirm('Discard unsaved changes to the current Process Library draft?')) return;
    setProcessOpenRequest({ definition, target: processTargets[kind]!, keepDraft });
    navigateToDiagram(kind);
  }

  const handleConvert = (kind: ConvertibleDiagramKind) => {
    setConversionError(null);
    setPreviewLink(null);
    if (!isConvertible(activeTab)) return;
    try {
      const project = workspaces[activeTab].current?.getProcessAlgebra?.();
      if (!project) {
        throw new Error('The active diagram has no attached process algebra. Open a diagram with process-algebra metadata or build an Activity Diagram using the Process Algebra dialog.');
      }
      const fallback = openConversionPreview(convertDiagram(project, activeTab, kind));
      setPreviewLink(fallback);
      if (!fallback) showNotice(`已在新視窗開啟「${project.name}」的 ${KIND_LABELS[kind]}。`);
    } catch (error) {
      setConversionError(error instanceof Error ? error.message : String(error));
    }
  };

  useEffect(() => {
    const onSaveActive = (event: KeyboardEvent) => {
      if (document.querySelector('.nv-dialog[open]')) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 's') {
        return;
      }
      const saveBtn = shellRef.current?.querySelector<HTMLButtonElement>(
        '.workspace-slot:not([hidden]) [data-save-json]',
      );
      if (!saveBtn || saveBtn.disabled) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      saveBtn.click();
    };
    window.addEventListener('keydown', onSaveActive, true);
    return () => window.removeEventListener('keydown', onSaveActive, true);
  }, []);

  const showNotice = (text: string, isError = false) => {
    setGlobalNotice({ text, isError });
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setGlobalNotice(null), 4500);
  };

  const getProjectWorkspaces = () => {
    if (!smRef.current || !seqRef.current || !actRef.current || !bddRef.current || !iodRef.current || !ibdRef.current) {
      throw new Error('One or more diagram editors are unavailable.');
    }
    return { 'state-machine': smRef.current, sequence: seqRef.current, activity: actRef.current, 'block-definition': bddRef.current, 'interaction-overview': iodRef.current, 'internal-block': ibdRef.current };
  };

  const handleSaveProject = () => {
    try {
      const activeDiagram = isProjectKind(activeTab) ? activeTab : 'state-machine';
      const editors = getProjectWorkspaces();
      const sharedStructure = structureRef.current?.exportStructureSnapshot?.();
      const sequence = captureSequenceConstraints(library, editors.sequence.exportProjectSnapshot!());
      const sharedLibraries: Record<string, unknown> = {
        processWorkspace: { version: 1, draft: snapshotDraft(draftRef.current, library), issues: processIssues },
        ...(libraryDrafts.size || session.sharedLibraries?.libraryManager !== undefined
          ? { libraryManager: snapshotLibraryDraftWorkspace(libraryDrafts) } : {}),
        ...(sharedStructure ? { structure: sharedStructure } : {}),
        ...(hadExchangeRef.current || ((libraryEditedRef.current || iodRef.current?.hasProcessBindings()) && hasLibraryData(library))
          ? { exchange: projectOperationLinks(sequence.library, sharedStructure) } : {}),
      };
      const { text, next } = saveSession(session, editors, activeDiagram, Object.keys(sharedLibraries).length ? sharedLibraries : undefined);
      downloadFile(projectFilename, text, 'application/json');
      setSession(next);
      Object.values(editors).forEach(editor => editor.markProjectSaved?.());
      showNotice(`已匯出「${projectFilename}」，請確認下載完成。` + (sequence.warnings.length ? " Shared ordering warnings: " + sequence.warnings.join("; ") : ""), Boolean(sequence.warnings.length));
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error), true);
    }
  };

  const prepare = (decoded: ReturnType<typeof decodeProjectFile>) => {
    let commitLibrary: () => void;
    const prepared = prepareDecodedProject(decoded, getProjectWorkspaces(), (shared, diagrams) => {
      const restoreStructure = structureRef.current?.prepareStructureSnapshot?.(shared?.structure);
      const hadExchange = shared?.exchange !== undefined;
      const original = hadExchange ? readLibrary(shared.exchange) : emptyLibrary();
      const workspace = readProcessWorkspace(shared?.processWorkspace, original);
      const restoredLibraryDrafts = readLibraryDraftWorkspace(shared?.libraryManager);
      const migration = shared?.processWorkspace === undefined
        ? migrateProcesses(original, diagrams['state-machine'], hadExchange || decoded.session.upgraded ? undefined : browserDefinitions)
        : { library: original, issues: workspace.issues };
      const base = migration.library;
      const interactionMigration = hadExchange ? {library:base,warnings:[]} : migrateInteractions(base, diagrams);
      const migrated = interactionMigration.library;
      const nextLibrary = projectOperationLinks(migrated, shared?.structure);
      commitLibrary = () => {
        hadExchangeRef.current = hadExchange;
        libraryEditedRef.current = migrated !== original;
        draftRef.current = workspace.draft;
        setProcessIssues([...migration.issues,...interactionMigration.warnings]);
        if (!diagrams['interaction-overview']) iodRef.current?.resetProject();
        setLibrary(nextLibrary);
        setLibraryDrafts(restoredLibraryDrafts);
        setPendingLibrary(null);
        setLibrarySession(version => version + 1);
      };
      return () => restoreStructure?.();
    });
    return { ...prepared, restore() {
      prepared.restore();
      commitLibrary();
    } };
  };

  useEffect(() => {
    if (!pendingProject || pendingProject.request !== openFileSequence.current) return;
    const { request, filename, decoded } = pendingProject;
    if (activityInitialization === undefined) {
      showNotice(`Waiting for Activity editor — 等待活動圖工作區就緒後開啟「${filename}」。`);
      const timer = window.setTimeout(() => {
        if (request !== openFileSequence.current) return;
        setPendingProject(null);
        showNotice(`讀取「${filename}」逾時：活動圖工作區尚未就緒。`, true);
      }, PROJECT_OPEN_TIMEOUT_MS);
      return () => window.clearTimeout(timer);
    }

    setPendingProject(null);
    try {
      if (activityInitialization !== null) throw new Error(`activity: ${activityInitialization}`);
      const prepared = prepare(decoded);
      if (!window.confirm(session.status === 'dirty'
        ? '視圖或暫存工作尚未儲存。開啟其他專案會取代目前內容與未儲存的共用庫草稿。確定繼續？'
        : 'Open this project and replace the current diagrams and unsaved library drafts?')) {
        window.clearTimeout(noticeTimer.current);
        setGlobalNotice(null);
        return;
      }
      prepared.restore();
      setSession(prepared.session);
      setActiveTab(prepared.activeDiagram);
      setProjectFilename(filename);
      setConversionTarget('');
      setConversionError(null);
      setPreviewLink(null);
      showNotice(`Opened project "${filename}".`);
    } catch (error) {
      showNotice(`讀取檔案失敗：${error instanceof Error ? error.message : String(error)}`, true);
    }
  }, [pendingProject, activityInitialization]);

  function importView(base: Session, target: NamedView, located?: { project: ProjectV2; filename: string }) {
    if (located) {
      const staged = stageLocatedProject(located.project, base, target);
      const ready = prepare(decodeProjectFile(staged));
      if (!window.confirm('Opening this project replaces the current diagrams and unsaved library drafts. Continue?')) return;
      ready.restore();
      setProjectFilename(located.filename);
      setSession({ ...ready.session, status: 'dirty', selected: { ...ready.session.selected, [target.kind]: target.id } });
      setActiveTab(target.kind);
    } else {
      const handle = getProjectWorkspaces()[target.kind];
      if (!handle.exportProjectSnapshot || !handle.getLiveView) throw new Error('請等工作區載入完成。');
      const raw = handle.exportProjectSnapshot();
      const current = raw.closed ? null : capture(base, target.kind, raw, handle.getLiveView());
      const next = applyWorking(base, handle, current, target);
      setSession(next);
      switchTab(target.kind);
    }
    setIncoming(undefined);
    setConversionTarget('');
    setConversionError(null);
    setPreviewLink(null);
    showNotice('已開啟視圖「' + target.name + '」。');
  }

  const handleSmartOpen = async (file: File, viewOnly = false) => {
    const request = ++openFileSequence.current;
    setPendingProject(null);
    try {
      const text = (await file.text()).replace(/^\uFEFF/, '');
      if (request !== openFileSequence.current) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        showNotice(`無法開啟「${file.name}」：不是合法的 JSON 檔案。`, true);
        return;
      }

      if (viewOnly || isViewFile(parsed)) {
        const view = readViewFile(parsed);
        needsProject(session, view);
        setIncoming(view);
        return;
      }
      if (isLibrary(parsed)) {
        setPendingLibrary(readLibrary(parsed));
        return;
      }
      // Project opens decode immediately and wait in the request queue above.
      if (!isProjectFile(parsed) && detectDiagramKind(parsed) === 'activity') {
        const editor = actRef.current;
        if (!editor) throw Error('Activity workspace unavailable.');
        if (!editor.isReady()) {
          showNotice('Waiting for Activity editor — ' + file.name);
          await editor.whenReady();
          if (request !== openFileSequence.current) return;
        }
      }
      if (isProjectFile(parsed)) {
        setPendingProject({ request, filename: file.name, decoded: decodeProjectFile(parsed) });
        return;
      }
      const kind = detectDiagramKind(parsed);
      if (!kind) {
        showNotice(`無法自動辨識「${file.name}」所屬圖表類型（State Machine / Sequence / Activity / BDD / IOD / IBD）。`, true);
        return;
      }

      switchTab(kind);
      setConversionTarget('');
      setConversionError(null);
      setPreviewLink(null);
      const targetRef = workspaces[kind];
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (request !== openFileSequence.current) return;
      if (!targetRef.current) throw new Error('工作區尚未就緒');
      await targetRef.current.importJsonText(text, file.name);
      if (request !== openFileSequence.current) return;
      showNotice(kind === 'state-machine'
        ? `Smart Open 已辨識「${file.name}」為 ${KIND_LABELS[kind]}。`
        : `Smart Open 已辨識為 ${KIND_LABELS[kind]} 並開啟「${file.name}」。`);
    } catch (err) {
      if (request !== openFileSequence.current) return;
      showNotice(`讀取檔案失敗：${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  return (
    <div className="app-shell" ref={shellRef}>
      <header className="app-header">
        <div className="app-brand">
          <h1>UML Behavioral Diagram Studio</h1>
          <span className="brand-badge">{preview ? `${preview.name} · ${KIND_LABELS[preview.kind]}` : 'Stage 2 Unified'}</span>
        </div>

        <nav className="diagram-tabs" role="tablist" aria-label="圖表類型切換">
          {TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={selected ? 'diagram-tab is-active' : 'diagram-tab'}
                onClick={() => {
                  switchTab(tab.id);
                  setConversionTarget('');
                  setConversionError(null);
                  setPreviewLink(null);
                }}
              >
                <span>{tab.label}</span>
                <span className="tab-sub">{tab.subtitle}</span>
              </button>
            );
          })}
        </nav>

        <div className="header-actions">
          {isConvertible(activeTab) && <>
            <select
              aria-label="Convert To"
              className="convert-diagram-select"
              value={conversionTarget}
              onChange={(event) => {
                setConversionTarget(event.target.value as ConvertibleDiagramKind | '');
                setConversionError(null);
                setPreviewLink(null);
              }}
            >
              <option value="" disabled>Convert To</option>
              {TABS.filter(({ id }) => id !== activeTab && isConvertible(id)).map(({ id, label }) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn-smart-open"
              disabled={!conversionTarget}
              onClick={() => { if (conversionTarget) handleConvert(conversionTarget); }}
            >
              Open Converted Diagram
            </button>
          </>}
          {supportsViews(activeTab) && <NamedViews kind={activeTab} session={session} setSession={setSession}
            editor={() => workspaces[activeTab].current} saveProject={handleSaveProject}
            pickView={() => viewPicker.current?.click()} />}
          <button type="button" className="btn-smart-open" onClick={handleSaveProject}>
            Save Project
          </button>
          <FileButton
            label="Open File (Smart)"
            className="btn-smart-open"
            title="Open a project, a named view or a diagram JSON file."
            onFile={handleSmartOpen}
          />
        </div>
      </header>
      <input hidden ref={viewPicker} type="file" accept=".json,application/json" aria-label="Import View"
        onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleSmartOpen(file, true);
        }} />
      {incoming && <ImportView view={incoming} session={session} cancel={() => setIncoming(undefined)}
        saveProject={handleSaveProject} commit={importView} />}

      {previewLink && (
        <div className="global-banner" role="status">
          <span>如果預覽未開啟，請在 60 秒內使用 <a href={previewLink} target="_blank" rel="noopener noreferrer">開啟轉換結果</a>。</span>
          <button type="button" onClick={() => setPreviewLink(null)} aria-label="關閉預覽提示">×</button>
        </div>
      )}

      {conversionError && (
        <div className="global-banner is-error" role="alert">
          <span>{conversionError}</span>
          <button type="button" onClick={() => setConversionError(null)} aria-label="關閉轉換錯誤">×</button>
        </div>
      )}

      {globalNotice && (
        <div
          className={globalNotice.isError ? 'global-banner app-notice is-error' : 'global-banner app-notice'}
          role="status"
          aria-live="polite"
        >
          <span>{globalNotice.text}</span>
          <button type="button" onClick={() => setGlobalNotice(null)} aria-label="關閉通知">
            ×
          </button>
        </div>
      )}

      <SharedLibraryContext.Provider value={{ library, onChange: changeLibrary, onSharedDefinitionEdit:updateSharedDefinition }}>
      <StructureProvider
        structureRef={structureRef}
        onNavigateDiagram={navigateToDiagram}
        readEvidence={() => collectBehaviorEvidence({'state-machine': smRef.current, sequence: seqRef.current, activity: actRef.current})}
      >
        <div className="project-inspectors">
          {processIssues.length > 0 && <details className="process-inspector">
            <summary>Process migration report ({processIssues.length})</summary>
            <ul>{processIssues.map((issue, i) => <li key={i}>{issue}</li>)}</ul>
          </details>}
          {processTargets[activeTab] && <ProcessInspector
            key={librarySession} draftRef={draftRef}
            openRequest={processOpenRequest} onOpenRequestHandled={handleProcessOpened}
            library={library} onLibraryChange={changeLibrary}
            initialTarget={processTargets[activeTab]!}
            loadCurrent={() => workspaces[activeTab].current?.getProcessAlgebra?.()}
            onIOD={async drawing => {
              if (!iodRef.current) throw Error('IOD workspace unavailable');
              iodRef.current.preview(drawing);
              switchTab('interaction-overview');

            }}
            onGenerated={result => {
              const fallback = openConversionPreview(result);
              setPreviewLink(fallback);
              if (!fallback) showNotice('Opened the generated diagram preview.');
            }}
          />}
          <ProjectLibraryManager key={JSON.stringify([session.projectId, library.libraryId, librarySession])}
            readCanvases={readLibraryCanvases}
            library={library} onChange={changeLibrary} onReassign={reassignNativeActivity}
            drafts={libraryDrafts} setDrafts={setLibraryDrafts}
            pending={pendingLibrary} onPending={setPendingLibrary} />
        </div>
        <div className="workspace-slot" hidden={activeTab !== 'state-machine'}>
          <StateMachineWorkspace ref={smRef} onNewDocument={newMachine} isActive={activeTab === 'state-machine'}
            onLegacyDefinitions={(snapshot, read) => {
              const result = migrateProcesses(library, snapshot, read);
              if (result.library !== library) changeLibrary(result.library);
              setProcessIssues(previous => [...new Set([...previous, ...result.issues])]);
            }} />
        </div>
        <div className="workspace-slot" hidden={activeTab !== 'sequence'}>
          <SequenceWorkspace ref={seqRef} onNewDocument={newSequence} isActive={activeTab === 'sequence'} />
        </div>
        <div className="workspace-slot" hidden={activeTab !== 'activity'}>
          <ActivityWorkspace ref={actRef} onNewDocument={newActivity} onInitialized={setActivityInitialization} isActive={activeTab === 'activity'} />
        </div>
        <div className="workspace-slot" hidden={activeTab !== 'interaction-overview'}><InteractionOverviewWorkspace currentSequence={()=>seqRef.current?.exportProjectSnapshot?.()} ref={iodRef} isActive={activeTab === 'interaction-overview'} /></div>
        <div className="workspace-slot" hidden={activeTab !== 'block-definition'}>
          <SharedBlockDefinitionWorkspace ref={bddRef} isActive={activeTab === 'block-definition'} processes={library.processes} onOpenBehavior={openBehavior} />
        </div>
        <div className="workspace-slot" hidden={activeTab !== 'internal-block'}>
          <SharedInternalBlockWorkspace ref={ibdRef} isActive={activeTab === 'internal-block'} />
        </div>
      </StructureProvider>
      </SharedLibraryContext.Provider>
    </div>
  );
}
