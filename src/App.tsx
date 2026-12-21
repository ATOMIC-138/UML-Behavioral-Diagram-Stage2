import { useEffect, useRef, useState } from 'react';
import { convertDiagram, isConvertible, type ConvertibleDiagramKind, type DiagramConversion } from './conversion/convertDiagram';
import { ProcessInspector } from './ui/ProcessInspector';
import type { ProcessTarget } from './conversion/processCompatibility';
import { openConversionPreview } from './conversion/preview';
import {
  detectDiagramKind,
  type DiagramKind,
  type DiagramWorkspaceHandle,
} from './shared/diagramContract';
import { downloadFile } from './shared/download';
import { isProjectFile, isProjectKind, prepareProject, serializeProject } from './shared/projectDocument';
import { InteractionOverviewWorkspace } from './ui/InteractionOverviewWorkspace';
import { ActivityWorkspace } from './ui/ActivityWorkspace';
import { StructureProvider, SharedBlockDefinitionWorkspace, SharedInternalBlockWorkspace } from './ui/mns/SharedWorkspaces.jsx';
import type { StructureHandle } from './ui/mns/structureContext';
import { collectBehaviorEvidence } from './ui/mns/behaviorEvidence';

import { FileButton } from './ui/FileButton';
import { SequenceWorkspace } from './ui/SequenceWorkspace';
import { StateMachineWorkspace, type StateMachineWorkspaceHandle } from './ui/StateMachineWorkspace';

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
  const [conversionError, setConversionError] = useState<string | null>(null);
  const [conversionTarget, setConversionTarget] = useState<ConvertibleDiagramKind | ''>('');
  const [previewLink, setPreviewLink] = useState<string | null>(null);

  const [projectFilename, setProjectFilename] = useState('behavioral-diagrams.project.json');
  const openFileSequence = useRef(0);
  const shellRef = useRef<HTMLDivElement>(null);
  const smRef = useRef<StateMachineWorkspaceHandle>(null);
  const seqRef = useRef<DiagramWorkspaceHandle>(null);
  const actRef = useRef<DiagramWorkspaceHandle>(null);
  const iodRef = useRef<DiagramWorkspaceHandle>(null);
  const bddRef = useRef<DiagramWorkspaceHandle>(null);
  const ibdRef = useRef<DiagramWorkspaceHandle>(null);
  const structureRef = useRef<StructureHandle | null>(null);
  const workspaces = { 'state-machine': smRef, sequence: seqRef, activity: actRef, 'interaction-overview': iodRef, 'block-definition': bddRef, 'internal-block': ibdRef };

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
    window.setTimeout(() => {
      setGlobalNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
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
      const project = serializeProject(editors, activeDiagram, sharedStructure ? { structure: sharedStructure } : undefined);
      downloadFile(projectFilename, project, 'application/json');
      Object.values(editors).forEach(editor => editor.markProjectSaved?.());
      showNotice(`Saved project "${projectFilename}".`);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error), true);
    }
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
        const prepared = prepareProject(
          parsed,
          getProjectWorkspaces(),
          (sharedLibs) => structureRef.current?.prepareStructureSnapshot?.(sharedLibs?.structure) ?? (() => {}),
        );
        if (!window.confirm('Open this project and replace the current diagrams included in the project?')) return;
        prepared.restore();
        setActiveTab(prepared.activeDiagram);
        setProjectFilename(file.name);
        setConversionTarget('');
        setConversionError(null);
        setPreviewLink(null);
        showNotice(`Opened project "${file.name}".`);
        return;
      }
      const kind = detectDiagramKind(parsed);
      if (!kind) {
        showNotice(`無法自動辨識「${file.name}」所屬圖表類型（State Machine / Sequence / Activity / BDD / IOD / IBD）。`, true);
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
          <button type="button" className="btn-smart-open" onClick={handleSaveProject}>
            Save Project
          </button>
          <FileButton
            label="Open File (Smart)"
            className="btn-smart-open"
            title="Open a project or import State Machine / Sequence / Activity / BDD / IOD / IBD JSON."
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

      <StructureProvider
        structureRef={structureRef}
        onNavigateDiagram={(kind: DiagramKind) => {
          setActiveTab(kind);
          setConversionTarget('');
          setConversionError(null);
          setPreviewLink(null);
        }}
        readEvidence={() => collectBehaviorEvidence({'state-machine': smRef.current, sequence: seqRef.current, activity: actRef.current})}
      >
        {processTargets[activeTab] && <ProcessInspector
          initialTarget={processTargets[activeTab]!}
          loadCurrent={() => workspaces[activeTab].current?.getProcessAlgebra?.()}
          onGenerated={result => {
            const fallback = openConversionPreview(result);
            setPreviewLink(fallback);
            if (!fallback) showNotice('Opened the generated diagram preview.');
          }}
        />}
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
          <SharedBlockDefinitionWorkspace ref={bddRef} isActive={activeTab === 'block-definition'} />
        </div>
        <div className="workspace-slot" hidden={activeTab !== 'internal-block'}>
          <SharedInternalBlockWorkspace ref={ibdRef} isActive={activeTab === 'internal-block'} />
        </div>
      </StructureProvider>
    </div>
  );
}

