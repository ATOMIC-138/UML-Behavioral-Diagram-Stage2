import { openSmdDefinition } from '../conversion/smdDefinitions';
import { synchronizeSmdRecords } from '../conversion/smdRecords';
import { useTransitionLabels } from './useTransitionLabels';
import { captureCamera } from '../shared/namedViews/store';
import { readScope, restoreScope } from '../shared/hierarchy/adapters/smd/scope';
import { useSmdCamera } from './useSmdCamera';
import type { Working } from '../shared/namedViews/types';
/** The whole state machine editor, adapted for the Stage 2 unified shell. */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../editor/backend';
import { readProcessAlgebra, record } from '../conversion/source';
import {
  deleteSavedStateMachine,
  listSavedStateMachines,
  loadStateMachineLayout,
  sanitizeDiagramName,
  saveStateMachineLayout,
  type SavedStateMachineEntry,
} from '../editor/browserStorage';
import { createMembershipSessionApi } from '../editor/membershipSession';
import { useHierarchyModification } from '../editor/useHierarchyModification';
import { regionValidation } from '../model';
import { reconcileHierarchyEdit } from '../model/hierarchyMetadata';
import type { StateEligibility } from '../types/hierarchy';
import { DiagramCanvas } from '../editor/DiagramCanvas';
import type { OutputAction, OutputScope } from '../editor/diagramOutput';
import type { Viewport } from '../editor/geometry';
import { openPreset, presets } from '../editor/presets';
import {
  openExternalGraph,
  openSavedDocument,
  runAutoLayout,
  trackLatestRequest,
  type OpenedDocument,
} from '../editor/session';
import { projectSubmachine } from '../editor/submachineOutput';
import { hierarchyModel, useDiagramInteraction } from '../editor/useDiagramInteraction';
import { smdViewAdapter } from '../shared/hierarchy/adapters/smd/view';
import type { Visibility } from '../shared/hierarchy/view/visibility';
import type { HierarchyViewState } from '../shared/hierarchy/contracts/view';
import type { DiagramWorkspaceHandle } from '../shared/diagramContract';
import { downloadFile } from '../shared/download';
import type { LayoutComparison, LayoutDirection, LayoutMetrics, StateMachineDocument, VisibleGraph } from '../types/graph';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { ELEMENT_OPTIONS } from './elementOptions';
import { Inspector } from './Inspector';
import { MetricsPanel } from './MetricsPanel';
import { StateMachineFileDialog } from './StateMachineFileDialog';
import { StateMachineOutputDialog } from './StateMachineOutputDialog';
import { StateMachineRegionMenu } from './StateMachineRegionMenu';
import { Toolbar } from './Toolbar';
import { BehaviorContextMenu } from './BehaviorContextMenu';
import { renameInteraction } from '../editor/behaviorMenuModel';
import { ReferenceRegistry, type ProcessDefinition } from '../references/referenceRegistry';
import { openReferenceWindow, loadReferenceWindow, loadReferenceRegistryNamespace, isReferenceWindow } from '../editor/referenceWindow';
import { prepareReferenceSession, snapshotReferences, persistReferenceDocument } from '../references/referenceSession';
import { sequenceReferenceGraph } from '../editor/sequenceReferenceGraph';
import { classifyEdit } from '../editor/graphicalEditingServices';

const membershipSessions = createMembershipSessionApi(hierarchyModel, regionValidation);
const eligibilityLabels: Record<StateEligibility, string> = {
  removable: 'Removable',
  addable: 'Addable',
  fixed: 'Included but fixed',
  unavailable: 'Unavailable',
};

const SVG_FILE_NAME = 'state-machine-diagram.svg';

type FileDialog = { kind: 'replace'; apply: () => void } | { kind: 'save-as' } | { kind: 'output'; action: OutputAction };

interface OutputRequest {
  graph: VisibleGraph;
  suffix: string;
  view?: { viewport: Viewport; width: number; height: number };
}

export interface StateMachineWorkspaceProps {
  isActive?: boolean;
  onNewDocument?: () => void;
  onLegacyDefinitions?: (snapshot: Record<string, unknown>, read?: () => ProcessDefinition[]) => void;
}

export interface StateMachineWorkspaceHandle extends DiagramWorkspaceHandle {
  getVisibleHierarchy(): Visibility | null;
  reconcileHierarchyView(state: HierarchyViewState): HierarchyViewState;
}

const DEFAULT_PRESET_INDEX = Math.max(
  0,
  presets.findIndex((p) => p.name.includes('uml-nested-orthogonal')),
);

function semanticShape(doc: StateMachineDocument) {
  return [
    doc.nodes.map(({ x, y, width, height, ...node }) => node),
    doc.edges.map(({ waypoints, labelOffset, labelAnchor, labelStyle, labelLineBreaks, labelDisplayMode, ...edge }) => edge),
    doc.regions.map(({ x, y, width, height, collapsed, collapsedPosition, collapsedRadius, separatorSegments, displayMode, ...region }) => region),
  ];
}

function layoutShape(doc: StateMachineDocument) {
  return [
    doc.nodes.map(({ id, x, y, width, height }) => [id, x, y, width, height]),
    doc.edges.map(({ id, waypoints, labelOffset, labelAnchor, labelStyle, labelLineBreaks, labelDisplayMode }) =>
      [id, waypoints, labelOffset, labelAnchor, labelStyle, labelLineBreaks, labelDisplayMode]),
    doc.regions.map(({ id, x, y, width, height, collapsed, collapsedPosition, collapsedRadius, separatorSegments }) =>
      [id, x, y, width, height, collapsed, collapsedPosition, collapsedRadius, separatorSegments]),
  ];
}

export const StateMachineWorkspace = forwardRef<StateMachineWorkspaceHandle, StateMachineWorkspaceProps>(
  function StateMachineWorkspace({ isActive = true, onNewDocument, onLegacyDefinitions }, ref) {
    const [doc, replaceDoc] = useState<StateMachineDocument | null>(null);
    const [view, setView] = useState<HierarchyViewState>({ currentId: null, selectedId: null, expansion: {} });
    const setDoc: typeof replaceDoc = useCallback((value) => {
      replaceDoc((previous) => {
        const next = typeof value === 'function' ? value(previous) : value;
        if (previous && next?.meta?.source && (previous.meta?.protocol !== next.meta.protocol || ['behavior', 'mixed'].includes(
          classifyEdit(previous, next, semanticShape, layoutShape),
        ))) {
          return synchronizeSmdRecords(previous, next) ?? { ...next, meta: { ...next.meta, sourceStale: true } };
        }
        return next;
      });
    }, []);
    const [docName, setDocName] = useState<string>(presets[DEFAULT_PRESET_INDEX]?.name ?? 'state-machine');
    const [selectedPreset, setSelectedPreset] = useState<number>(DEFAULT_PRESET_INDEX);
    const [comparison, setComparison] = useState<LayoutComparison | null>(null);
    const [status, setStatus] = useState({ text: '載入狀態機範例中…', isError: false });
    const [direction, setDirection] = useState<LayoutDirection>('LR');
    const [savedModalOpen, setSavedModalOpen] = useState(false);
    const [savedList, setSavedList] = useState<SavedStateMachineEntry[]>([]);
    const [saved, setSaved] = useState<{ doc: StateMachineDocument; name: string; expansion: HierarchyViewState['expansion']; presentation?: string } | null>(null);
    const [fileDialog, setFileDialog] = useState<FileDialog | null>(null);
    const [outputBusy, setOutputBusy] = useState(false);
    const dirty = doc !== null && (doc !== saved?.doc || docName !== saved.name ||
      Object.keys(view.expansion).length !== Object.keys(saved.expansion).length ||
      Object.entries(view.expansion).some(([id, expanded]) =>
        saved.expansion[id as keyof typeof saved.expansion] !== expanded) ||
      (saved.presentation !== undefined && saved.presentation !== JSON.stringify(readScope(doc, view))));
    const currentDirty = useRef(dirty);
    useLayoutEffect(() => { currentDirty.current = dirty; }, [dirty]);

    const [referenceName, setReferenceName] = useState('');
    const [referenceExpression, setReferenceExpression] = useState('');
    const [referenceOpen, setReferenceOpen] = useState(false);
    const [referenceDefinitions, setReferenceDefinitions] = useState<ProcessDefinition[]>([]);
    const projectRegistry = useRef<ReferenceRegistry | null>(null);
    const namedReference = useRef<{ name: string; opened: ProcessDefinition; initial: StateMachineDocument } | undefined>(undefined);
    function saveNamedReference(candidate: StateMachineDocument) {
      const active = namedReference.current;
      const registry = projectRegistry.current;
      if (!active || !registry) return;
      // A layout-only or unchanged save must not republish an older definition.
      if (candidate.meta?.source === active.initial.meta?.source &&
          candidate.meta?.sourceStale === active.initial.meta?.sourceStale &&
          JSON.stringify(semanticShape(candidate)) === JSON.stringify(semanticShape(active.initial)) &&
          candidate.meta?.protocol === active.initial.meta?.protocol) return;
      const opened = persistReferenceDocument(candidate, registry, active.name, active.opened);
      namedReference.current = { name: active.name, opened, initial: candidate };
    }

    const notify = useCallback((text: string) => setStatus({ text, isError: false }), []);
    const downloadDocument = (candidate: StateMachineDocument, name = docName) => {
      const original = candidate;
      if (projectRegistry.current) {
        saveNamedReference(candidate);
        candidate = snapshotReferences(candidate, projectRegistry.current);
      }
      const safeName = sanitizeDiagramName(name);
      const filename = `${safeName}.json`;
      downloadFile(filename, backend.exportDocument({
        ...smdViewAdapter.apply(candidate, view),
        navigation: { rootId: view.visibleRoot ?? null, depth: view.depth ?? null,
          ...(view.depthConvention ? { depthConvention: view.depthConvention } : {}),
          ...(view.showExternalConnections !== undefined ? { showExternalConnections: view.showExternalConnections } : {}),
          ...(editor.svgRef.current ? { camera: captureCamera(editor.svgRef.current, editor.viewport.x, editor.viewport.y, editor.viewport.scale) ?? undefined } : {}) },
        meta: { ...candidate.meta, name: safeName },
      }), 'application/json');
      setDocName(safeName);
      setSaved({ doc: original, name: safeName, expansion: view.expansion, presentation: JSON.stringify(readScope(candidate, view)) });
      return filename;
    };
    const modification = useHierarchyModification(doc, membershipSessions, downloadDocument, setDoc, notify);
    const isModifying = modification.activeRegionId !== null;
    const applyEditorDocument = useCallback((next: StateMachineDocument) => {
      setDoc((previous) => previous ? reconcileHierarchyEdit(previous, next) : next);
    }, []);
    const editor = useDiagramInteraction(doc, applyEditorDocument, notify, view, setView, direction, isActive && !fileDialog, modification);
    const labels = useTransitionLabels({ doc, setDoc, editor, notify, isModifying, onOpenReference: openNamedReference, onRename: renameFromMenu });
    const lastMetrics = useRef<LayoutMetrics | null>(null);
    const didInit = useRef(false);
    const { area, frame, mode: framing, setMode: setFraming, restore: restoreCamera } = useSmdCamera(editor, doc, isActive);
    const focus = doc?.regions.find(r => r.id === view.visibleRoot);

    const metrics = useMemo(() => {
      if (!doc) {
        lastMetrics.current = null;
        return null;
      }
      if (editor.isDragging && lastMetrics.current) {
        return lastMetrics.current;
      }
      const evaluated = backend.evaluateLayout(editor.viewDocument ?? doc);
      lastMetrics.current = evaluated;
      return evaluated;
    }, [doc, editor.viewDocument, editor.isDragging]);

    const fail = useCallback(
      (action: string, error: unknown) =>
        setStatus({ text: `${action}失敗：${error instanceof Error ? error.message : String(error)}`, isError: true }),
      [],
    );

    const confirmReplacement = useCallback((apply: () => void) => {
      // A file read may have started before the user edited this document.
      if (currentDirty.current) setFileDialog({ kind: 'replace', apply });
      else apply();
    }, []);

    const showOpened = useCallback((opened: OpenedDocument, message: string, nextView: HierarchyViewState, work?: Working) => {
      // Opening a document is not an edit: it must not mark its process algebra stale.
      replaceDoc(opened.doc);
      setView(nextView);
      setComparison(opened.comparison);
      modification.clear();
      editor.reset();
      restoreCamera({ camera: work?.camera ?? opened.doc.navigation?.camera ?? null });
      notify(opened.notice ?? message);
    }, [editor, modification, notify, restoreCamera]);

    const open = useCallback(
      (action: string, produce: () => OpenedDocument, nextName: string, isClean = true, afterOpen?: () => void, registryNamespace?: string) => {
        try {
          const opened = produce();
          const name = sanitizeDiagramName(nextName);
          confirmReplacement(() => {
            const { nextDoc, registry, readBrowser } = prepareReferenceSession(opened.doc, { namespace: registryNamespace });
            const reference = registryNamespace && typeof opened.doc.metadata?.referenceName === 'string'
              ? opened.doc.metadata.referenceName : undefined;
            namedReference.current = reference ? { name: reference, opened: registry.resolve(reference), initial: nextDoc } : undefined;
            onLegacyDefinitions?.({ metadata: { ...opened.doc.metadata, modelId: nextDoc.metadata.modelId } }, readBrowser);
            projectRegistry.current = registry;
            setReferenceDefinitions(nextDoc.metadata.referenceDefinitions);
            setDocName(name);
            const nextView = smdViewAdapter.read(nextDoc);
            setSaved(isClean ? { doc: nextDoc, name, expansion: nextView.expansion, presentation: JSON.stringify(readScope(nextDoc, nextView)) } : null);
            showOpened({ ...opened, doc: nextDoc }, `${action}完成。`, nextView);
            onNewDocument?.();
            afterOpen?.();
          });
        } catch (error) {
          fail(action, error);
        }
      },
      [confirmReplacement, fail, showOpened, onNewDocument, onLegacyDefinitions],
    );

    const [startOpenRequest] = useState(trackLatestRequest);

    const openFile = (action: string, file: File, parse: (text: string) => OpenedDocument, isClean = true) => {
      const isLatest = startOpenRequest();
      file.text().then(
        (text) => {
          if (isLatest()) open(action, () => parse(text), file.name.replace(/(\.smd)?\.json$/i, ''), isClean);
        },
        (error: unknown) => {
          if (isLatest()) fail(action, error);
        },
      );
    };

    const loadPreset = useCallback(
      (index: number) => {
        startOpenRequest();
        const preset = presets[index] ?? presets[0];
        open(
          '載入範例',
          () => {
            const opened = openPreset(preset);
            return direction === 'TB' && opened.comparison ? runAutoLayout(opened.doc, { direction }) : opened;
          },
          preset.name.replace(/(\.smd)?\.json$/i, ''),
          true,
          () => setSelectedPreset(index),
        );
      },
      [direction, open, startOpenRequest],
    );

    useEffect(() => {
      if (didInit.current) return;
      didInit.current = true;
      if (isReferenceWindow()) {
        const text = loadReferenceWindow();
        if (text) {
          let name = 'reference';
          try {
            const parsed = JSON.parse(text) as Partial<StateMachineDocument>;
            if (Array.isArray(parsed?.regions)) {
              name = parsed.regions.find(r => r.id === parsed.navigation?.rootId)?.label ?? parsed.meta?.name ?? 'reference';
            }
          } catch {
            name = 'reference';
          }
          open('載入參照視窗', () => openSavedDocument(text), name, true, undefined, loadReferenceRegistryNamespace());
        }
        else fail('載入參照視窗', new Error('Reference data not found.'));
      } else loadPreset(DEFAULT_PRESET_INDEX);
    }, [loadPreset, open, fail]);

    const newDocument = () => {
      startOpenRequest();
      open('建立狀態機', () => ({
        doc: backend.importExternalGraph({ nodes: [], edges: [], meta: { name: 'Untitled', source: 'AuthoredMachine = C', context: { smdRecords: { version: 1, mode: 'authoredPaths', states: {}, usages: {} } } } }),
        comparison: null,
      }), 'Untitled');
    };

    const closeDocument = () => {
      startOpenRequest();
      confirmReplacement(() => {
        setDoc(null);
        setDocName('');
        onNewDocument?.();
        projectRegistry.current = null;
        namedReference.current = undefined;
        setReferenceDefinitions([]);
        setReferenceOpen(false);
        setSaved(null);
        setComparison(null);
        modification.clear();
        editor.reset();
        notify('已關閉狀態機。');
      });
    };

    useImperativeHandle(
      ref,
      () => ({
        getVisibleHierarchy: () => editor.visibleHierarchy,
        captureEditorState() {
          const unsaved = currentDirty.current;
          return () => { if (unsaved) setSaved(null); };
        },
        getLiveView() {
          if (editor.isDragging) throw new Error('請先完成拖曳。');
          const { x, y, scale } = editor.viewport;
          return { camera: captureCamera(editor.svgRef.current, x, y, scale),
            hierarchy: doc ? readScope(doc, view) : undefined };
        },
        applyPresentation(_snapshot, work) {
          if (work.kind !== 'state-machine' || !work.camera) throw new Error('找不到狀態機取景。');
          if (!doc) throw new Error('請先開啟狀態機圖。');
          const next = restoreScope(doc, work.display);
          editor.reset();
          setView(next);
          restoreCamera({ camera: work.camera });
        },
        reconcileHierarchyView: editor.reconcileHierarchyView,
        markProjectSaved() {
          setSaved(doc ? { doc, name: docName, expansion: view.expansion, presentation: JSON.stringify(readScope(doc, view)) } : null);
        },
        exportProjectSnapshot() {
          if (isModifying) throw new Error('Accept or reject the current State Machine hierarchy edit before saving.');
          if (!doc) return { closed: true };
          const current = projectRegistry.current ? snapshotReferences(doc, projectRegistry.current) : doc;
          return JSON.parse(backend.exportDocument({
            ...smdViewAdapter.apply(current, view),
            meta: { ...current.meta, name: docName },
          }));
        },
        prepareProjectSnapshot(snapshot, work) {
          if (isModifying) throw new Error('Accept or reject the current State Machine hierarchy edit before opening a project.');
          if (snapshot.closed === true && Object.keys(snapshot).length === 1) {
            return () => {
              startOpenRequest();
              setSavedModalOpen(false);
              setFileDialog(null);
              projectRegistry.current = null;
              namedReference.current = undefined;
              setReferenceDefinitions([]);
              setReferenceOpen(false);
              setDocName('');
              setSaved(null);
              replaceDoc(null);
              setView({ currentId: null, selectedId: null, expansion: {} });
              setComparison(null);
              modification.clear();
              editor.reset();
              notify('No State Machine document in this project.');
            };
          }
          if (snapshot.format !== 'state-machine-diagram' || snapshot.version !== 2) {
            throw new Error('Invalid State Machine layout snapshot.');
          }
          const opened = openSavedDocument(JSON.stringify(snapshot));
          const metadata = opened.doc.metadata;
          const modelId = metadata?.modelId;
          if (typeof modelId !== 'string' || !modelId.trim()) throw new Error('Missing State Machine model ID.');
          const validatedDefinitions = ReferenceRegistry.validateDefinitions(
            metadata?.referenceDefinitions === undefined ? [] : metadata.referenceDefinitions,
          );
          const name = opened.doc.meta?.name || 'state-machine';
          const nextView = work?.kind === 'state-machine' ? restoreScope(opened.doc, work.display) : smdViewAdapter.read(opened.doc);
          return () => {
            const { registry, nextDoc } = prepareReferenceSession({
              ...opened.doc, metadata: { ...metadata, referenceDefinitions: validatedDefinitions },
            }, { project: true });
            projectRegistry.current = registry;
            namedReference.current = undefined;
            const nextDefinitions = nextDoc.metadata.referenceDefinitions;
            startOpenRequest();
            setSavedModalOpen(false);
            setFileDialog(null);
            setReferenceOpen(false);
            setReferenceDefinitions(nextDefinitions);
            setDocName(name);
            setSaved({ doc: nextDoc, name, expansion: nextView.expansion, presentation: JSON.stringify(readScope(nextDoc, nextView)) });
            showOpened({ ...opened, doc: nextDoc }, 'State Machine diagram restored from project.', nextView, work);
          };
        },
        getProcessAlgebra() {
          return readProcessAlgebra(docName, doc && projectRegistry.current ? snapshotReferences(doc, projectRegistry.current).meta : doc?.meta);
        },
        importJsonText(text: string, filename: string) {
          startOpenRequest();
          const baseName = filename.replace(/(\.smd)?\.json$/i, '') || 'imported-state-machine';
          open(
            'Smart Open 匯入狀態機',
            () => openExternalGraph(text, { direction }),
            baseName,
          );
        },
        fitToView() {
          if (doc) editor.fitToView(doc);
        },
      }),
      [direction, doc, docName, editor, isModifying, modification, notify, open, referenceDefinitions, showOpened, startOpenRequest, view],
    );

    const handleSaveBrowser = () => {
      if (!doc) return;
      try {
        saveNamedReference(doc);
        const current = projectRegistry.current ? snapshotReferences(doc, projectRegistry.current) : doc;
        const entry = saveStateMachineLayout(docName, {
          ...smdViewAdapter.apply(current, view),
          navigation: { rootId: view.visibleRoot ?? null, depth: view.depth ?? null,
            depthConvention: view.depthConvention, showExternalConnections: view.showExternalConnections,
            camera: captureCamera(editor.svgRef.current, editor.viewport.x, editor.viewport.y, editor.viewport.scale) ?? undefined },
        });
        setDocName(entry.name);
        setSaved({ doc, name: entry.name, expansion: view.expansion, presentation: JSON.stringify(readScope(doc, view)) });
        notify(`已儲存「${entry.name}」至瀏覽器 (${new Date(entry.savedAt).toLocaleTimeString()})。`);
      } catch (error) {
        fail('瀏覽器儲存', error);
      }
    };

    const handleOpenSavedDrawer = () => {
      setSavedList(listSavedStateMachines());
      setSavedModalOpen(true);
    };

    const handleLoadBrowserEntry = (name: string) => {
      startOpenRequest();
      try {
        const loaded = loadStateMachineLayout(name);
        if (!loaded) {
          fail('讀取瀏覽器存檔', new Error(`找不到存檔「${name}」`));
          return;
        }
        setSavedModalOpen(false);
        open('讀取瀏覽器存檔', () => ({
          doc: loaded,
          comparison: null,
          notice: `已從瀏覽器原樣還原「${name}」（未重新排版）。`,
        }), name);
      } catch (error) {
        fail('讀取瀏覽器存檔', error);
      }
    };

    const handleDeleteBrowserEntry = (name: string) => {
      deleteSavedStateMachine(name);
      setSavedList(listSavedStateMachines());
    };

    const save = (name = docName) => {
      if (!doc) return '沒有可儲存的狀態機。';
      try {
        const filename = downloadDocument(doc, name);
        notify(`已匯出 ${filename}。`);
        return undefined;
      } catch (error) {
        fail('儲存 JSON', error);
        return error instanceof Error ? error.message : String(error);
      }
    };

    const submitFileDialog = (value: string) => {
      if (!fileDialog || fileDialog.kind === 'output') return;
      if (fileDialog.kind === 'save-as') {
        const name = value.trim().replace(/\.json$/i, '');
        if (!name.trim()) return '請輸入新檔名。';
        const normalized = sanitizeDiagramName(name).toLowerCase();
        if (normalized === sanitizeDiagramName(docName).toLowerCase() || normalized === saved?.name.toLowerCase()) {
          return '請為另存的新檔輸入不同的檔名。';
        }
        const error = save(name);
        if (error) return error;
      } else {
        const error = save();
        if (error) return error;
        fileDialog.apply();
      }
      setFileDialog(null);
    };

    const autoLayout = () => {
      if (!doc || isModifying) return;
      try {
        showOpened(runAutoLayout(doc, { direction }), '自動排版完成。', view);
      } catch (error) {
        fail('自動排版', error);
      }
    };

    const exportImage = async () => {
      if (!doc) return;
      const graph = editor.graph;
      try {
        const { exportSvg } = await import('../editor/exportSvg');
        const filename = `${sanitizeDiagramName(docName) || SVG_FILE_NAME.replace('.svg', '')}.svg`;
        downloadFile(filename, exportSvg(graph, undefined, { name: docName, protocol: doc.meta?.protocol }), 'image/svg+xml;charset=utf-8');
        notify(`已匯出 ${filename}。`);
      } catch (error) {
        fail('匯出 SVG', error);
      }
    };

    function getRegistry() {
      const modelId = doc?.metadata?.modelId;
      if (typeof modelId !== 'string') throw new Error('No active model.');
      return projectRegistry.current ?? new ReferenceRegistry(modelId);
    };
    const saveReference = () => {
      try {
        const registry = getRegistry();
        if (registry.list().some(item => item.name === referenceName.trim()))
          registry.update(referenceName, referenceExpression);
        else registry.create(referenceName, referenceExpression);
        const definitions = registry.list();
        onLegacyDefinitions?.({ metadata: { modelId: doc?.metadata?.modelId, referenceDefinitions: definitions } });
        setReferenceDefinitions(definitions);
        setDoc(current => current ? snapshotReferences(current, registry) : current);
        notify('Reference saved.');
      } catch (error) { fail('儲存參照', error); }
    };
    function getPopupRegistry() {
      const registry = getRegistry();
      if (!registry.canShare) throw new Error('Browser storage unavailable: cannot share reference definitions with another window.');
      return registry;
    }

    function openNamedReference(name: string) {
      try {
        if (!doc) throw new Error('No active model.');
        const registry = getPopupRegistry();
        const current = snapshotReferences(doc, registry);
        const resolved = openSmdDefinition(current.meta?.context, name);
        // Legacy definitions use the existing PA parser and transition projection.
        const foreign = record(record(current.meta?.context?.definitions)[name]);
        if (!resolved && (foreign.kind === 'SD' || foreign.kind === 'AD') && !registry.list().some(item => item.name === name))
          throw new Error(`Reference "${name}" is a ${foreign.kind} definition. Convert its definition to SMD before opening it here.`);
        const definition = resolved ? undefined : registry.resolve(name);
        const opened = resolved ?? openExternalGraph(sequenceReferenceGraph(definition!, String(doc.metadata?.modelId)), { direction }).doc;
        const nextDoc = snapshotReferences({
          ...opened,
          meta: { ...opened.meta, name, ...(definition ? {
            source: definition.processAlgebra, context: { definitions: current.meta?.context?.definitions,
              interactions: current.meta?.context?.interactions, structureLibrary: current.meta?.context?.structureLibrary },
          } : {}) },
          metadata: { ...opened.metadata, modelId: doc.metadata?.modelId, referenceName: name,
            ...(definition ? { smdInferredProjection: true } : {}) },
        }, registry);
        if (!openReferenceWindow(nextDoc, undefined, registry.namespace)) throw new Error('Allow browser popups.');
        editor.dismissMenu();
      } catch (error) { fail('開啟參照', error); }
    }
    function renameFromMenu(edgeId: string, name: string) {
      if (!doc) return;
      applyEditorDocument(renameInteraction(doc, edgeId, name));
      notify('Interaction name updated.');
    }
    const openCurrentReference = () => {
      if (!doc) return;
      try {
        if (!openReferenceWindow(snapshotReferences(doc, getPopupRegistry()), focus?.id, getPopupRegistry().namespace)) throw new Error('Allow browser popups.');
      } catch (error) { fail('開啟參照視窗', error); }
    };

    const behaviorEdgeId = editor.menu?.target === 'edge' ? editor.menu.edgeId : null;
    const behaviorEdge = doc?.edges.find((edge) => edge.id === behaviorEdgeId);
    const runOutput = async (action: OutputAction, request: () => OutputRequest) => {
      if (outputBusy) return;
      setOutputBusy(true);
      try {
        const { graph, suffix, view } = request();
        const filename = `${sanitizeDiagramName(docName)}-${suffix}`;
        const { prepareOutputDrawing, printDrawing, viewportBounds } = await import('../editor/diagramOutput');
        const bounds = view ? viewportBounds(view.viewport, view.width, view.height) : undefined;
        const drawing = prepareOutputDrawing(graph, bounds, doc ? { name: docName, protocol: doc.meta?.protocol } : undefined);
        if (action === 'print') {
          await printDrawing(drawing, filename);
          notify('已開啟列印介面。');
        } else {
          const { exportDrawingPdf } = await import('../editor/diagramPdf');
          await exportDrawingPdf(drawing, `${filename}.pdf`);
          notify(`已匯出 ${filename}.pdf。`);
        }
      } catch (error) {
        fail(action === 'print' ? '列印' : '匯出 PDF', error);
      } finally {
        setOutputBusy(false);
      }
    };

    const outputDiagram = (action: OutputAction, scope: OutputScope) => {
      setFileDialog(null);
      const canvas = editor.svgRef.current;
      if (!doc || !canvas) return;
      const { width, height } = canvas.getBoundingClientRect();
      const { graph, viewport } = editor;
      return runOutput(action, () => ({
        graph,
        suffix: scope === 'entire' ? 'entire' : 'current-view',
        view: scope === 'current' ? { viewport, width, height } : undefined,
      }));
    };

    const outputSubmachine = (action: OutputAction) => {
      if (!doc || isModifying || editor.menu?.target !== 'region') return;
      const { outputRegionId } = editor.menu;
      editor.dismissMenu();
      return runOutput(action, () => {
        const { graph, name } = projectSubmachine(doc, outputRegionId);
        return { graph, suffix: `submachine-${sanitizeDiagramName(name)}` };
      });
    };

    const elementName = ELEMENT_OPTIONS.find((option) => option.value === editor.element)?.label;
    const modeHint = isModifying
      ? '點擊 State 修改成員，右鍵選擇接受或拒絕。'
      : editor.mode === 'add-state'
        ? `點畫布放置「${elementName}」（Esc 取消）`
        : editor.mode === 'add-transition'
          ? editor.pendingSource
            ? '再點目標狀態或複合狀態；點同一個會建立自環（Esc 取消）'
            : '先點來源狀態或複合狀態（Esc 取消）'
          : '拖曳節點或空白處、滾輪縮放；點選後在右側改屬性，按 Delete 刪除；點連線後可拖轉折點，雙擊新增，右鍵刪除；區域按右鍵收合';

    return (
      <div className="workspace">
        <Toolbar
          presetNames={presets.map((preset) => preset.name)}
          selectedPreset={selectedPreset}
          hasDocument={doc !== null}
          isModifying={isModifying}
          mode={editor.mode}
          element={editor.element}
          direction={direction}
          zoomPercent={Math.round(editor.viewport.scale * 100)}
          onLoadPreset={loadPreset}
          onNew={newDocument}
          onClose={closeDocument}
          onSaveAs={() => setFileDialog({ kind: 'save-as' })}
          onSaveBrowser={handleSaveBrowser}
          onOpenSavedDrawer={handleOpenSavedDrawer}
          onImportExternal={(file) =>
            openFile('匯入外部 JSON', file, (text) => openExternalGraph(text, { direction }), false)
          }
          onSave={() => { if (!fileDialog) save(); }}
          onLoadSaved={(file) => openFile('載入儲存檔', file, openSavedDocument)}
          onExportSvg={exportImage}
          onPrint={() => setFileDialog({ kind: 'output', action: 'print' })}
          onExportPdf={() => setFileDialog({ kind: 'output', action: 'pdf' })}
          outputBusy={outputBusy}
          onAutoLayout={autoLayout}
          onFitView={() => doc && editor.fitToView(doc)}
          onZoomIn={() => editor.zoomBy(1.2)}
          onZoomOut={() => editor.zoomBy(1 / 1.2)}
          onModeChange={editor.setMode}
          onElementChange={editor.setElement}
          onDirectionChange={setDirection}
        >
          <div className="toolbar-group smd-scope">
            <select aria-label="聚焦區域" title="聚焦區域" disabled={!doc || isModifying} value={focus?.id ?? ''}
              onChange={event => editor.changeScope(event.target.value || null)}>
              <option value="">整張圖</option>
              {doc?.regions.map(r => <option key={r.id} value={r.id}>{r.label || r.id}</option>)}
            </select>
            <button type="button" title="返回上層" disabled={!focus || isModifying}
              onClick={() => editor.changeScope(focus?.parentId ?? null)}>↑ 上層</button>
            <select aria-label="展開深度" title="從可見根節點計算，個別分支設定優先" disabled={!doc || isModifying}
              value={view.depth ?? ''} onChange={event => editor.changeDepth(Number(event.target.value) || null, true)}>
              <option value="">不限深度</option>
              {[...new Set([1, 2, 3, 4, ...(view.depth ? [view.depth] : [])])].map(n =>
                <option key={n} value={n}>展開 {n} 層</option>)}
            </select>
            {focus && <label title="Show external connections without creating model states">
              <input type="checkbox" checked={view.showExternalConnections ?? false} disabled={isModifying}
                onChange={editor.toggleExternalConnections} /> Show External Connections
            </label>}
            <button type="button" disabled={!doc || isModifying} aria-pressed={framing === 'original-extent'}
              title="保留原本的可見範圍，比例不同時留白。關閉後保留倍率與中心。"
              onClick={() => setFraming(framing === 'original-extent' ? 'keep-center' : 'original-extent')}>原始取景</button>
          </div>
        </Toolbar>
        <main className="app-main">
          <section className="canvas-area smd-area" ref={area}>
            <div className="smd-frame" ref={frame}>
            <DiagramCanvas
              svgRef={editor.svgRef}
              graph={editor.graph}
              viewport={editor.viewport}
              selection={editor.selection}
              mode={editor.mode}
              pendingSource={editor.pendingSource}
              handlers={labels.canvasHandlers}
              activeRegionId={modification.activeRegionId}
              eligibility={modification.eligibility}
              machineName={doc ? docName : undefined}
              protocol={doc?.meta?.protocol}
            />
            {labels.canvasOverlay}
            {!doc && <p className="canvas-hint">建立新圖、開啟 JSON 或載入範例</p>}
            {isModifying && (
              <ul className="modification-legend" aria-label="Modification Mode">
                {Object.entries(eligibilityLabels).map(([state, label]) => (
                  <li key={state} className={'eligibility-' + state}>{label}</li>
                ))}
              </ul>
            )}
            {editor.menu && editor.menu.target !== 'edge' && (
              <StateMachineRegionMenu
                menu={editor.menu}
                isModifying={isModifying}
                onHierarchyAction={editor.runMenuAction}
                onOutput={(action) => void outputSubmachine(action)}
                onDismiss={editor.dismissMenu}
                onOpenWindow={regionId => {
                  if (!doc) return;
                  try {
                    if (!openReferenceWindow(snapshotReferences(doc, getPopupRegistry()), regionId, getPopupRegistry().namespace)) throw new Error('Allow browser popups.');
                    editor.dismissMenu();
                  } catch (error) { fail('開啟子狀態機視窗', error); }
                }}
                outputBusy={outputBusy}
              />
            )}
            {editor.menu && behaviorEdge && (
              <BehaviorContextMenu
                key={behaviorEdge.id}
                edge={behaviorEdge}
                position={{ x: editor.menu.x, y: editor.menu.y }}
                onRename={renameFromMenu}
                onClose={editor.dismissMenu}
                onOpenReference={openNamedReference}
              />
            )}
            </div>
          </section>
          <div className="side-panel">
            <section className="panel-card">
              <h2>狀態機文件{dirty && <span aria-label="有未儲存的變更"> *</span>}</h2>
              <label className="inline-field">
                <span>名稱</span>
                <input
                  type="text"
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  spellCheck={false}
                  disabled={!doc}
                />
              </label>
              <label className="inline-field">
                <span>Protocol State Machine</span>
                <input
                  type="checkbox"
                  checked={doc?.meta?.protocol === true}
                  disabled={!doc}
                  onChange={(event) => setDoc((current) => current ? {
                    ...current,
                    meta: { ...current.meta, name: docName, protocol: event.target.checked },
                  } : current)}
                />
              </label>
            </section>
            <section className="panel-card">
              <h2>Reference Registry</h2>
              <button type="button" disabled={!doc} onClick={openCurrentReference}>Open Reference Window</button>
              <button type="button" disabled={!doc} onClick={() => {
                try { setReferenceDefinitions(getRegistry().list()); setReferenceOpen(!referenceOpen); }
                catch (error) { fail('參照管理', error); }
              }}>Manage References</button>
              {referenceOpen && <div className="behavior-edit-form">
                <label>Reference name</label>
                <input value={referenceName} onChange={e => setReferenceName(e.target.value)} />
                <label>Process algebra</label>
                <textarea value={referenceExpression} onChange={e => setReferenceExpression(e.target.value)} placeholder="Start >> ref ValidateOrder >> C" />
                <button type="button" onClick={saveReference}>Save Reference</button>
                {referenceDefinitions.map(item => <div key={item.name}>
                  <strong>{item.name}</strong>{' '}
                  <button type="button" onClick={() => { setReferenceName(item.name); setReferenceExpression(item.processAlgebra); }}>Edit</button>{' '}
                  <button type="button" onClick={() => openNamedReference(item.name)}>Open</button>
                </div>)}
              </div>}
            </section>
            <Inspector
              doc={editor.viewDocument}
              selection={editor.selection}
              direction={direction}
              onChange={editor.applyViewEdit}
              onToggleCollapse={editor.toggleCollapse}
              onDelete={editor.remove}
              onOpenSubmachine={openNamedReference}
            />
            <DiagnosticsPanel doc={doc} onSelect={editor.reveal} />
            <MetricsPanel current={metrics} comparison={comparison} />
          </div>
        </main>
        <footer className="status-bar">
          <span role="status" className={status.isError || modification.error ? 'error' : undefined}>
            {[...new Set([
              ...(modification.error ? [modification.error.message] : []),
              ...modification.diagnostics.map(({ message }) => message),
            ])].join(' ') || status.text}
          </span>
          <span className="mode-hint">{modeHint}</span>
        </footer>

        {isActive && fileDialog?.kind === 'output' && (
          <StateMachineOutputDialog
            action={fileDialog.action}
            onConfirm={(scope) => void outputDiagram(fileDialog.action, scope)}
            onCancel={() => setFileDialog(null)}
          />
        )}
        {isActive && fileDialog && fileDialog.kind !== 'output' && (
          <StateMachineFileDialog
            key={fileDialog.kind}
            kind={fileDialog.kind}
            name={fileDialog.kind === 'save-as' ? `${sanitizeDiagramName(docName).slice(0, 59)}-copy` : docName}
            onCancel={() => setFileDialog(null)}
            onSubmit={submitFileDialog}
            onDiscard={() => {
              if (fileDialog.kind === 'replace') fileDialog.apply();
              setFileDialog(null);
            }}
          />
        )}

        {labels.dialogs}
        {savedModalOpen && (
          <div className="unified-modal-backdrop" role="dialog" aria-modal="true" aria-label="開啟已儲存的狀態機">
            <div className="unified-modal">
              <div className="unified-modal-head">
                <h3>開啟已儲存的狀態機（瀏覽器）</h3>
                <button type="button" onClick={() => setSavedModalOpen(false)}>
                  關閉
                </button>
              </div>
              {savedList.length === 0 ? (
                <p className="muted-note">尚未儲存任何狀態機排版。請先點擊「Save to Browser」。</p>
              ) : (
                <ul className="saved-items-list">
                  {savedList.map((item) => (
                    <li key={item.name}>
                      <div>
                        <strong>{item.name}</strong>
                        <div className="saved-meta">
                          {item.savedAt ? new Date(item.savedAt).toLocaleString() : ''}
                        </div>
                      </div>
                      <div className="saved-actions">
                        <button type="button" onClick={() => handleLoadBrowserEntry(item.name)}>
                          開啟
                        </button>
                        <button type="button" onClick={() => handleDeleteBrowserEntry(item.name)}>
                          刪除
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
  },
);
