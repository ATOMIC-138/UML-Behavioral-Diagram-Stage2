# GHIP Phase 2B-1 GUI Semantic Property Editing

2026-12-23（Asia/Taipei） · `ghip/complete-activity-diagram` · 基準 `4d6fefc`。開始時工作樹乾淨，前階段基準為 1,163 項 Vitest 測試及 9 組 Chrome 驗收。沿用 [Phase 1B 交易 API](phase-1b-verification.md) 與 [Phase 2A production adapter](phase-2a-verification.md)。

## 檔案和責任

| 檔案 | 變更 |
|---|---|
| [semanticGuiEditing.ts](../../src/activity/semanticGuiEditing.ts) | 將 Inspector 操作轉為 Phase 1B commands，驗證原對應與候選圖形，從更新後的模型投影屬性。 |
| [semanticIntegration.ts](../../src/activity/semanticIntegration.ts)、[semanticProjection.ts](../../src/activity/semanticProjection.ts) | 接入明示兩端 pin 名稱的 direct object flow。原 context 由 adapter 解析一次；投影與後續屬性編輯使用 pin IDs。 |
| [editor.js](../../public/activity-lib/editor.js)、[model.js](../../public/activity-lib/model.js) | 接入既有 Inspector、shared dialog、commit、Undo/Redo；分開保存 guard 和 edge name。 |
| [loadActivityEngine.ts](../../src/activity/loadActivityEngine.ts)、[ActivityWorkspace.tsx](../../src/ui/ActivityWorkspace.tsx)、[useInteractionEditors.tsx](../../src/ui/useInteractionEditors.tsx) | 把 AD 專用 editing hook 傳到個別 classic editor，沿用既有 shared dialog 並提供當前語意定義的名稱。 |
| [semanticGuiEditing.test.js](../../tests/activity/semanticGuiEditing.test.js)、[activity-semantic-integration.cjs](../../tests/browser/activity-semantic-integration.cjs) | 測試 production adapter、實際 PAD bridge、editor model、路由端點、SVG，以及 application 內的語意編輯和歷史。 |

## 資料流與 stable IDs

1. 已同步的 Inspector 將目前選取的 node／edge／pin IDs 交給 `editActivityProperty`。Adapter 先驗證當前圖形和語意模型一致。
2. Adapter 解析目標 identity，呼叫 `applyActivityTransaction`，以 complete 模式驗證結果。使用現有 PrettyAD bridge 投影更新後的語意模型。
3. Adapter 把投影的屬性套到圖形副本。既有 `ActivityModel.updateNodeOnly` 處理尺寸與連線路由，圖形保留原有 layout、edge name 和 constraint。Editor 的 `prepareInput` 驗證候選圖形與 Hierarchy；adapter 再核對 IDs、端點、pins 和 guard。
4. 成功才由同一筆 commit 換入圖形和 projection，建立一筆歷史。命令、語意驗證、圖形驗證任一失敗，保留兩份原件、dirty／stale 與 undo／redo。輸入控件恢復當前已提交值並顯示診斷。值未改變時不建立歷史。

| Inspector 操作 | 身份與作用範圍 |
|---|---|
| 此 occurrence 的標籤 | 由 node ID 查出 usage ID，再提交 `set-occurrence-label`。使用「恢復共用名稱」清除 local override。 |
| Edit Interaction 的名稱 | Dialog 讀取目前 semantic definition 的名稱。只改名稱時以 interaction ID 提交 `rename-interaction`。同一定義下未 override 的 actions 更新，已有 local labels 保留。Shared dialog 的其他欄位／relink 繼續經原有 AD 操作，由候選圖形提交並標記 stale。 |
| 控制流 Guard | 使用 edge ID。不帶 condition 的 edge 在建立 guard 時新增 condition；單獨使用的 condition 保留 ID。改動共享 condition 的其中一條邊時，建立此 edge 專用 condition，其他 edges 保留舊 condition。清除只解除該 edge 的關聯。Inspector 會正規化外層方括號。 |
| Pin 名稱與型別 | 每個現有 pin 有以 pin ID 定位的兩個欄位。改名、改型保留 direction、side、role 等 editor 屬性，object flow 使用同一對 source／target pin IDs。既有批次 pin 結構工具仍可使用；同步文件中的附線 pin 若以批次工具移除，會提示先處理連線或用個別名稱欄位。 |
| Direct object flow 匯入 | 限線性 semantic projector 所支援的 action，用 `from`／`to` Interaction 名稱加明示 `fromPin`／`toPin`。每端須有唯一 occurrence 且方向相符的唯一 pin。找不到或歧義時回報診斷。省略 pin 名稱、使用 legacy node IDs 或包含中介 object node 的既有資料繼續走相容路徑。這些欄位沿用現有 AD context，未建立 IUT 契約。 |

## 歷史與同步狀態

- 現有每個編輯器的 150 筆歷史上限維持。快照同時保存圖形、projection 與 revision。Undo／Redo 反序列化同一筆快照，恢復 IDs、屬性、幾何及 stale 狀態。已儲存 revision 與文件名稱用來判斷 dirty，復原後另編輯會清除 redo。
- 幾何調整維持語意同步。受支援的屬性交易保持 `semantic synced`；若原本有 PA 來源，`sourceStale` 會標示其已無法表達目前結果。從同一來源沿用現有語意文件重畫會保留這個標示。沒有支援語意寫回的行為操作仍可使用，會標示 semantic stale，阻止用舊模型重新排版或用相同 PA 覆蓋圖形。
- 切換圖表分頁保留個別 workspace；生成另一份圖、開啟一般 layout JSON 或建立新圖會重新開始該文件的歷史。Named Views 的既有暫存工作區 checkpoint 在目前 session 內同時保存 projection；project 和 layout JSON 維持既有持久化契約。

## 驗證

```sh
npm test -- tests/activity/semanticGuiEditing.test.js tests/activity/semanticIntegration.test.js
python3 scripts/run_checks.py
npm run dev -- --host 127.0.0.1 --port 5187 --strictPort
node tests/browser/activity-semantic-integration.cjs
git diff --check
git diff --stat
git status --short --untracked-files=all
```

- 完整檢查以 Node.js v20.19.5、npm 11.6.4、Python 3.13.5 執行。TypeScript typecheck、production build 通過。Vitest **93 檔、1,174／1,174**，包含原有 1,163 項和新增 11 項。Vite 仍顯示既有 500 kB chunk 警告。
- 新測試用 production adapter、PrettyAD、ActivityModel 與 SVG renderer，涵蓋 local／shared labels、清除 override、guard 建立／更新／清除、共享 condition 隔離、edge name／constraint 保留、雙向 pin 修改、實體路由端點、歧義、交易與圖形驗證 rollback。Fresh projection 直接用改過的 semantic document 重建；測試確認原 IDs、bindings、條件、標籤和 SVG。
- 30 個有效範例以 Smart、Structured 各生成 30 次。兩種 layout 各 3 semantic、27 legacy，合計 6 semantic、54 legacy。60 次既有 editor model 和 SVG 對照都通過。新增的明示 direct pin flow 在兩種 layout 都使用 semantic 路徑。

### Chrome 驗收

原有 9 組驗收保留，以下 5 組追加至同一個 CDP script。最後連續兩次在隔離 Chrome profile 上執行均為 **14／14**，未收到 runtime exception。Script 輸出含 `semantic-guard-edited.svg`、`semantic-pins-edited.svg` 和其他下載證據的實際路徑。

| 情境 | 操作與證據 |
|---|---|
| A　Occurrence 與共用名稱 | 由 PA dialog 建立重複 `iCancel`，Inspector 編第二次。共享 dialog 改共用名稱、清除 local override，逐步 Undo／Redo。復原後另編輯並確認舊 redo 分支不再可用。 |
| B　Guard | 點選有 guard 的控制流，改成 `[ready]` 並匯出 SVG。Editor JSON 的 edge ID、端點與 condition ID 維持；Undo／Redo、清除及相同 PA 的重新生成都驗證目前值。 |
| C　Pins 與 object flow | 以明示 direct pin context 建圖，編輯兩端 pin 名稱和 input 型別。空白名稱失敗後檢查畫布、欄位以及下一步 Undo；JSON 比對 pin IDs，SVG 檢查名稱及型別。 |
| D　幾何與隔離 | 拖移節點、拖移 route 後 Undo／Redo，實際比對畫布位置與路徑。加入 note 後標記 stale，Undo／Redo 恢復對應同步狀態。阻止舊來源重建，以另一份 PA 成功換圖後無法復原到前一份圖。 |
| Legacy | 打開 T8 範例並使用原文字編輯，驗證 legacy 狀態與 clean／dirty 復原。 |

### 限制與 Phase 2B-2

本階段的 condition 副本策略以 edge-local Inspector 為準，保留解除綁定的 conditions。Edge name、constraint 與 pin layout 屬性仍由現有圖形文件持有；從純 semantic document 重新投影時，其輸出限語意 schema 表達的資料。Semantic 專案持久化、Fresh Projection UI、完整節點／連線結構交易以及進階 PA 構造仍待後續。Named Views 的 runtime checkpoint 延續既有機制，本次 Chrome 未操作 Named Views 的 park／resume。

Phase 2B-2 可沿用候選圖形驗證與合併歷史，在目前結構指令上接入新增、刪除及重接操作。先以穩定 IDs 和 guarded structural rollback 建立驗收，再擴展到更複雜的圖形結構。

## Git 工作樹

`git diff --check` 通過，HEAD 仍為 `4d6fefc`。變更保留於工作樹供人工 Review。

```text
 public/activity-lib/editor.js                   | 218 +++++++++++++++++-----
 public/activity-lib/model.js                    |   4 +-
 src/activity/loadActivityEngine.ts              |   2 +
 src/activity/semanticIntegration.ts             |  50 ++++-
 src/activity/semanticProjection.ts              |   4 +-
 src/ui/ActivityWorkspace.tsx                    |   6 +-
 src/ui/useInteractionEditors.tsx                |  32 +++-
 tests/browser/activity-semantic-integration.cjs | 236 +++++++++++++++++++++++-
 8 files changed, 480 insertions(+), 72 deletions(-)
```

```text
 M public/activity-lib/editor.js
 M public/activity-lib/model.js
 M src/activity/loadActivityEngine.ts
 M src/activity/semanticIntegration.ts
 M src/activity/semanticProjection.ts
 M src/ui/ActivityWorkspace.tsx
 M src/ui/useInteractionEditors.tsx
 M tests/browser/activity-semantic-integration.cjs
?? docs/ghip/phase-2b1-verification.md
?? src/activity/semanticGuiEditing.ts
?? tests/activity/semanticGuiEditing.test.js
```

## 94adb4b 後續修正與重測

Windows Chrome 情境 C 在未重選節點時重現 Ticket → Receipt → 批次新增後 JSON 回到 Ticket。connected 與 free 兩次個別改名也都留下舊的 ticket 與 unused。editor.js 的 refreshSemanticFields 僅更新 input，parsePins 又從舊 textarea 重建清單交給 setPins。現在以 pinLine 和上一次同步值判斷草稿，乾淨時原地更新，衝突時保留文字並拒絕套用。失敗時回填個別欄位。改名請使用個別欄位。

tests/browser/activity-semantic-integration.cjs 新增未重選、端點、草稿、失敗再提交與歷史檢查。Chrome 14 組通過。基準與修正後 py -3 scripts/run_checks.py 均通過 typecheck、93 檔 1174 測試及 build。smart、structured 各 3 semantic 和 27 legacy。此提交的結構修改仍會標示 stale。
