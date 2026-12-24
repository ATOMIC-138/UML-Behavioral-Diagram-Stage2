# 5.5 Strict Sequence 驗收

老師 TaskActivityDiagram--GHIP.docx 的 Required result

> Connect exits to entries for ., strict and >>. Support bare actions and compound operands from the revised parser.

開發前為 PARTIAL。舊版前綴轉換丟失 . 與 strict 的差異，分支範圍沒有來源操作數表。共享 processLanguage.ts 的 strict 節點有 children 及 operators，三種寫法同屬嚴格順序，與舊 standalone 解析器的前綴限制不同。

現在 AD 入口優先保持舊解析行為。解析失敗時僅對 checkProcessDocument 判定 AD 合法的嚴格序列轉換已支援的共享節點。未改共用解析器、AST 或 Process Library。線性路徑仍用原始 PA、sourceOffset 與 usageId 區分重複使用。複合分支另保存 strictSequences 來源快照，依原始位置和操作數索引識別，保存入口、出口、成員及銜接 Flow ID。重建時對照 PA，拒絕偽造來源。實際改接後目標及成員以 graph 為準。識別穩定範圍為同一份 PA，未保證改寫原始文字後 ID 不變。

在生成欄輸入 `(i1 alt [yes, else] i2) strict (i3 par i4) . i1 >> i5`，以 Inspector 編輯分支、標註並重新投影。複合測試包含繼續出口、局部終止、雙出口 Fork 接 Join、Merge、重複使用與 Activity Final。確認 Smart、Structured 所有銜接邊和純語意還原。檢視 %TEMP%/ghip-activity-browser-MwkLHV 及 ghip-activity-browser-jqaZBm 的代表畫面，同名動作仍獨立。建議獨立分支 VERIFIED。未擴大到外部 Process Library 定義、混合區域、任意語法或任意多入口接線。

修改 src/activity/processAlgebra.ts、semanticBranches.ts、semanticIntegration.ts、semanticPersistence.ts、public/activity-lib/pad/builder.js、uml-bridge.js、tests/browser/activity-decision-continuation.cjs。新增 tests/activity/strictSequence.test.js 與本報告。

## 5.6 Weak Sequence 仍為 MISSING

> When accepted for AD, use the supplied dependencies. Retain seq and its operand boundaries. Do not impose an extra global barrier.

docs/process-language-compatibility.md 限 seq 於 SD。AD standalone 回報 PARSE_UNSUPPORTED_WEAK_SEQUENCE，共用相容性檢查也不接受。現有 interactionId、usageId 和來源位置不足以決定哪些 occurrence 共用參與者或物件。待提供 AD 可接受的 weak operand 邊界、參與者與物件 ID 對應、必要的先後依賴，以及共享一位參與者和完全相互獨立兩種對照樣本。未把 seq 降為 strict 或 par。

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
