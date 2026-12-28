import { handlerIdentity, restorePlainIdentity } from '../activity/handlerIdentity';
import { handlerPlan, changeHandler, handlerContext } from '../activity/handlerAuthoring';
import { WeakOrderEditor } from './WeakOrderEditor';
/** Unified Activity Diagram workspace (Groups Q&T Stage 1 3813259 + scoped mount + UI bugfixes). */
import { SharedLibraryContext } from './sharedLibraryContext';
import { projectInput, proposeReferences, resolveActivityReferences, refreshActivityReferences } from '../activity/sharedSync';
import { contextIdentity } from '../activity/semanticDocument';
import { useContext, forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { loadActivityEngine, type ActivityEditorInstance } from '../activity/loadActivityEngine';
import { useOptionalStructure } from './mns/structureContext';
import { editFeature } from '../bdd/integration.mjs';
import { partitionExample, objectExample, structuralParts } from '../activity/partitionExample';
import { editPartitions, changePartition } from '../activity/semanticPartitions';
import { dataExample, parameterExample } from '../activity/dataExample';
import { selectionBehavior } from '../activity/semanticSelection';
import { normalizeTransformationSnapshot } from '../activity/semanticTransformation';
import { actions } from '../activity/semanticActions';
import { editData, startLocalData } from '../activity/semanticData';
import { editBranches } from '../activity/semanticBranches';
import { saveActivity, restoreActivity, freshActivity } from '../activity/semanticPersistence';
import { editActivityProperty } from '../activity/semanticGuiEditing';
import {
  drawSemanticActivity, generateActivityProjection, verifyActivityPreview, type ActivityProjection,
} from '../activity/semanticIntegration';
import { readProcessAlgebra } from '../conversion/source';
import { captureCamera } from '../shared/namedViews/store';
import { createCanvasFraming } from '../shared/namedViews/framing';
import type { Working } from '../shared/namedViews/types';
import type { DiagramWorkspaceHandle } from '../shared/diagramContract';
import { useActivityInteractionEditor } from './useInteractionEditors';
import './activity.css';

export interface ActivityWorkspaceProps {
  isActive?: boolean;
  onNewDocument?: () => void;
  onInitialized?: (error: string | null | undefined) => void;
}

export interface ActivityWorkspaceHandle extends DiagramWorkspaceHandle {
  prepareSharedReassignment(snapshot:Record<string,unknown>,work:Working):()=>void;
  inspectDrawing(): Record<string, unknown> | undefined;
  isReady(): boolean;
  whenReady(): Promise<void>;
  importGeneratedPreview(text: string, filename: string, projection: ActivityProjection): void;
}

export const ActivityWorkspace = forwardRef<ActivityWorkspaceHandle, ActivityWorkspaceProps>(
  function ActivityWorkspace({ isActive = true, onNewDocument, onInitialized }, ref) {
    const rootRef = useRef<HTMLDivElement>(null);
    const [attempt, retry] = useState(0);
    const startup = useRef<Promise<void> | null>(null);
    const failure = useRef<Error | null>(null);
    const instanceRef = useRef<ActivityEditorInstance | null>(null);
    const pendingImportRef = useRef<{ text: string; filename: string; projection?: ActivityProjection } | null>(null);
    const isActiveRef = useRef(isActive);
    isActiveRef.current = isActive;

    const [loadError, setLoadError] = useState<string | null>(null);
    const [ready, setReady] = useState(false);
    const interactions = useActivityInteractionEditor(isActive);
    const shared = useContext(SharedLibraryContext);
    const sharedRef = useRef(shared);
    sharedRef.current = shared;
    useEffect(()=>{ instanceRef.current?.refreshLibrary?.(); },[shared?.library,ready]);
    const structure = useOptionalStructure();
    const structureRef = useRef(structure);
    structureRef.current = structure;
    useEffect(() => { instanceRef.current?.refreshPartitionTargets?.(); }, [structure?.lib,isActive]);

    useEffect(() => {
      let cancelled = false;
      onInitialized?.(undefined);
      failure.current = null;
      setLoadError(null);
      startup.current = Promise.resolve().then(loadActivityEngine)
        .then(() => {
          if (cancelled || !rootRef.current) return;
          if (typeof window.mountActivityEditor !== 'function') {
            throw new Error('Activity editor entry point was not registered.');
          }
          const instance = window.mountActivityEditor(rootRef.current, {
            onNewDocument,
            frame: createCanvasFraming(),
            isActive: () => isActiveRef.current,
            editInteraction: interactions.editInteraction,
            semantic: {
              shared:()=>sharedRef.current, projectInput, proposeReferences, contextIdentity,
              resolveActivityReferences, refreshActivityReferences,
              handlerPlan, changeHandler, handlerContext, handlerIdentity, restorePlainIdentity,
              generate: generateActivityProjection, draw: drawSemanticActivity, verifyPreview: verifyActivityPreview,
              partitionExample, objectExample, editPartitions, changePartition,
              structuralParts: () => {
                const lib = structureRef.current?.current();
                return lib ? structuralParts(lib) : null;
              },
              renamePart: (id, from, name) => {
                const store = structureRef.current;
                const feature = store?.current()?.features.find((f: {id:string}) => f.id === id);
                if (!store || feature?.kind !== 'part' || feature.name !== from) throw Error('結構目標已變更，請先同步');
                store.update(lib => editFeature(lib,{type:'update',id,patch:{name}}));
              },
              dataExample, parameterExample, selectionBehavior, actions, editData, startLocalData, normalizeTransformationSnapshot,
              editBranches, editProperty: editActivityProperty, save: saveActivity, restore: restoreActivity, fresh: freshActivity,
            },
          });
          instanceRef.current = instance;
          setReady(true);

          if (pendingImportRef.current) {
            const { text, filename, projection } = pendingImportRef.current;
            if (!instance.importJsonText(text, filename, projection))
              throw Error('Could not import the pending Activity diagram.');
            pendingImportRef.current = null;
          }
          onInitialized?.(null);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            failure.current = err instanceof Error ? err : new Error(String(err));
            setLoadError(failure.current.message);
            setReady(false);
            instanceRef.current?.destroy();
            instanceRef.current = null;
            onInitialized?.(failure.current.message);
          }
        });

      return () => {
        cancelled = true;
        startup.current = null;
        instanceRef.current?.destroy();
        instanceRef.current = null;
      };
    }, [attempt]);

    const canvas = () => rootRef.current?.querySelector<SVGSVGElement>('svg#canvas') ?? null;
    function importDocument(text: string, filename: string, projection?: ActivityProjection) {
      interactions.close();
      if (instanceRef.current) {
        if (!instanceRef.current.importJsonText(text, filename, projection)) throw Error('無法載入活動圖，請檢查檔案格式及語意綁定。');
      } else {
        pendingImportRef.current = { text, filename, projection };
      }
    }

    useImperativeHandle(
      ref,
      () => ({
        isReady: () => !!instanceRef.current,
        inspectDrawing: () => instanceRef.current?.exportProjectSnapshot(false),
        async whenReady() {
          const pending = startup.current;
          await pending;
          if (pending !== startup.current) throw Error('Activity startup was superseded.');
          if (!instanceRef.current) throw failure.current ?? Error('Activity workspace was closed.');
        },
        importJsonText: importDocument,
        importGeneratedPreview: importDocument,
        markProjectSaved() { instanceRef.current?.markProjectSaved?.(); },
        captureEditorState() {
          if (!instanceRef.current) throw new Error('活動圖尚未載入。');
          return instanceRef.current.captureEditorState();
        },
        getLiveView() {
          if (!instanceRef.current) throw new Error('活動圖尚未載入。');
          const v = instanceRef.current.readView();
          return { camera: captureCamera(canvas(), v.x, v.y, v.k), hierarchy: v.hierarchy };
        },
        applyPresentation(_snapshot, work) {
          if (work.kind === 'activity') instanceRef.current?.restoreView(work);
        },
        exportProjectSnapshot() {
          if (!instanceRef.current) throw new Error('The Activity editor is still loading or could not start.');
          return instanceRef.current.exportProjectSnapshot();
        },
        prepareSharedReassignment(snapshot, work) {
          if (!instanceRef.current || work.kind!=='activity') throw Error('Activity editor is unavailable.');
          const restore=instanceRef.current.prepareSharedReassignment(snapshot);
          return ()=>{interactions.close();restore(work);};
        },
        prepareProjectSnapshot(snapshot, work) {
          if (!instanceRef.current) throw new Error('The Activity editor is still loading or could not start.');
          const restore = instanceRef.current.prepareProjectSnapshot(snapshot);
          return () => {
            interactions.close();
            restore(work?.kind === 'activity' ? work : undefined);
          };
        },
        fitToView() {
          instanceRef.current?.fit();
        },
        getProcessAlgebra() {
          const current = instanceRef.current?.getProcessAlgebra();
          if (!current) return null;
          const project = readProcessAlgebra(current.name, current.meta);
          return project && current.hasNativeObjectFlows ? { ...project, hasNativeObjectFlows: true } : project;
        },
      }),
      [interactions.close],
    );

    return (
      <div ref={rootRef} className="workspace activity-workspace">
        <nav className="toolbar" role="toolbar" aria-label="活動圖工具列">
          <div className="toolbar-group">
            <select
              id="sample-select"
              aria-label="活動圖範例"
              title="載入範例：圖資料以智慧排版、程序代數以結構化排版"
            />
            <button
              type="button"
              data-action="process-algebra"
              title="由程序代數（process algebra）與互動定義建立圖"
            >
              程序代數…
            </button>
            <button type="button" data-action="random" title="產生隨機圖（30 節點 / 40 連線 / 4 泳道）">
              隨機圖
            </button>
          </div>

          <div className="toolbar-group">
            <button type="button" data-action="save" className="btn-accent" title="儲存至瀏覽器 localStorage">
              Save to Browser
            </button>
            <button type="button" data-action="open" title="開啟瀏覽器中已儲存的活動圖">
              開啟瀏覽器存檔
            </button>
            <button type="button" data-action="import" title="開啟 JSON（有座標則還原，無座標則自動排版）">
              Open JSON
            </button>
            <button type="button" data-save-json data-action="export-json" title="下載活動圖 JSON 存檔 (Ctrl+S)">
              Save JSON
            </button>
            <button type="button" data-action="export-svg" title="下載 SVG 圖片">
              Export SVG
            </button>
            <button type="button" data-action="export-png" title="下載 PNG 圖片">
              PNG
            </button>
          </div>

          <div className="toolbar-group">
            <button type="button" data-action="auto-layout" title="重新執行智慧初始排版（泳道感知 Sugiyama）">
              Auto Layout
            </button>
            <button
              type="button"
              data-action="structured-layout"
              title="依原本的程序代數套用 PrettyAD 結構化排版"
              hidden
            >
              結構化排版
            </button>
            <select id="fresh-layout" aria-label="重新投影排版">
              <option value="smart">Smart</option>
              <option value="structured">Structured</option>
            </select>
            <button type="button" data-action="fresh-projection" title="從已同步的語意模型重新計算版面">Fresh Projection</button>
            <label className="act-check" title="自動排版時一併搜尋最佳泳道順序">
              <input type="checkbox" id="opt-lanes" defaultChecked /> 最佳化泳道
            </label>
          </div>

          <div className="toolbar-group">
            <select id="semantic-kind" hidden aria-label="新增節點類型">
              <option value="action">活動</option>
              <option value="call">呼叫</option>
              <option value="initial">起始</option>
              <option value="connector">接續</option>
              <option value="flowFinal">流程終止</option>
              <option value="activityFinal">活動終止</option>
            </select>
            <button type="button" data-action="mode-add-node" data-mode="addNode" title="點擊泳道放置新節點">
              + 節點
            </button>
            <button type="button" data-action="mode-connect" data-mode="connect" title="依序點擊起點與終點節點">
              + 連線
            </button>
            <button type="button" hidden data-action="object-flow">+ 物件流</button>
            <button type="button" data-action="add-lane" title="新增泳道">
              + 泳道
            </button>
            <button type="button" data-action="add-note" title="新增註解">
              + 註解
            </button>
            <button type="button" data-action="delete" title="刪除選取項目 (Delete)">
              刪除
            </button>
          </div>

          <div className="toolbar-group">
            <button type="button" data-action="undo" title="復原 (Ctrl+Z)">
              復原
            </button>
            <button type="button" data-action="redo" title="重做 (Ctrl+Y)">
              重做
            </button>
          </div>

          <div className="toolbar-group">
            <button type="button" data-action="zoom-out" title="縮小">
              −
            </button>
            <span id="zoom-label" className="zoom-badge" aria-label="活動圖縮放比例">
              100%
            </span>
            <button type="button" data-action="zoom-in" title="放大">
              +
            </button>
            <button type="button" data-action="fit" title="縮放至符合視窗">
              Fit to View
            </button>
            <button type="button" data-action="hierarchy-back" disabled>
              Parent Subactivity
            </button>
            <button type="button" data-action="hierarchy-reset-view" disabled>
              Show All Subactivities
            </button>
            <select id="activity-depth" aria-label="子活動展開深度" title="從目前範圍計算，個別分支設定優先">
              <option value="">不限深度</option>
              {[1, 2, 3, 4].map(n => <option value={n} key={n}>展開 {n} 層</option>)}
            </select>
            <span id="activity-root" className="act-check" aria-live="polite" />
          </div>
        </nav>

        <main className="act-main">
          <div id="canvas-wrap">
            <svg
              id="canvas"
              xmlns="http://www.w3.org/2000/svg"
              tabIndex={0}
              aria-label="Activity diagram canvas"
            />
            <div id="mode-hint" hidden />
            <div id="toast" role="status" aria-live="polite" />
            {loadError && <div className="act-load-error">活動圖引擎載入失敗：{loadError}
              <button type="button" onClick={() => retry(n => n + 1)}>Retry Activity</button>
            </div>}
          </div>

          <aside id="sidebar">
            <section>
              <h2>活動圖文件</h2>
              <button type="button" data-action="original-extent" aria-pressed="false"
                title="依儲存時的比例完整顯示畫面，多餘空間留白">原始取景</button>
              <div className="row">
                <label htmlFor="doc-name">名稱</label>
                <input id="doc-name" type="text" spellCheck={false} />
              </div>
              <div id="doc-status" className="muted small" />
            </section>
            <section id="props" />
            <section>
              <h2>排版品質指標</h2>
              <table id="metrics" className="metrics" />
              <div id="layout-info" className="muted small" />
            </section>
            <section className="help">
              <h2>操作說明</h2>
              <ul>
                <li>拖曳<b>節點</b>移動；拖到其他泳道即改變所屬泳道並即時更新屬性欄</li>
                <li>拖曳<b>泳道標題</b>重排泳道順序，或拖曳右邊界調整寬度</li>
                <li>點選<b>連線</b>拖曳方形把手調整正交折線；從節點下方圓點拖曳快速連線</li>
                <li>右側面板可切換 17 種 UML 節點類型、Pin、Guard 與連線種類</li>
                <li>
                  <b>子活動</b>：右鍵節點選 Create Subactivity Rooted Here；右鍵虛線框可建立外層／內層、Modify、Remove（Group I&amp;P）
                </li>
                <li>支援 Ctrl+S 下載 JSON、Ctrl+Z / Ctrl+Y 復原重做、Delete 刪除</li>
              </ul>
            </section>
          </aside>
        </main>

        <footer className="status-bar">
          <span role="status" className={loadError ? 'error' : undefined}>
            {loadError
              ? `載入失敗：${loadError}`
              : ready
                ? 'Activity Diagram 引擎已就緒（PrettyAD UML 渲染＋泳道感知 Sugiyama）。'
                : '正在載入 Activity Diagram 引擎…'}
          </span>
          <span className="mode-hint">
            34 組範例與程序代數匯入 · 子活動階層 · 支援 Undo/Redo · 支援 JSON / SVG / PNG 匯出
          </span>
        </footer>

        <dialog id="open-dialog">
          <form method="dialog">
            <h2>開啟已儲存的活動圖</h2>
            <ul id="saved-list" />
            <div className="dialog-actions">
              <button value="cancel">關閉</button>
            </div>
          </form>
        </dialog>

        <dialog id="pa-dialog">
          <form method="dialog" className="pa-form">
            <h2>由程序代數建立活動圖</h2>
            <div className="row wide" hidden={!shared?.library.processes.length}>
              <select id="ad-library" aria-label="Project process">
                {shared?.library.processes.map(p=><option key={p.id} value={p.id}>{String(p.scope ?? '')} / {p.name} ({p.id})</option>)}
              </select>
              <button type="button" id="ad-read">載入共享流程</button>
              <button type="button" id="ad-write">發布參照變更</button>
              <output id="ad-sync" aria-live="polite" />
            </div>
            <div className="row wide">
              <label htmlFor="pa-example">範例</label>
              <select id="pa-example" />
            </div>
            <label htmlFor="pa-source">程序代數（process algebra）</label>
            <textarea id="pa-source" rows={6} spellCheck={false} />
            <WeakOrderEditor read={()=>{
              const source = rootRef.current!.querySelector<HTMLTextAreaElement>('#pa-source')!.value;
              const context = JSON.parse(rootRef.current!.querySelector<HTMLTextAreaElement>('#pa-context')!.value || '{}');
              return {source,context};
            }} apply={ctx=>{rootRef.current!.querySelector<HTMLTextAreaElement>('#pa-context')!.value=JSON.stringify(ctx,null,2);}}/>
            <label htmlFor="pa-context">互動定義 Interaction definitions（JSON）</label>
            <textarea id="pa-context" rows={8} spellCheck={false} />
            <fieldset>
              <legend>初始排版</legend>
              <label>
                <input type="radio" name="pa-layout" value="structured" defaultChecked /> 結構化排版（PrettyAD：迴圈、區域、物件流）
              </label>
              <label>
                <input type="radio" name="pa-layout" value="smart" /> 智慧排版（泳道最佳化 Sugiyama）
              </label>
            </fieldset>
            <div id="pa-error" className="error" role="alert" />
            <div className="dialog-actions">
              <button value="cancel">取消</button>
              <button type="button" id="pa-load" className="primary">
                建立
              </button>
            </div>
          </form>
        </dialog>

        <input type="file" id="file-input" accept=".json,application/json" hidden />
        {interactions.dialog}
      </div>
    );
  },
);
