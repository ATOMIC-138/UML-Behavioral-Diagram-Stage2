**[RSD Task 7｜分工、介面及合併流程](TASK7.md)**

# UML Behavioral Diagram Studio — Stage 2 三圖合一整合編輯器

**[命名視圖｜三圖示範與驗證](examples/named-views/final/README.md)**　使用 Open File (Smart) 載入 [Final.project.json](examples/named-views/final/Final.project.json)，用 Views 切換先前儲存的階層、排版與取景。

本專案為 **Combined Task 2 — Stage 2** 整合成果，以 **Groups M&N State Machine Diagram**（React 19 + TypeScript + Vite）作為單一應用程式基底，原生整合 **Groups J&K Sequence Diagram** 與 **Groups Q&T Activity Diagram**，在同一套介面中提供三種 UML 2.5 行為圖的專業繪圖、自動排版、動態互動編輯與存檔還原能力。

---

## 核心功能一覽

### 統一外殼與共用功能
- **圖表即時切換（零 `<iframe>`）**：頂部頁籤隨時切換 **State Machine**、**Sequence**、**Activity** 與 **BDD**，保留未儲存編輯與視角，並隔離鍵盤快捷鍵（`Delete`、`Escape`、`Ctrl+Z`、`Ctrl+S` 只作用於目前分頁）。
- **全域 Smart Open（`Open File (Smart)`）**：在頂部直接開啟任意 `.json` 或 `.smd.json`，自動依 `format` 標頭或結構特徵辨識圖種、自動切換至對應分頁並載入。BDD 檔案使用自己的格式標頭。
- **一致操作體驗**：三種圖表皆支援瀏覽器 `Save to Browser` / `開啟瀏覽器存檔`、`Open JSON`、`Save JSON`（三圖統一支援 `Ctrl+S` / `Cmd+S` 直接下載目前分頁 JSON）、`Export SVG`、`Auto Layout` 以及縮放（`−` / `%` / `+` / `Fit to View`）。
- **Convert To（Groups R&S）**：以目前圖表附帶的程序代數與互動定義進行跨圖轉換，在另一個視窗開啟目標圖表。

### UML 行為圖工作區
1. **State Machine Diagram（Groups M&N）**：
   - 9 組內建範例（含 Group M 演算法基準、Group N UML 2.5 範例及 R&S 轉換範例）、LR/TB 雙向 Sugiyama 排版。
   - 支援 14 種 UML 元件（含 10 種偽狀態）、複合狀態、正交並行區域、右鍵收合／展開、右側 Inspector 屬性編輯與非阻斷 UML 2.5.1 即時診斷。
2. **Sequence Diagram（Groups J&K 最新版 `ce23186`）**：
   - 8 組內建範例（含 Hierarchical Order Navigation、Auto-Ordering、UML 2.5.1 Full Showcase、Login & Retry、Six-Lifeline Editing Demo 及 3 組 `Pretty / ...` 範例）。
   - 完整 UML 2.5.1 渲染（對齊老師指定 J 組 `29f137e` 實心／開口箭頭與 `25×10` 五角形標籤幾何、8 種訊息箭頭、Actor / 立體型別生命線、Activation、12 種 Combined Fragment、可拖曳 `6 4` 虛線 Operand 分隔線與 Guard、`Ref`、`encloseChildren` 巢狀框自動包覆與寬標題／文字零重疊排版），支援 Pretty Sequence JSON 匯入、直接滑鼠滾輪縮放（含空白處拖曳平移）與 `Fit to View`。
3. **Activity Diagram（Groups Q&T 最新版 `3813259`）**：
   - 34 組內建範例（4 組圖資料＋30 組程序代數範例）與隨機圖產生器。
   - 支援泳道感知 Sugiyama 智慧排版與 PrettyAD 結構化排版、17 種 UML 節點符號、Pin、可中斷／結構化區域、註解、程序代數對話框、Undo/Redo 與 JSON/SVG/PNG 匯出。
   - **階層子活動 Subactivity（Group I&P，`julie0128ni/activity_diagram_IP` @ `16ab261`）**：右鍵節點 **Create Subactivity Rooted Here**；右鍵虛線框 **Create Enclosing / Nested Subactivity**、**Modify Subactivity**（橘＝可移除、綠＝可加入、藍＝必須保留，右鍵 **Accept / Reject Update** 或 Esc）、**Remove Subactivity**（保留節點）。驗證單一入口、Fork/Join 不可被切開、巢狀不可部分重疊；破壞子活動的一般編輯會被擋下並還原。子活動存在同一份 Activity JSON 的 `hierarchies` 欄位，與 Undo/Redo、Save to Browser、Save JSON（Ctrl+S）、Smart Open、Export SVG/PNG 共用。範例選單內有「子活動 Subactivity 示範（三層巢狀）」。

---

## 手動繪製 Block Definition Diagram（BDD）

在頂部選擇 **Block Definition Diagram** 頁籤，從空白畫布開始繪圖。

1. 按 **＋ Block**，再點畫布放置 Block。選取 Block 後可在右側修改名稱和 `values` 欄位，也可拖曳移動。
2. 選好關係類型後按 **＋ 關係**，依序點來源和目標。組合關係先點整體，再點部件。
3. 用 **Save JSON** 下載。用頁籤內的 **Open BDD JSON** 或頂部的 **Open File (Smart)** 重開。切換頁籤會保留目前的畫布。

---

## Internal Block Diagram（IBD）

在 **Internal Block Diagram** 頁籤中，先設定 **Block name**。選擇 **Add Part** 並點擊畫布放置部件，接著在屬性面板編輯名稱及型別。

- 選取部件後按 **Add Part Port**，或按 **Add Boundary Port** 在外框上新增埠。可在屬性面板調整埠的位置、名稱及型別。
- 選擇 **Add Connector**，再點擊兩個部件或埠建立連接。使用 **Fit to View** 查看完整圖面。
- 由 Structure Library 自動產生的 IBD、v1 匯入與完整功能清單請見 [docs/ibd/README.md](docs/ibd/README.md)，範例模型在 `examples/ibd/`。
- 使用 **Save JSON** 匯出 `internal-block-diagram` v1。可透過 **Open IBD JSON** 或 **Open File (Smart)** 開啟，也可以使用 **Save Project** 和其他圖表一起儲存。

## 快速開始（本機啟動）

### 環境需求
- **Node.js 18+**（附 `npm`）
- **Python 3**（僅執行全量檢核腳本 `scripts/run_checks.py` 時需要）

### 安裝與啟動
```bash
git clone https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2.git
cd UML-Behavioral-Diagram-Stage2
npm install
npm run dev
```
啟動後開啟終端機顯示的網址（預設 `http://localhost:5173/`）即可使用。

### 測試與建置指令
```bash
# TypeScript 型別檢查
npm run typecheck

# 自動化單元與整合測試（含 Group I&P 子活動與 R&S 轉換測試）
npm test

# 正式環境打包（輸出至 dist/）與本機預覽
npm run build
npm run preview

# 一鍵執行全部檢核（typecheck + test + build）
py scripts/run_checks.py
```

---

### F&O 階層式狀態機

- 在 State Machine 畫布右鍵點擊狀態，選擇 **Create Submachine Rooted Here**。右鍵點擊區域可建立 **Create Enclosing Submachine** 或 **Create Nested Submachine**。
- 在已展開的子機器右鍵選擇 **Modify Submachine**。點擊綠色可加入、紅色可移除的成員。藍色成員須保留。右鍵點擊同一邊界後，可用 **Accept Update** 驗證並下載新版 JSON，或用 **Reject Update** 捨棄提案。
- 入口與 PA 同步狀態存在 `metadata.task2Hierarchy`。舊 F&O v1.0 存檔可由 **Open File (Smart)** 原樣開啟。改動後的 `pending` 狀態可透過 `regionValidation.exportForPa` 讀取，並取得父子、成員及跨界 Transition ID。
- UML 正交泳道仍隸屬於原來的 Composite。若整體包覆會涉及直接連到 Composite 的 UML transition，驗證器會保守排除該區域或回報診斷。將 Composite 級 transition 映射為內部頂點，以及完整的 PA 轉譯，需由相關組別協議。

原始功能與分工見 [F&O PR #8](https://github.com/yyyunx/hierarchical-state-machine-diagrams/pull/8)。原始測試與班級回歸測試在 `tests/`。執行 `npm ci` 和 `npm run build` 後，透過可由 Node 載入的 `playwright-core` 與 Microsoft Edge 執行 `node tests/browser/o3-modification.mjs` 及 `node tests/browser/stage2-regression.mjs`。若設定 `FO_BROWSER_EVIDENCE`，兩個腳本會把驗收畫面寫入指定目錄。

## Smart Open 支援檔案格式

| 圖表類型 | 支援的 JSON 格式 |
| :--- | :--- |
| **State Machine** | 本系統匯出 JSON（`format: "state-machine-diagram"` / `schemaVersion: "1.0" | "1.1"`）、Group M 外部邏輯圖 JSON、Group N `*.smd.json`（`0.1.0-draft`） |
| **Sequence** | 本系統匯出 JSON（`format: "sequence-diagram"`）、J&K `LayoutModel` / `RawDiagram` JSON、Pretty Sequence（`algebra` + `model.participants`）JSON |
| **Activity** | Q&T 存檔 JSON（`format: "activity-diagram-layout"` v1 / v2，可含 Group I&P `hierarchies`）、一般泳道活動圖 JSON（連線 `kind` 或 `type: "objectFlow"`）、PrettyAD Diagram Model JSON |
| **Block Definition（BDD）** | BDD 工作區匯出的 JSON（`format: "block-definition-diagram"` v1） |
| **Internal Block（IBD）** | IBD 工作區匯出的 JSON（`format: "internal-block-diagram"` v1） |

## 跨圖轉換（Groups R&S）

在 State Machine 範例選單載入 `rs-order-conversion.smd.json`，在上方的 **Convert To** 選擇 Activity 或 Sequence，按 **Open Converted Diagram**。新的視窗使用目標編輯器顯示結果，並可再次轉換。原圖保留在原視窗。

- State Machine 與 Sequence 可從圖表 JSON 的 `meta.source` 和 `meta.context` 讀取附帶的程序代數與互動定義。現有 Pretty Sequence 匯入會保留其程序代數與互動定義。Activity 也可直接使用現有的「程序代數…」建圖功能。
- Sequence 目標需要互動定義中的發送者與接收者（`from`/`to` 或 `sender`/`receiver`）。缺少資料、修改圖的行為後來源已過期，或用到限制外的語法時，畫面會顯示原因。
- Pretty Sequence 的 Workflow 範例含有進階迴圈語法。在循序圖編輯器中可正常使用，跨圖轉換目前只支援 Task 2 規定的子集。
- 轉成 State Machine 時，`pre` 是進入動作的轉移效果，`post` 是動作完成後離開的轉移效果。同一條轉移先執行來源動作的 `post`，再執行目標動作的 `pre`。
- 轉換核心來自 [Groups R&S 的 Process Algebra Converter](https://github.com/noobist-saiko/process-algebra-converter/tree/7c0754a75b68f736536f22c6d4d2441b0ea5d81e/src)，已納入 `src/conversion/core`。合組專案的 TypeScript 設定要求移除一個未使用的區域變數。

---

## 部署至 Vercel

專案已包含 [vercel.json](vercel.json)，可直接於 [Vercel](https://vercel.com/) 匯入本 GitHub 儲存庫並使用預設設定（Build Command: `npm run build`、Output Directory: `dist`）一鍵部署。

---

## 專案目錄結構

```text
UML-Behavioral-Diagram-Stage2/
├── index.html                          # 單頁應用入口
├── vercel.json                         # Vercel 靜態部署設定
├── INTEGRATION_REPORT.md               # Stage 2 整合架構、驗證數據與遺留項目報告
├── public/
│   └── activity-lib/                   # Groups Q&T Activity 引擎（PrettyAD + Sugiyama + 作用域化 editor）
├── fixtures/                           # State Machine 內建範例（.json / .smd.json）
├── src/
│   ├── App.tsx                         # Stage 2 統一外殼（四頁籤切換 + 全域 Smart Open）
│   ├── shared/                         # 三圖共通契約（diagramContract.ts、download.ts）
│   ├── conversion/                     # R&S 程序代數轉換及目標圖表的資料轉接
│   ├── ui/                             # StateMachineWorkspace、SequenceWorkspace、ActivityWorkspace 等
│   ├── model/ & layout/ & editor/      # Groups M&N State Machine 核心引擎
│   ├── sequence/                       # Groups J&K Sequence 最新引擎（含 pretty/ 與 nesting.js）
│   └── activity/                       # Activity 腳本單例載入器（loadActivityEngine.ts）
└── tests/                              # Stage 1 回歸、Stage 2 整合與轉換測試
```

詳細整合架構與尚未涵蓋之未來擴充項目請見 [INTEGRATION_REPORT.md](INTEGRATION_REPORT.md)。

## AFI Task 3 階層管理整合

Task 3 開發紀錄位於 [AFI 共同儲存庫](https://github.com/yyyunx/AFI-Hierarchy-Consolidation)。共同 Base 提供 [架構](docs/task3/ARCHITECTURE.md)、[API 契約](docs/task3/API-CONTRACTS.md)、[九人分工](docs/task3/WORK-ASSIGNMENTS.md)、[開發](docs/task3/DEVELOPMENT-GUIDE.md)、[整合](docs/task3/INTEGRATION-GUIDE.md) 與 [測試紀錄](docs/task3/BASELINE-TESTS.md)。

F1 的共用階層索引、查詢與 SMD 整合已完成。呼叫範例、複雜度及測試紀錄見 [F1 交付](docs/task3/F1-IMPLEMENTATION.md)。

活動圖子活動可收合、聚焦或返回父層。JSON、SVG、PNG 匯出保留完整圖。見 [I3 可見性與橋接](docs/task3/I3-IMPLEMENTATION.md)。

循序圖透過共用階層服務處理標準化、驗證與導覽。見 [Group A 整合紀錄](docs/task3/GROUP-A-MERGE.md)。

### Sequence — Hierarchical interaction navigation

Choose **8. Hierarchical Order Navigation (ref, alt, par)** in Sequence Diagram. Click **Fit to View** to see the complete example. Right-click a frame boundary for Interaction Display (Collapse, Expand, Expand Compactly, Fade Contents, Hide Contents, Show Normally, Open in New Window). Wheel or Ctrl+Plus/Minus zooms; drag empty canvas to pan. Focus the canvas and press 1, 2 or 3 to choose hierarchy depth. Save to Browser / Save JSON / Smart Open preserve navigation settings and original geometry. Child windows support Show External Context. See [integration guide](docs/sequence-navigation/INTEGRATION_GUIDE.md) for verification, limitations and the exact file manifest.

## Group EOT Task 5 圖形編輯基礎設施整合

- 比較結果與逐項驗收見 [docs/implementation-comparison.md](docs/implementation-comparison.md) 及 [docs/acceptance-matrix.md](docs/acceptance-matrix.md)。
- `src/editor/graphicalEditingServices.ts` 提供共同的 `selectionIdentity`、`zoomViewportAt`、`clampEditorScale`、`pointerDelta`、`translateViewport`、`registerEditorKeyboard` 與 `classifyEdit`。SMD 與 SD 直接匯入該模組；Activity 經典腳本透過 `src/main.tsx` 暴露的 `window.umlGraphicalEditing` 呼叫同一套實作。
- SD 的 `src/sequence/editor/viewport.js` 將 `{ zoom, panX, panY }` 適配至共用視口數學並保留 0.05–64 縮放上下限；三種圖皆維持各自的元素選取語意、渲染器、拖曳策略、階層驗證與屬性介面，並透過 `classifyEdit` 區分純版面調整與行為修改以避免 `meta.sourceStale` 誤標。
