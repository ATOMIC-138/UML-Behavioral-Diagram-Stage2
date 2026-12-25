# GHIP Phase 2A Production Semantic Projection Integration

2026-12-23（Asia/Taipei） · `ghip/complete-activity-diagram` · Phase 1B 基準 `c5054fb`。開工時 Git 工作樹乾淨。沿用 [Phase 1A 語意模型](semantic-foundation.md) 與 [Phase 1B 編輯、驗證和 reconciliation](phase-1b-verification.md)，將 AD semantic projector 接入實際應用程式。

## Production 接線與檔案

| 檔案 | 用途 |
|---|---|
| [semanticIntegration.ts](../../src/activity/semanticIntegration.ts) | AD 專屬 capability check、現有 context 接合、accepted AST materialization、必要的 pin／guard 語意交易、相同來源的 reconciliation、投影與預覽交接檢查。 |
| [semanticProjection.ts](../../src/activity/semanticProjection.ts)、[semanticImport.ts](../../src/activity/semanticImport.ts) | 供整合器使用的 PrettyAD 輸入型別，並修正 import 檔案 EOF 空行。 |
| [loadActivityEngine.ts](../../src/activity/loadActivityEngine.ts)、[ActivityWorkspace.tsx](../../src/ui/ActivityWorkspace.tsx) | 以現有 script loader 掛載 classic editor。將三個 semantic hooks 傳入個別 editor instance，接收臨時預覽資料。 |
| [editor.js](../../public/activity-lib/editor.js)、[pad/builder.js](../../public/activity-lib/pad/builder.js) | 現有 PA dialog／preset 使用整合 hook。編輯器持有本次圖的 runtime model、標記 stale、保留畫面匯入路徑。Builder 提供既有 `parsePin`，供兩條生成路徑做同樣的 pin 解析。 |
| [ProcessInspector.tsx](../../src/ui/ProcessInspector.tsx)、[App.tsx](../../src/App.tsx)、[preview.ts](../../src/conversion/preview.ts)、[convertDiagram.ts](../../src/conversion/convertDiagram.ts) | AD Inspector 使用相同 adapter，沿用現有新視窗預覽。傳遞 AD 專用的臨時 sidecar；SMD、SD 及跨圖轉換使用原有 converter、JSON 和路由。 |
| [semanticIntegration.test.js](../../tests/activity/semanticIntegration.test.js)、[activity-semantic-integration.cjs](../../tests/browser/activity-semantic-integration.cjs) | Vitest 測試 production adapter、真實 PrettyAD 輸出及 60 次範例比較。Chrome CDP 測試直接操作 Vite 應用的現有 UI。 |

### 入口與資料流

```mermaid
flowchart LR
  N["Native PA dialog／preset"] --> C["checkProcessDocument"]
  I["Shared Process Inspector · AD"] --> C
  C --> G["AD capability check"]
  G -->|"可完整映射"| S["Accepted AST → semantic document"]
  S --> P["PrettyAD model → UML bridge"]
  G -->|"兼容能力"| L["既有 Native PrettyAD／Shared named converter"]
  P --> E["既有 Activity editor／ActivityModel.prepare"]
  L --> E
  E --> R["既有 canvas 與 SVG export"]
```

- **Native**　`App` 保持各 workspace 掛載，`ActivityWorkspace` 透過 `loadActivityEngine` 安裝共用 Activity parser 與 classic scripts。PA dialog 的 `#pa-load` 及 PA preset 調用 editor 的 `loadProcessAlgebra`。新路徑先經 `checkProcessDocument`，由 semantic importer 直接消費 `ProcessCheck.ast`。相容路徑沿用 `uml-bridge.fromProcessAlgebra` 與 `pad/parser.js`；後者委派 `processAlgebra.ts` 安裝的 Activity parser。
- **Shared**　`ProcessInspector` 用已有的 `diagramCheckOptions` 檢查 AD 輸入，將已接受的 `ProcessCheck` 傳進相同 adapter。輸出的 layout 與專用 sidecar 透過原有 preview transport 送到獨立 Activity 編輯器實例。App 先確認 preview 是 Activity，再走生成預覽的專用載入入口。一部分已接受、超出 semantic 範圍的 named equations 仍使用原 Shared converter，沒有可安全承載額外語意的 named context 會收到診斷。
- **一般載入**　Native Smart Open、localStorage Open、JSON 中立格式、Named View／project snapshots 維持原有 workspace 路由，經 `prepareInput`、ActivityModel 及 hierarchy validation。這些入口載入的是圖形 snapshot。應用先準備新圖，成功進入 `applyInput` 後才替換目前圖和 semantic ownership。
- **Context 與身份**　相容的 Interaction definitions 由共享 adapter `readDefinition` 讀取。Native shorthand 與 `context.interactions` 的原始資料一併保留在 source metadata。PA symbol 是 interaction definition 的鍵；occurrence 使用每次 materialization 時分配並保存在語意文件的 UUID。沒有使用 fixture IDs，也沒有引入新的共享 IUT 契約。相同原文與 context 且本地模型仍同步時，Phase 1B reconciliation 使用已保存的明示 usage IDs。
- **版型**　Smart 將無座標的 editor input 交給 `ActivityModel.prepare`。Structured 以既有 PrettyAD layout 的 rank 模式為 semantic 線性圖補座標，再經相同 UML bridge。相容路徑維持複雜圖的原有 PrettyAD layout tree。兩種方式最後使用同一 renderer。

## 能力分流與失敗處理

| 輸入 | 目前的結果 |
|---|---|
| Checker 已接受的普通 action、strict／compound sequence、continuation、Flow Final 與單一 `activityFinal` scope | Semantic。支援基本 label、input/output pins。線性 action 的 Interaction guard 依現有 Shared AD 契約綁 incoming edge，各 occurrence 有獨立、可追蹤的 conditionId。 |
| 非線性構造、具進階 kind、lane、notes 或 native object flows 的合法舊式輸入 | 保留 context，交給 Native 相容路徑，或由 Shared Inspector 接入既有 named preview converter。UI 可查路徑及原因。相容路徑維持 PrettyAD 原有的部份功能覆蓋。 |
| 既有 definition／pin 造型錯誤、重複 pin、無法唯一綁定 repeated occurrences、舊 snapshot 對不上語意模型 | 回報錯誤。兩條路徑都先用 Native pin reader 檢查 pin 資料。Production adapter 依 PrettyAD 的 `AMBIGUOUS_INTERACTION_OCCURRENCE` 診斷拒絕歧義綁定。Semantic materialization、交易或 reconciliation 產生錯誤時，保持原始診斷。 |
| Checker 與 Native 都無法安全生成、例如目前未接的 expansion 或未知語意欄位 | 現有 dialog／Inspector 顯示診斷，保持目前 UI 圖及 runtime model。Checker 與 Native 的語法接受範圍有差異，必要時由 Native 相容 parser 提供原有的行、欄資訊。 |

目前的 validation 會比對預覽的 source/context、節點、usage/interaction/ref、pin、edge endpoints 及 guard。Named AD 相容路徑在需要由舊 converter 讀入無法安全表達的 native context 時會回報錯誤。直接 AD 預覽與跨圖轉換是不同操作。

## Semantic state ownership

- 每個 classic editor instance 在自己的 closure 保留 `state.projection`，其中 semantic path 持有 document 與明示 source bindings。狀態標籤有 `data-projection-path`、`data-projection-reason`、`data-semantic-status` 和 `data-process-id`，可查證實際路徑。切換圖表 tab 只隱藏 workspace，保留該實例。
- 成功生成不同圖時換一組 processId／usageIds。成功打開一般 JSON、載入 layout／project snapshot 或建立 layout-only 圖，清除舊 semantic ownership。未通過 prepare 的輸入留在原圖。Shared preview 的 sidecar 是該次預覽的臨時傳送資料。
- 幾何留在現有 Activity layout document。節點移動、連線路由或顯示設定保留語意資料。節點行為、lane membership、note、階層或共享 definition context 的改動走原 editor commit／history，保留既有 `sourceStale`，並標示 semantic model stale。這時 structured relayout 與相同來源的語意重建會提示，避免蓋掉編輯；現有 Smart 排版仍可用。Undo／redo 保留既有 layout history，對尚未同步的語意狀態採保守標記。
- 原有 JSON Save/Open、SVG 及 project/Named Views 延續既有 layout contract。此階段的 semantic document 是 workspace 內運作的資料，未加入 project persistence。

## 驗證

```sh
npm test -- tests/activity/semanticIntegration.test.js --reporter=verbose
python3 scripts/run_checks.py
npm run dev -- --host 127.0.0.1 --port 5187 --strictPort
node tests/browser/activity-semantic-integration.cjs
```

使用 Node.js v20.19.5、npm 11.6.4、Python 3.13.5。TypeScript typecheck 與 production build 通過。Vitest **92 檔、1135／1135**，原有 1068 項全數通過，新增 67 項。Vite 仍有基準的 500 kB chunk 警告。

| 驗收 | 實測 |
|---|---|
| A　Basic | Accepted AST 直接生成 5 個 nodes（Initial、3 個 actions、Connector）及 4 個 control edges。Bridge 後 ID 對應，強制監視的相容路徑未被呼叫。 |
| B　Duplicate | 同一 Interaction definition 建出兩個獨立的 usage IDs 和 node IDs。Structured 與真實 GUI 可識別每次使用。 |
| C　Context | 名稱、pins、線性 guard 經 semantic path 及相同來源的重建保存；較豐富的 Note、guarded alternatives 與 pin-to-pin object flow 經相容路徑保留。預覽會拒絕不一致的 pin 或 guard。 |
| D　30 組 × 2 | 60 次全通過。對照基準 nodes、edge endpoints／kind、pin bindings、guards、notes、regions、partitions 與 SVG notation。Semantic 比較正規化 runtime IDs，SVG 比較符號類別、文字、rake、region 與虛線特徵。 |
| E　State isolation | Chrome 在實際 GUI 依序建立、切 tab、匯入已下載的 JSON、另建隨機圖及嘗試失敗生成。路徑、當前 processId 與畫布保留或清除均符合預期。 |
| F　錯誤 | 缺失或歧義的 binding、重複 pin、未知欄位、未支援的 expansion、以及帶本地 control edge 的重匯入衝突都有診斷。語意分支失敗不改走相容路徑。 |

| Layout | Semantic | Legacy | 總數 |
|---|---:|---:|---:|
| Smart | 3 | 27 | 30 |
| Structured | 3 | 27 | 30 |
| 合計 | 6 | 54 | 60 |

### 真實 GUI 證據

使用本機 Vite 和隔離 Chrome profile，透過 [CDP 測試腳本](../../tests/browser/activity-semantic-integration.cjs) 操作普通 application。PA dialog 的基本流程使用 semantic path，重複 Interaction 使用獨立 IDs。實際拖曳節點及線段，切到 Sequence 再切回 AD，語意狀態與圖形身份仍相同。故意輸入 unsupported expansion 時，目前圖仍在。新增註解後顯示 stale，structured relayout 保留當前圖。T8 由相容路徑生成，下載的 SVG 包含 interruptible region 和 interrupt edge。JSON Save/Open 和新建隨機圖完成後，原語意 ownership 均已清除。Shared Inspector 成功在新視窗載入 semantic AD 預覽，原視窗圖仍在。CDP 未收到 browser runtime exception。腳本輸出含實際下載的兩份 JSON 與 SVG 路徑。

## 對 68 項功能的影響與下一階段

- **本階段有 production 證據**　#1 普通 action 的 occurrence 身份、#9 基本 label、#10 頂層 Initial、#11 Flow Final、#12 Activity Final、#13 Continuation、#14 strict sequence，以及 #24–26 基本 pin、#32 control flow、#34 線性 guard 已有 semantic 入口。Nested entry、完整 signature/actuals、typed Structure binding、進階 guard scope 仍依原盤點。
- **保護既有能力**　#33 object flow、notes、複雜 control flow、regions、swimlanes、interrupt 及 exception 仍由已覆測的 compatibility path 承載。進階範例的排版與符號走現有引擎。本階段的 60 次範例測試及全套 Vitest 涵蓋既有功能，未在 Chrome 逐項重跑各圖表或完整 Named Views 驗收。
- **部分接入／限制**　Production 尚無跨程序穩定 reference catalog，call、結構連結、進階 annotated context 只在現有相容能力或可保留的範圍內使用。不同 PA 版本若缺明示 usage 對照，建立新 document；相同來源且同步時才自動重用。資料不完整或相容兩路皆不支援會顯示錯誤。
- **Phase 2B／2C**　以現有 inspector 與畫布 commands 逐步接入 Phase 1B transactions，讓現有 history 同步記錄 semantic snapshot；接著為 project／Named Views 保存版本化的語意及 layout 資料，增加明示的 Fresh Projection 操作。這些接入可基於現有 stable IDs 與 stale diagnostics 開發。

## Phase 2A Code Review Fix

在 `c5054fb` 上保留 Phase 2A 的未提交變更，沿用前次工作樹和 1,135 項測試。

| 問題 | 修正前的實測 | 修正後的實測與行為 |
|---|---|---|
| 1　相容路徑遺失 guard | 使用 production adapter 生成 `iStart . iWork . C`。只有 `iWork.guard = "pending"` 時，兩種 layout 的 semantic 路徑都在 `iStart → iWork` 上保留 guard。加入 note、pin-to-pin object flow，或同時加入兩者後，相容路徑的 editor model 都沒有 guard label。 | `bindInteractionGuards` 在 PAD builder 分辨 inline object flow 後，將 Interaction guard 放到該 occurrence 唯一的 incoming control edge。Alt、else、loop 原有 edge guard 保有優先權，exception label 繼續由獨立的 edge name 表達。四組 context 在兩種 layout 的 editor model 和 SVG 都只有一個 `[pending]`；note 的 attachment 和 object flow 的 pin bindings 都保留。只有 object flow、exception edge 或無法唯一辨識 control edge 的 guard 會回報 `INVALID_CONDITION_REFERENCE`。 [PAD builder](../../public/activity-lib/pad/builder.js#L659) |
| 2　Context identity 受 key 順序影響 | 改變最外層或巢狀物件的鍵順序後，相同 PA 建立了一份新 document；同樣的變動會繞過 stale 檢查，預覽驗證也會錯誤拒絕未改動的 graph。 | `contextIdentity` 在生成與 `verifyActivityPreview` 共用 JSON 比較鍵，遞迴排列物件鍵並保留陣列順序。原始 context 和 layout JSON 按原契約傳遞。重排鍵後的重建保留 process、node、usage、edge、pin 和 condition IDs；值或陣列順序改變仍會視為新 context，stale 狀態繼續阻止相同來源重建。 [Production adapter](../../src/activity/semanticIntegration.ts#L59) |
| 3　Occurrence 歧義依賴英文 warning | 保留真實 PrettyAD 與 UML bridge 輸出，只替換顯示的英文 warning 後，production adapter 接受了三種有歧義的 reference，分別是 object flow 來源、目標和 note attachment。 | Builder 額外產生帶 code、field path、Interaction 和 message 的 `AMBIGUOUS_INTERACTION_OCCURRENCE`；bridge 在匯入輸入上提供暫時的 `importDiagnostics`，同時保留原 `importWarnings`。Production adapter 依 code 拒絕並回報 `UNRESOLVED_IDENTITY`。明確指向第二個 node 的 object flow 和 note 都成功。Chrome 確認歧義生成失敗會保留畫布。 [PAD builder](../../public/activity-lib/pad/builder.js#L680) · [UML bridge](../../public/activity-lib/uml-bridge.js#L385) · [Production adapter](../../src/activity/semanticIntegration.ts#L205) |

### Regression 與瀏覽器驗收

- 在改 production code 前執行原有整合測試及新增的 28 項 regression。結果為 **78 通過、17 失敗**，三個 Issue 均有預期失敗。修正後同一套整合測試 **95／95**，包含 18 項 guard、6 項 context identity、4 項 occurrence binding 新測試。 [Vitest regression](../../tests/activity/semanticIntegration.test.js#L159)
- `python3 scripts/run_checks.py` 以 Node.js v20.19.5、npm 11.6.4、Python 3.13.5 執行，exit 0。TypeScript typecheck 與 production build 通過，Vitest **92 檔、1,163／1,163**。原有 1,135 項均通過。Vite 仍顯示既有的 500 kB chunk 警告。
- 重跑全部 **30 個有效範例 × 2 種 layout**。Smart 與 Structured 各為 3 semantic、27 legacy，合計 6 semantic、54 legacy，60 次生成、editor model 比對與 SVG 比對全部通過。
- Chrome CDP 原有 6 組驗收與新增 3 組均通過，期間沒有 browser runtime exception。PA dialog 以 guard-only context 生成後，重排 keys 保留 process 與 graph identities，本地新增 note 轉為 stale 後重試則遭拒。PA dialog 的 guard + note 案例同時確認畫布文字、下載的 `linear-guard-note.json` 中的 control edge 及 note target，以及 `linear-guard-note.svg` 中唯一的 `[pending]` 與 note 文字。歧義的 repeated note attachment 保留相同畫布。 [Chrome CDP 驗收](../../tests/browser/activity-semantic-integration.cjs#L191)

**限制**　Compatibility path 保留現有 layout-only IDs，顯式 node ID reference 依賴當次生成；正式跨匯入 occurrence 對照仍需共享契約。缺少唯一 incoming control edge 時會診斷；同一 edge 的既有 PA 顯式 guard 依舊優先。本次未進入 Phase 2B，GUI write-back、semantic project persistence 與 Fresh Projection UI 仍待後續階段。

## Git 工作樹

HEAD `c5054fb`，分支 `ghip/complete-activity-diagram`。供人工 Code Review。

```text
 public/activity-lib/editor.js      | 69 ++++++++++++++++++++++++++++++--------
 public/activity-lib/pad/builder.js | 46 +++++++++++++++++++++----
 public/activity-lib/uml-bridge.js  |  1 +
 src/App.tsx                        |  8 +++--
 src/activity/loadActivityEngine.ts | 11 +++++-
 src/activity/semanticImport.ts     |  1 -
 src/activity/semanticProjection.ts |  6 ++--
 src/conversion/convertDiagram.ts   |  3 ++
 src/conversion/preview.ts          |  5 ++-
 src/ui/ActivityWorkspace.tsx       | 34 ++++++++++++-------
 src/ui/ProcessInspector.tsx        | 24 ++++++++++---
 11 files changed, 164 insertions(+), 44 deletions(-)
```

```text
 M public/activity-lib/editor.js
 M public/activity-lib/pad/builder.js
 M public/activity-lib/uml-bridge.js
 M src/App.tsx
 M src/activity/loadActivityEngine.ts
 M src/activity/semanticImport.ts
 M src/activity/semanticProjection.ts
 M src/conversion/convertDiagram.ts
 M src/conversion/preview.ts
 M src/ui/ActivityWorkspace.tsx
 M src/ui/ProcessInspector.tsx
?? docs/ghip/phase-2a-verification.md
?? src/activity/semanticIntegration.ts
?? tests/activity/semanticIntegration.test.js
?? tests/browser/activity-semantic-integration.cjs
```
