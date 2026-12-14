import { useEffect, useRef, useState } from 'react';
import { convertDiagram, isConvertible, type ConvertibleDiagramKind, type DiagramConversion } from './conversion/convertDiagram';
import { openConversionPreview } from './conversion/preview';
import {
  detectDiagramKind,
  type DiagramKind,
  type DiagramWorkspaceHandle,
} from './shared/diagramContract';
import { downloadFile } from './shared/download';
import {
  deleteSavedProject,
  isProjectFile,
  isProjectKind,
  listSavedProjects,
  loadProjectFromBrowser,
  prepareProject,
  sanitizeProjectName,
  saveProjectToBrowser,
  serializeProject,
  type SavedProjectEntry,
} from './shared/projectDocument';
import { InteractionOverviewWorkspace } from './ui/InteractionOverviewWorkspace';
import { ActivityWorkspace } from './ui/ActivityWorkspace';
import { BlockDefinitionWorkspace } from './ui/BlockDefinitionWorkspace';
import { FileButton } from './ui/FileButton';
import { SequenceWorkspace } from './ui/SequenceWorkspace';
import { StateMachineWorkspace } from './ui/StateMachineWorkspace';

const TABS: Array<{ id: DiagramKind; label: string; subtitle: string }> = [
  { id: 'state-machine', label: 'State Machine Diagram', subtitle: '狀態機圖' },
  { id: 'sequence', label: 'Sequence Diagram', subtitle: '循序圖' },
  { id: 'activity', label: 'Activity Diagram', subtitle: '活動圖' },
  { id: 'interaction-overview', label: 'Interaction Overview Diagram', subtitle: 'IOD' },
  { id: 'block-definition', label: 'Block Definition Diagram', subtitle: 'BDD' },
];

const KIND_LABELS: Record<DiagramKind, string> = {
  'state-machine': 'State Machine Diagram',
  sequence: 'Sequence Diagram',
  activity: 'Activity Diagram',
  'interaction-overview': 'Interaction Overview Diagram',
  'block-definition': 'Block Definition Diagram',
};

/** Unified Stage 2 behavioral-diagram application built on the State Machine base. */
export function App({ preview = null }: { preview?: DiagramConversion | null } = {}) {
  const [activeTab, setActiveTab] = useState<DiagramKind>(preview?.kind ?? 'state-machine');
  const [globalNotice, setGlobalNotice] = useState<{ text: string; isError: boolean } | null>(null);
  const [conversionError, setConversionError] = useState<string | null>(null);
  const [conversionTarget, setConversionTarget] = useState<ConvertibleDiagramKind | ''>('');
  const [previewLink, setPreviewLink] = useState<string | null>(null);

  const [projectFilename, setProjectFilename] = useState('behavioral-diagrams.project.json');
  const [projectName, setProjectName] = useState('behavioral-diagrams');
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [savedProjects, setSavedProjects] = useState<SavedProjectEntry[]>([]);
  const openFileSequence = useRef(0);
  const shellRef = useRef<HTMLDivElement>(null);
  const smRef = useRef<DiagramWorkspaceHandle>(null);
  const seqRef = useRef<DiagramWorkspaceHandle>(null);
  const actRef = useRef<DiagramWorkspaceHandle>(null);
  const iodRef = useRef<DiagramWorkspaceHandle>(null);
  const bddRef = useRef<DiagramWorkspaceHandle>(null);
  const workspaces = { 'state-machine': smRef, sequence: seqRef, activity: actRef, 'interaction-overview': iodRef, 'block-definition': bddRef };

  useEffect(() => {
    if (!preview) return;
    document.title = `${preview.name} — ${KIND_LABELS[preview.kind]}`;
    const ref = preview.kind === 'state-machine' ? smRef : preview.kind === 'sequence' ? seqRef : actRef;
    ref.current?.importJsonText(preview.file, `${preview.name}.json`);
  }, [preview]);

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
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 's') {
        return;
      }
      if (event.shiftKey) {
        const saveProjectBtn = shellRef.current?.querySelector<HTMLButtonElement>('[data-save-project]');
        if (!saveProjectBtn || saveProjectBtn.disabled) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        saveProjectBtn.click();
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
    window.setTimeout(() => {
      setGlobalNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const getProjectWorkspaces = () => {
    if (!smRef.current || !seqRef.current || !actRef.current || !bddRef.current || !iodRef.current) {
      throw new Error('One or more diagram editors are unavailable.');
    }
    return { 'state-machine': smRef.current, sequence: seqRef.current, activity: actRef.current, 'block-definition': bddRef.current, 'interaction-overview': iodRef.current };
  };

  const applyPreparedProject = (
    prepared: ReturnType<typeof prepareProject>,
    filename: string,
    noticeText: string,
  ) => {
    prepared.restore();
    setActiveTab(prepared.activeDiagram);
    setProjectFilename(filename);
    if (prepared.meta?.name) setProjectName(prepared.meta.name);
    setConversionTarget('');
    setConversionError(null);
    setPreviewLink(null);
    showNotice(noticeText);
  };

  const handleSaveProject = () => {
    try {
      const activeDiagram = isProjectKind(activeTab) ? activeTab : 'state-machine';
      const editors = getProjectWorkspaces();
      const project = serializeProject(editors, activeDiagram);
      downloadFile(projectFilename, project, 'application/json');
      Object.values(editors).forEach(editor => editor.markProjectSaved?.());
      showNotice(`Saved project "${projectFilename}".`);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error), true);
    }
  };

  const handleOpenProjectsModal = () => {
    setSavedProjects(listSavedProjects());
    setProjectsModalOpen(true);
  };

  const handleSaveProjectToBrowser = () => {
    try {
      const activeDiagram = isProjectKind(activeTab) ? activeTab : 'state-machine';
      const editors = getProjectWorkspaces();
      const entry = saveProjectToBrowser(projectName, editors, activeDiagram);
      Object.values(editors).forEach(editor => editor.markProjectSaved?.());
      setProjectName(entry.name);
      setProjectFilename(`${entry.name}.project.json`);
      setSavedProjects(listSavedProjects());
      showNotice(`Saved project "${entry.name}" to browser storage.`);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error), true);
    }
  };

  const handleLoadProjectFromBrowser = (name: string) => {
    try {
      const loaded = loadProjectFromBrowser(name);
      if (!loaded) {
        showNotice(`Saved project "${name}" could not be found or is invalid.`, true);
        return;
      }
      const prepared = prepareProject(loaded, getProjectWorkspaces());
      if (!window.confirm('Open this project and replace the current diagrams included in the project?')) return;
      setProjectsModalOpen(false);
      applyPreparedProject(prepared, `${name}.project.json`, `Opened project "${name}" from browser storage.`);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error), true);
    }
  };

  const handleDeleteProjectFromBrowser = (name: string) => {
    deleteSavedProject(name);
    setSavedProjects(listSavedProjects());
  };

  const handleSmartOpen = async (file: File) => {
    const request = ++openFileSequence.current;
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

      if (isProjectFile(parsed)) {
        const prepared = prepareProject(parsed, getProjectWorkspaces());
        if (!window.confirm('Open this project and replace the current diagrams included in the project?')) return;
        applyPreparedProject(prepared, file.name, `Opened project "${file.name}".`);
        return;
      }
      const kind = detectDiagramKind(parsed);
      if (!kind) {
        showNotice(`無法自動辨識「${file.name}」所屬圖表類型（State Machine / Sequence / Activity / BDD / IOD）。`, true);
        return;
      }

      setActiveTab(kind);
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
                  setActiveTab(tab.id);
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
          <button
            type="button"
            className="btn-smart-open"
            data-save-project=""
            title="Save unified project file (Ctrl+Shift+S)"
            onClick={handleSaveProject}
          >
            Save Project
          </button>
          <button
            type="button"
            className="btn-smart-open"
            title="Manage unified projects stored in browser storage"
            onClick={handleOpenProjectsModal}
          >
            Projects
          </button>
          <FileButton
            label="Open File (Smart)"
            className="btn-smart-open"
            title="Open a project or import State Machine / Sequence / Activity / BDD / IOD JSON."
            onFile={handleSmartOpen}
          />
        </div>
      </header>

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
          className={globalNotice.isError ? 'global-banner is-error' : 'global-banner'}
          role="status"
          aria-live="polite"
        >
          <span>{globalNotice.text}</span>
          <button type="button" onClick={() => setGlobalNotice(null)} aria-label="關閉通知">
            ×
          </button>
        </div>
      )}

      <div className="workspace-slot" hidden={activeTab !== 'state-machine'}>
        <StateMachineWorkspace ref={smRef} isActive={activeTab === 'state-machine'} />
      </div>
      <div className="workspace-slot" hidden={activeTab !== 'sequence'}>
        <SequenceWorkspace ref={seqRef} isActive={activeTab === 'sequence'} />
      </div>
      <div className="workspace-slot" hidden={activeTab !== 'activity'}>
        <ActivityWorkspace ref={actRef} isActive={activeTab === 'activity'} />
      </div>
      <div className="workspace-slot" hidden={activeTab !== 'interaction-overview'}><InteractionOverviewWorkspace ref={iodRef} isActive={activeTab === 'interaction-overview'} /></div>
      <div className="workspace-slot" hidden={activeTab !== 'block-definition'}>
        <BlockDefinitionWorkspace ref={bddRef} isActive={activeTab === 'block-definition'} />
      </div>

      {projectsModalOpen && (
        <div className="unified-modal-backdrop" role="dialog" aria-modal="true" aria-label="Unified Project Storage">
          <div className="unified-modal">
            <div className="unified-modal-head">
              <h3>Unified Projects (Browser Storage)</h3>
              <button type="button" onClick={() => setProjectsModalOpen(false)}>
                Close
              </button>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <input
                type="text"
                aria-label="Project Name"
                value={projectName}
                onChange={(event) => setProjectName(event.target.value)}
                onBlur={() => setProjectName((current) => sanitizeProjectName(current))}
                placeholder="behavioral-diagrams"
                style={{ flex: 1, padding: '0.35rem 0.5rem', border: '1px solid #d1d5db', borderRadius: '6px' }}
              />
              <button type="button" className="btn-smart-open" onClick={handleSaveProjectToBrowser}>
                Save to Browser
              </button>
            </div>
            {savedProjects.length === 0 ? (
              <p className="muted-note">No saved projects in browser storage yet. Enter a name and click "Save to Browser".</p>
            ) : (
              <ul className="saved-items-list">
                {savedProjects.map((item) => (
                  <li key={item.name}>
                    <div>
                      <strong>{item.name}</strong>
                      <div className="saved-meta">
                        {item.savedAt ? new Date(item.savedAt).toLocaleString() : ''}
                      </div>
                    </div>
                    <div className="saved-actions">
                      <button type="button" onClick={() => handleLoadProjectFromBrowser(item.name)}>
                        Open
                      </button>
                      <button type="button" onClick={() => handleDeleteProjectFromBrowser(item.name)}>
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
