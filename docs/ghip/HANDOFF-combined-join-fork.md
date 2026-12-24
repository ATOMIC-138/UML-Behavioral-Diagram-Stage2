# 5.13 Combined Join / Fork 驗收與交接

倉庫 [zty0508/UML-Behavioral-Diagram-Stage2](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2.git)，分支 `ghip/combined-join-fork`，工作樹 `C:\Users\ichit\Desktop\GHIP-Combined-Join-Fork`。基準 `b5c622fbeb45da4112c66079b1054c93d134cd06`，包含 5.9 和 5.10。共同分支開工時為 `a18eff7`，本輪沒有合併、暫存、提交或推送 5.13。接手先看 `git status -sb -uall`、`git diff` 及新增檔。

## 候選稽核

以下 Required result 來自 TaskActivityDiagram--GHIP.docx，與共同分支矩陣一致。remaining-work-plan.md 未列出這三項的新負責人。未發布的分工仍需組員確認。

|需求|老師原文|現有實作、測試及選擇|
|---|---|---|
|5.11 Explicit join|Keep the specified incoming flows and shared join identity. Do not infer pairings just from drawing order.|已 VERIFIED。builder 從 fork 的繼續出口連到指定 join。branchGraph 按端點保存 incoming IDs，顯示長條，可改入邊名稱。semanticBranches.test.js 和 Chrome Scenario C 核對兩條具名入邊、局部終止、同一 Join ID、重開與雙版面。跨 PA 修訂比對屬額外工作。|
|5.12 Join specification|Preserve join[cond] and display {joinSpec = …}. Keep named incoming edges identifiable after edits.|已 VERIFIED。join[cond] 映射獨立 joinSpec，Inspector 可改、復原與重做。Scenario C 核對 SVG、具名入邊、跨工作階段及雙版面。長條件壓力測試可另補。|
|5.13 Combined join / fork|Allow one bar to show a join followed by a fork. Preserve the two roles, join condition and outgoing flow identities.|原 PARTIAL。已有獨立的 join、fork、連線與投影，但沒有共用橫條的關係、編輯及驗收。選擇此項，實作範圍中等，無需外部資料契約。|

## 操作與模型

以 PA 產生下例。選取帶有 ready 的 Join，將 Inspector 的 Join / Fork 改為「合併為單一橫條」，修改 joinSpec，再點出邊改名稱、限制或交換同一顯式 Fork 的目標。切回「分開顯示」可還原兩根長條與中間連線。

```text
fork(i1 . C, i2 . C, i3 . 0) >> join[ready] >> fork(i4 . C, i5 . C) >> join >> ([activityFinal]: i6 . 0)
```

- 沿用既有 PA，不新增語法。預設分開顯示。可直接在圖上選擇合法的 Join → Fork 組合，也支援兩個連續 par 形成的相鄰角色。
- Join 的選用欄位 `combinedForkId` 指到原 Fork。activityBranches.graph 保留兩個 node ID、中間 flow、joinSpec、具名入邊、出邊 ID、guards、constraints、operands 與終止節點。沒有把語意塞入文字標籤。既有未合併文件不需要遷移。
- Inspector 在副本上更新關係，經原交易及拓撲驗證後寫入歷史。僅顯示副本隱藏 Fork 和內部流，出邊改從共用條出發。SVG 在同一個群組標記 data-join-id 和 data-fork-id，保留可見連線的 data-edge。分開時沿用原始連線及路徑。
- 只接受至少兩入、兩出的相鄰角色，Join 唯一出口須連到 Fork 唯一入口。內部流帶名稱、guard 或 constraint 時不提供合併，以免隱藏資訊。不同區域或子活動成員範圍不能共用長條。不執行 token 或條件求值。

## 檔案

- 修改 public/activity-lib/editor.js、model.js、uml-bridge.js、pad/symbols.js 與 src/activity/semanticBranches.ts。
- 新增 src/activity/semanticCombined.ts、tests/activity/combinedJoinFork.test.js、tests/browser/activity-combined-join-fork.cjs 與本文件。

## 驗證

```powershell
npm.cmd test -- tests/activity/combinedJoinFork.test.js tests/activity/explicitFork.test.js tests/activity/parallelBranches.test.js tests/activity/semanticBranches.test.js
py -3 scripts/run_checks.py
npm.cmd run dev -- --host 127.0.0.1 --port 5191 --strictPort
# 另開 PowerShell
$env:GHIP_ACTIVITY_URL = 'http://127.0.0.1:5191/'
$env:CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node tests/browser/activity-semantic-integration.cjs
node tests/browser/activity-parallel-branches.cjs
node tests/browser/activity-combined-join-fork.cjs
```

**建議 5.13 由 PARTIAL 更新為 VERIFIED（獨立分支）**。本次結果如下。

- 聚焦測試 49/49，含 5.13 新增 10 項。完整測試 1,366/1,366、TypeScript 與正式建置通過。
- 共用 Chrome 24 組通過，含 A–E、5.10 與舊版案例。30 個範例各跑 Smart、Structured，合計 60/60。另跑 5.9 專用 Chrome 6/6。
- 5.13 專用 Chrome 1/1，涵蓋合併、拆分、修改條件、出邊改名、限制、換目標、無效選項拒絕及 Undo/Redo、JSON 匯出與開啟、Smart Open、專案保存與隔離重開、瀏覽器儲存、Named Views、雙版面 Fresh Projection、SVG 及出邊幾何。未捕捉例外為零。
- 本機暫存日誌位於 %TEMP% 下的 ghip513-{unit,checks,all,par,final}.log，最終專用測試輸出位於 %TEMP%/ghip-activity-browser-4UKxIc。

純模型測試以不含座標、手動路徑或快取的 BranchProjection 進行兩版重建，保留來源 PA、context 與已修改 graph。另測手動建立的 legacy 節點與連線讀寫。legacy 仍不提供純語意重建。實際 Chrome 以 PA 生成的節點在 Inspector 建立與拆分雙角色，沒有另加工具列圖元。Structured 截圖曾發現出邊貼著條形延伸，已修正顯示路徑並加入兩版幾何檢查。重畫延遲導致一次 Undo 檢查過早，改為等待畫布完成更新。

## 整合注意

本輪僅為獨立分支驗收。先核對 5.10、5.9 是否已納入，再整合 5.13。與共同分支的 7.5、9.9–9.11、C 動作可能在 editor.js、model.js、uml-bridge.js、pad/symbols.js 附近發生文字衝突。待 Julie 的權重、機率及註解公開後，應先釐清帶這些資料的內部流可否隱藏，再驗標籤、連線端點和保存。未改共享矩陣或工作計畫。下一項建議評估 5.7 Decision 的空分支改接，先與 Julie 核對 outgoing guard 與 probability 的身分保存。
