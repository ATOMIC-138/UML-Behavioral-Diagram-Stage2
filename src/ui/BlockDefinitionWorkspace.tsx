import { useCallback, useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type Ref } from 'react';
import { BddDrawing } from '../bdd/BddDrawing';
import {
  addBlock,
  addRelationship,
  blockBox,
  newBlockDefinition,
  readBlockDefinition,
  RELATIONSHIPS,
  removeSelection,
} from '../bdd/model';
import type { Block, RelationshipKind, Selection } from '../bdd/model';
import { fitViewport, screenToWorld, zoomAt, type Viewport } from '../editor/geometry';
import type { DiagramWorkspaceHandle } from '../shared/diagramContract';
import { downloadFile } from '../shared/download';
import type { Point } from '../types/graph';
import { FileButton } from './FileButton';
import './bdd.css';

type Mode = 'select' | 'block' | 'relationship';
type Gesture =
  | { pointerId: number; start: Point; view: Viewport; kind: 'pan' }
  | { pointerId: number; start: Point; view: Viewport; kind: 'block'; block: Block };

const INITIAL_VIEW: Viewport = { x: 0, y: 0, scale: 1 };
const TOOLS = [
  ['select', '選取'],
  ['block', '＋ Block'],
  ['relationship', '＋ 關係'],
] as const;
const OPTIONS = Object.entries(RELATIONSHIPS);

interface Props {
  ref?: Ref<DiagramWorkspaceHandle>;
  isActive: boolean;
}

function localPoint(canvas: SVGSVGElement, event: { clientX: number; clientY: number }): Point {
  const { left, top } = canvas.getBoundingClientRect();
  return { x: event.clientX - left, y: event.clientY - top };
}

export function BlockDefinitionWorkspace({ ref, isActive }: Props) {
  const [doc, setDoc] = useState(newBlockDefinition);
  const [view, setView] = useState(INITIAL_VIEW);
  const [mode, setMode] = useState<Mode>('select');
  const [kind, setKind] = useState<RelationshipKind>('association');
  const [source, setSource] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [notice, setNotice] = useState('');
  const canvas = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const fitPending = useRef(false);
  const openRequest = useRef(0);

  const fitToView = useCallback(() => {
    const element = canvas.current;
    if (!element || !isActive) return false;
    const { width, height } = element.getBoundingClientRect();
    if (!width || !height) return false;
    setView(fitViewport(doc.blocks.map(blockBox), width, height));
    return true;
  }, [doc, isActive]);

  useEffect(() => {
    if (fitPending.current && fitToView()) fitPending.current = false;
  }, [fitToView]);

  const pickMode = (next: Mode) => {
    setMode(next);
    setSource(null);
    setNotice('');
  };

  const replaceDocument = useCallback((next: ReturnType<typeof newBlockDefinition>) => {
    gesture.current = null;
    fitPending.current = next.blocks.length > 0;
    setDoc(next);
    setView(INITIAL_VIEW);
    setMode('select');
    setSource(null);
    setSelection(null);
  }, []);

  const importJsonText = useCallback(
    (text: string, name: string) => {
      openRequest.current++;
      try {
        replaceDocument(readBlockDefinition(text));
        setNotice(`已開啟「${name}」。`);
      } catch (error) {
        setNotice(`開啟失敗。 ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    [replaceDocument],
  );

  useImperativeHandle(ref, () => ({
    importJsonText, fitToView,
    exportProjectSnapshot: () => structuredClone(doc) as unknown as Record<string, unknown>,
    prepareProjectSnapshot(snapshot) {
      const next = readBlockDefinition(JSON.stringify(snapshot));
      return () => {
        openRequest.current++;
        replaceDocument(next);
        setNotice('BDD restored from project.');
      };
    },
  }), [doc, importJsonText, fitToView, replaceDocument]);

  const deleteSelected = useCallback(() => {
    if (!selection || gesture.current) return;
    setDoc((current) => removeSelection(current, selection));
    setSelection(null);
    setSource(null);
    setNotice('已刪除選取的元件。');
  }, [selection]);

  useEffect(() => {
    if (!isActive) return;
    const handleKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest('input,textarea,select,[contenteditable="true"]')
      )
        return;
      if (event.key === 'Escape') {
        gesture.current = null;
        setMode('select');
        setSource(null);
        setSelection(null);
        setNotice('');
      } else if (event.key === 'Delete' && mode === 'select' && selection) {
        event.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isActive, mode, selection, deleteSelected]);

  useEffect(() => {
    if (!isActive) gesture.current = null;
  }, [isActive]);

  useEffect(() => {
    const element = canvas.current;
    if (!element || !isActive) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (gesture.current) return;
      const at = localPoint(element, event);
      setView((current) => zoomAt(current, at, event.deltaY < 0 ? 1.12 : 1 / 1.12));
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [isActive]);

  const onCanvasDown = (event: PointerEvent<SVGSVGElement>) => {
    if (!isActive || event.button !== 0 || gesture.current) return;
    const element = event.currentTarget;
    const start = localPoint(element, event);
    if (mode === 'block') {
      const created = addBlock(doc, screenToWorld(view, start));
      setDoc(created.doc);
      setSelection({ type: 'block', id: created.block.id });
      pickMode('select');
      return;
    }
    if (mode === 'relationship') {
      setSource(null);
      return;
    }
    setSelection(null);
    gesture.current = { pointerId: event.pointerId, start, view, kind: 'pan' };
    element.setPointerCapture?.(event.pointerId);
  };

  const onBlock = (block: Block, event?: PointerEvent<SVGGElement>) => {
    if (!isActive || (event && event.button !== 0) || gesture.current) return;
    if (mode === 'block') return;
    event?.stopPropagation();
    if (mode === 'relationship') {
      if (!source) {
        setSource(block.id);
        setNotice('');
        return;
      }
      try {
        const result = addRelationship(doc, kind, source, block.id);
        setDoc(result.doc);
        setSelection({ type: 'relationship', id: result.link.id });
        pickMode('select');
      } catch (error) {
        setNotice(error instanceof Error ? error.message : String(error));
      }
      return;
    }
    setSelection({ type: 'block', id: block.id });
    if (event && canvas.current) {
      gesture.current = {
        pointerId: event.pointerId,
        start: localPoint(canvas.current, event),
        view,
        kind: 'block',
        block,
      };
      canvas.current.setPointerCapture?.(event.pointerId);
    }
  };

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const point = localPoint(event.currentTarget, event);
    const dx = point.x - current.start.x;
    const dy = point.y - current.start.y;
    if (current.kind === 'pan') {
      setView({ ...current.view, x: current.view.x + dx, y: current.view.y + dy });
    } else {
      setDoc((previous) => ({
        ...previous,
        blocks: previous.blocks.map((block) =>
          block.id === current.block.id
            ? {
                ...block,
                x: current.block.x + dx / current.view.scale,
                y: current.block.y + dy / current.view.scale,
              }
            : block,
        ),
      }));
    }
  };

  const endGesture = (event: PointerEvent<SVGSVGElement>) => {
    if (gesture.current?.pointerId === event.pointerId) gesture.current = null;
  };

  const block = selection?.type === 'block' ? doc.blocks.find((item) => item.id === selection.id) : undefined;
  const relationship =
    selection?.type === 'relationship' ? doc.relationships.find((item) => item.id === selection.id) : undefined;
  const hint =
    mode === 'block'
      ? '點畫布放置 Block。'
      : mode === 'relationship'
        ? source
          ? '點第二個 Block 完成關係。'
          : '點第一個 Block 選擇來源。'
        : '拖曳 Block 移動。拖曳空白處平移，滾輪縮放。';

  return (
    <div className="workspace bdd-workspace">
      <div className="toolbar" aria-label="BDD 工具列">
        <div className="toolbar-group">
          {TOOLS.map(([id, label]) => (
            <button type="button" key={id} aria-pressed={mode === id} onClick={() => pickMode(id)}>
              {label}
            </button>
          ))}
          <select
            aria-label="BDD 關係類型"
            value={kind}
            onChange={(event) => {
              setKind(event.target.value as RelationshipKind);
              setSource(null);
              setNotice('');
            }}
          >
            {OPTIONS.map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="toolbar-group">
          <button
            type="button"
            onClick={() => {
              if (doc.blocks.length && !window.confirm('要清空目前的 BDD 嗎？你可以先儲存 JSON。')) return;
              openRequest.current++;
              replaceDocument(newBlockDefinition());
              setNotice('已開啟空白 BDD。');
            }}
          >
            新增空白 BDD
          </button>
          <FileButton
            label="Open BDD JSON"
            onFile={async (file) => {
              const request = ++openRequest.current;
              try {
                const text = await file.text();
                if (request === openRequest.current) importJsonText(text, file.name);
              } catch {
                if (request === openRequest.current) setNotice('無法讀取檔案。');
              }
            }}
          />
          <button
            type="button"
            data-save-json
            onClick={() => {
              downloadFile('block-definition.json', JSON.stringify(doc, null, 2), 'application/json');
              setNotice('已下載 BDD JSON。');
            }}
          >
            Save JSON
          </button>
        </div>
        <button type="button" onClick={fitToView}>
          Fit to View
        </button>
      </div>
      <main className="app-main">
        <section className="canvas-area">
          <svg
            ref={canvas}
            className={`diagram-canvas bdd-canvas mode-${mode}`}
            aria-label="BDD 畫布"
            onPointerDown={onCanvasDown}
            onPointerMove={onMove}
            onPointerUp={endGesture}
            onPointerCancel={endGesture}
            onLostPointerCapture={endGesture}
          >
            <BddDrawing
              doc={doc}
              view={view}
              selection={selection}
              source={source}
              onBlock={onBlock}
              onRelationship={(link) => {
                if (mode === 'select') setSelection({ type: 'relationship', id: link.id });
              }}
            />
          </svg>
          {doc.blocks.length === 0 && (
            <p className="canvas-hint">{mode === 'block' ? hint : '選擇「＋ Block」開始繪圖'}</p>
          )}
        </section>
        <aside className="side-panel bdd-inspector" aria-label="BDD 屬性">
          <h2>{block ? 'Block 屬性' : relationship ? '關係屬性' : '屬性'}</h2>
          {block && (
            <>
              <label>
                名稱
                <input
                  value={block.name}
                  onChange={(event) => {
                    const name = event.target.value;
                    setDoc((current) => ({
                      ...current,
                      blocks: current.blocks.map((item) => (item.id === block.id ? { ...item, name } : item)),
                    }));
                  }}
                />
              </label>
              <label>
                值屬性
                <textarea
                  rows={5}
                  placeholder="每行一筆，例如 mass: Real"
                  value={block.values}
                  onChange={(event) => {
                    const values = event.target.value;
                    setDoc((current) => ({
                      ...current,
                      blocks: current.blocks.map((item) => (item.id === block.id ? { ...item, values } : item)),
                    }));
                  }}
                />
              </label>
            </>
          )}
          {relationship && (
            <>
              <p>{RELATIONSHIPS[relationship.kind]}</p>
              <label>
                標籤
                <input
                  value={relationship.label}
                  onChange={(event) => {
                    const label = event.target.value;
                    setDoc((current) => ({
                      ...current,
                      relationships: current.relationships.map((item) =>
                        item.id === relationship.id ? { ...item, label } : item,
                      ),
                    }));
                  }}
                />
              </label>
            </>
          )}
          {selection ? (
            <button type="button" onClick={deleteSelected}>
              刪除選取項目
            </button>
          ) : (
            <p>選取 Block 或連線來編輯。</p>
          )}
        </aside>
      </main>
      <footer className="status-bar">
        <span role="status">{notice || hint}</span>
      </footer>
    </div>
  );
}
