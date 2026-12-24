# 5.9 Parallel Branches 驗收與交接

- 倉庫 [zty0508/UML-Behavioral-Diagram-Stage2](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2.git)，工作樹 `C:\Users\ichit\Desktop\GHIP-Parallel-Branches`，分支 `ghip/parallel-branches`。本輪 5.9 未暫存、未提交、未推送。
- 基準為已推送的 5.10 `469ba80c086c64845f7b4122217b03bc2d41bde8`。開工時整合分支為 `521d5f3`，包含 C 的動作編輯。本分支沒有合入該項變更。未找到 remaining-work-plan.md。接手先看 `git status -sb -uall`、`git diff` 及下列新增檔。
- 老師 TaskActivityDiagram--GHIP.docx 與矩陣 5.9 的 Required result 相同。

> Generate the split and synchronization for par. Keep branch membership through edits.

**建議矩陣狀態為 VERIFIED（獨立分支）**。共享矩陣未修改。整合後仍需聯合回歸。

## 操作與語意

在 PA 產生器貼入 `((i1 . C) par (i2 . 0) par (i3 . C)) >> ([activityFinal]: i4 . 0)`。點分叉橫條，在 Inspector 的「平行分支」查看各分支 ID、成員及繼續／終止狀態。點分支按鈕選取入口，或直接點動作。在「與另一分支交換動作」選擇同組的另一個動作。選單附上 ID，可區分同名動作。可 Undo、Redo，再儲存專案並重新投影。

原有 PA builder 已產生 split，並在至少兩個出口繼續時產生同步 join。一條路徑繼續時直接延續。原有編輯器只允許文字及 alt／顯式 fork 入口交換。本輪沿用 activityBranches.graph，使用 par 的 head、tail、operand.id、members、entry、exits、entryEdgeId 與 exitIds。交換只改變動作所屬位置與相應端點，保留身分、分支拓撲、邊線文字及終止節點。Flow Final 不接回 join，Activity Final 保持原類型。顯式 fork 和條件 join 仍依原有語意。

交易在副本上檢查動作、直接所屬群組、分支、成員一對一關係及整體拓撲，再透過既有預覽和階層驗證提交。重新開啟時以原始 PA 及 context 驗證已存模型，排版前將成員對應套到佈局樹與連線。沒有依賴舊畫布座標、顯示標籤或手動路由。純模型測試只保留序列化後的 BranchProjection，含語意來源 PA、context 和已編輯 graph，移除繪圖資料。

## 修改範圍

|類別|檔案|
|---|---|
|修改|public/activity-lib/editor.js、public/activity-lib/uml-bridge.js、src/activity/semanticBranches.ts、src/activity/semanticIntegration.ts|
|新增|src/activity/semanticParallel.ts、tests/activity/parallelBranches.test.js、tests/activity/parallelSamples.cjs、tests/browser/activity-parallel-branches.cjs、本紀錄|

## 重現及驗收

在此工作樹啟動 `npm.cmd run dev -- --host 127.0.0.1 --port 5190 --strictPort`。另一個 PowerShell 執行下列命令。

```powershell
$env:GHIP_ACTIVITY_URL = 'http://127.0.0.1:5190/'
$env:CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
npm.cmd test -- tests/activity/parallelBranches.test.js tests/activity/explicitFork.test.js tests/activity/semanticBranches.test.js
py -3 scripts/run_checks.py
node tests/browser/activity-semantic-integration.cjs
node tests/browser/activity-parallel-branches.cjs
```

- 局部 39/39，含 5.9 新增 19 項、5.10 與既有分支 20 項。
- 完整測試 1,356/1,356、TypeScript、正式建置均通過。
- 共用 Chrome 24 組通過，含 A–E、5.10 及 30 個 PA 範例各跑 Smart、Structured，共 60 次。專用 Chrome 另通過 6/6。
- 本機 %TEMP% 下的 ghip59-unit.log、ghip59-checks.log、ghip59-all.log、ghip59-final-browser.log 供追查。專用 Chrome 暫存證據在 %TEMP%\\ghip-activity-browser-BPNyWT。

[六組 PA](../../tests/activity/parallelSamples.cjs) 含兩分支、三分支共用後續、局部終止、同名動作、含 guard 的 alt 接 par，以及無效交換搭配顯式 fork 和條件 join。每組均以 Chrome 操作分支選擇及交換，核對 Undo/Redo、儲存專案、隔離工作階段重開、雙版面 Fresh Projection、SVG 端點及去除版面後的 activityBranches 快照。三分支案例交換非入口動作。無效案例模擬失效選項，確認拒絕後原交易仍可復原。兩分支案例另測 JSON 開啟、Smart Open、瀏覽器儲存與還原、Named Views 切換與返回。抽查局部終止 Smart 和 guarded alt Structured 截圖。

## 限制與整合

- 可在既有 activityBranches 支援的 par 中交換兩個不同分支的直屬動作。每個分支的成員數固定，不新增或刪除 operand，不移動終止節點或整個巢狀控制結構。未擴展原本不走分支投影的泳道、帶 pin 或迴圈組合。沒有 token 模擬或條件求值。
- 整合時先確認是否已納入 5.10，避免重複套用。核對 editor.js 的 Inspector 及事件、uml-bridge.js 的來源轉換、semanticIntegration.ts 的介面，尤其是 Julie 的邊線屬性、C 的動作與 B 的其他分支。未驗證其他開發者未發布的欄位。
- 下一步由整合負責人在共同版本重跑 A–E、5.10、上述六組案例與完整回歸，再更新共享矩陣。
