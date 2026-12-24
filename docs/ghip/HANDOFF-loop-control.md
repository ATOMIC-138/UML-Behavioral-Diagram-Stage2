# 5.14 Loop control flow 驗收

老師 TaskActivityDiagram--GHIP.docx 的 Required result

> Retain the test, loop back, exit, guard and optional bounds. Edit the loop as a unit. See page 5 for a structured Loop Node.

原 PARTIAL。舊圖形能畫迴圈，缺語意重建與整體編輯。現在 builder 在排版前記錄 Decision、回接 Merge、body 與 exit 操作數和成員。從 Edge ID 驗證測試、回邊、[else] 出口與選填界限。拓撲不得透過一般分支交換更改。測試覆蓋巢狀迴圈、局部終止、無界限、只有最大值、上下限、清除及錯誤拒絕。

生成 `(loop(1,3)[retry]: i3 . C) >> ((i1 . C) alt [yes, else] C) >> i2 . ©`。選進入迴圈本體的連線，在「迴圈條件與界限」輸入 `[again] {min = 2, max = 5}`，一次變更條件及上下限。只輸入條件可清除界限。實測拒絕下限 7、上限 1，Undo 復原整筆合法變更。檢視 %TEMP%/ghip-activity-browser-Cg03bm 兩版畫面，確認回邊、出口、條件與限制均可辨認。

建議獨立分支 VERIFIED。此處為控制流程迴圈。7.2 的 setup、變數及前後測結構另列需求。含 interrupt 的混合區域仍由 Legacy 處理，未列入語意驗收。界限依目前 AD 入口採有限非負整數。整合時注意 Inspector 與 Julie 邊線標註的欄位保存。

修改 public/activity-lib/editor.js、pad/builder.js、uml-bridge.js、src/activity/semanticBranches.ts。新增 src/activity/semanticLoop.ts、tests/activity/loopControl.test.js 與本報告。更新 tests/activity 下 semanticBranches、semanticGuiEditing、semanticIntegration 測試及 tests/browser 下 activity-decision-continuation、activity-semantic-integration。一般迴圈範例升為 branches，改以中斷區域迴圈保留 Legacy 拒絕測試。每版 9 個 branches、10 個 Legacy，全部 30 例保留。

## 工作樹及驗收方式

`ghip/strict-sequence`，`C:\Users\ichit\Desktop\GHIP-Strict-Sequence`，基底 6c9a4a6。需要 B 的 Decision、Continuation、Parallel 與 Fork/Join 交易及雙版面重建，故選已發布的 decision-retargeting。共享 a18eff7 尚不含上述五項。未提交或推送新修改。與共享、Julie、C 的相依見 [整合計畫](Developer-B-integration-plan.md)。

```powershell
node_modules\.bin\vitest.cmd run tests/activity/strictSequence.test.js tests/activity/loopControl.test.js tests/activity/semanticIntegration.test.js tests/activity/semanticGuiEditing.test.js tests/activity/continuationBinding.test.js tests/activity/decisionBypass.test.js tests/activity/semanticBranches.test.js tests/activity/combinedJoinFork.test.js tests/activity/parallelBranches.test.js tests/activity/explicitFork.test.js
py -3 scripts/run_checks.py
# 另開終端執行 node_modules\.bin\vite.cmd --host 127.0.0.1 --port 5195 --strictPort
$env:CHROME_PATH='C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:GHIP_ACTIVITY_URL='http://127.0.0.1:5195/'
node tests/browser/activity-decision-continuation.cjs --strict
node tests/browser/activity-decision-continuation.cjs --bare
node tests/browser/activity-decision-continuation.cjs --loop
node tests/browser/activity-decision-continuation.cjs
node tests/browser/activity-parallel-branches.cjs
node tests/browser/activity-combined-join-fork.cjs
node tests/browser/activity-semantic-integration.cjs
git diff --check
```

- 基準 1,384/1,384，第一階段 1,389/1,389，加入迴圈後 1,396/1,396。補共用裸動作時曾有一項舊解析測試失敗，將轉換限制在投影入口後，全套 108 檔 1,400/1,400、tsc --noEmit 及 Vite 正式建置通過。Vite 有區塊超過 500 kB 提示。局部十檔 193/193，含 5.5 九項、5.14 七項。
- Chrome 專用三種參數及原 5.4/5.7 各 1/1，5.9 為 6/6，5.13 為 1/1。測試以真實 Inspector 編輯，逐次比較語意快照，涵蓋非法操作後 Undo/Redo、JSON、Smart Open、隔離瀏覽器專案重開、Browser Storage、Named Views 歷史隔離、Smart/Structured Fresh、SVG 與截圖。另以純語意 projection 不傳舊座標、路徑或快取重建。Legacy 僅計相容回歸。
- 共用 Chrome 首次驗迴圈時 Pin 面板按鈕未出現，原樣重跑通過，未弱化斷言。最終 24 組通過，含 A–E、5.10 及 30 例各 Smart、Structured 共 60/60。共用證據在 %TEMP%/ghip-activity-browser-CUv2rn。
- 最終本機日誌在 %TEMP% 下的 55verified.log 和 ghipB-*.log。證據目錄為暫存資料，未納入 Git。下一步先按整合計畫核對共同欄位和專用回歸，再決定正式狀態。
