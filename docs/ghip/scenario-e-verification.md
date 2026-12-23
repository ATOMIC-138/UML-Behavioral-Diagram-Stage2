# Scenario E 分區活動驗證

起點為共享分支 3a55fa2。先重跑 scripts/run_checks.py、Chrome 和 ghipScenarios.test.js 的 E 案。舊測試可從 Partition dimensions with notinlane 產生組合泳道及重排，排除仍依賴 PA 字串，不能證明重建後仍保有分區關係。7.5 的共用記錄仍缺每個輸入及輸出集合的穩定 ID、方向、pin 對應與元素型別 ID，維持部分完成。

| 檢查 | A–D 基線 | E |
| --- | --- | --- |
| TypeScript 與建置 | 通過 | 通過，Vite 提醒部分區塊超過 500 kB |
| Vitest 檔案／測試／失敗 | 100／1301／0 | 101／1330／0 |
| Chrome PASS／版面執行 | 22／60 | 23／60 |
| 每種版面的 semantic／branches／partitions／data／legacy | 3／8／0／1／18 | 3／8／7／1／11 |

## 重跑方式

在專案根目錄使用 PowerShell。測試機以內建 Python 3 執行同一支腳本。開發伺服器持續執行，最後兩行在另一個終端執行。

~~~powershell
npm.cmd ci
py -3 scripts/run_checks.py
npm.cmd test -- tests/activity/ghipScenarios.test.js -t E
npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort
$env:CHROME_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser/activity-semantic-integration.cjs
~~~

## 操作及證據

1. 開啟 Block Definition Diagram → Open Library BDD → Load Station example。切換 Activity Diagram，從 PA 選 Object partitions。R1、R2 由 receiverRoleId 解析。點泳道標題將 R1 改成 sensorLeft，復原、重做並重建，見[物件 SVG](scenario-e/e-objects-fresh.svg)。
2. 選 Partitioned activity。對照[實際輸入](scenario-e/accepted-input.json)、[原圖](scenario-e/e-before.png)與[編輯前資料](scenario-e/e-before.json)。報價、核款、出貨依序位於 Sales × Taipei、Finance × Taipei、Logistics × Kaohsiung。核款禁入 Sales。Company 與 Finance → R1 是 [AD 端範例對照](../../src/activity/partitionExample.ts)，使用 [Station V2](../../fixtures/integration/station.json)，不另訂 PA 語法。
3. 選 Finance，向左移並更名 Billing。將結構零件改為 orderSensor，改派 R2，復原、重做再復原。核款新增不影響圖形的 Logistics 排除，再指派 Sales，確認拒絕矛盾且未破壞模型。將報價位置改至 Kaohsiung，Billing 調寬至 310，在欄內拖動核款，下載[編輯後資料](scenario-e/e-after.json)。
4. Save to Browser，換圖再開啟。Save Project 後銷毀原 Chrome context，於獨立 context 開專案。檢查 sharedLibraries.structure 中 R1 更新且 R2 未變。分別執行 Smart 和 Structured Fresh Projection。四份 activityPartitions 與編輯後完全相等，流程 ID 不變，付款仍在 d1-p2、d2-p1，排除 d1-p1、d1-p3。見[比較記錄](scenario-e/comparison.json)及[無版面模型](scenario-e/model-only.json)。後者為獨立語意區塊，測試用於投影，完整檔案請用編輯後 JSON。
5. 再改 Location 為 Site，儲存並於另一工作階段重開。下載 JSON，分別用 Open JSON 與 Smart Open 讀回。建立 Partition view，草稿改為 DraftSite，切換檢視確認仍為 Site，返回草稿確認 DraftSite。
6. 比對 [Smart 截圖](scenario-e/e-smart.png)與 [SVG](scenario-e/e-smart.svg)、[Structured 截圖](scenario-e/e-structured.png)與 [SVG](scenario-e/e-structured.svg)。父標題橫跨三欄，配置文字完整，跨列箭頭避開列標題。早期截字與線段穿過標題已調整最小欄寬及文字位置。截圖底部有即時通知，SVG 不含通知。

## 測試範圍

[29 項分區測試](../../tests/activity/semanticPartitions.test.js)包含 7 個範例的雙版面、階層與循環、同名 ID、多重指定、跨欄移動、孤立參照防護、長標題、型別 pin 和物件流。另見 [Chrome 模組](../../tests/browser/activity-scenario-e.cjs)及[整合入口](../../tests/browser/activity-semantic-integration.cjs)。A 的中斷出口、B 的巢狀處理、C 的分支匯合、D 的共用緩衝與跨界集合均重跑通過。未觀察到未捕捉的瀏覽器例外。

分區支援一至兩軸，同軸多重指定顯示一個主格，其餘從 Inspector 查閱。超長標題見 SVG title。無 receiverRoleId 的舊文字泳道無法證明結構綁定。離線 JSON 只保有目標快照，正式改名請載入對應結構庫。含迴圈、區域或更多維度的混合圖仍需個別驗證。legacy 僅驗證相容生成及下載，未計為語意重建。

## 30 組輸入的 60 次執行

每格列出實際路徑，均成功生成並下載 JSON 和 SVG。

| # | PA 範例 | Smart | Structured |
| --- | --- | --- | --- |
| 1 | T1 Basic sequential flow | semantic ✓ | semantic ✓ |
| 2 | Sequence continuing into the enclosing process (C) | semantic ✓ | semantic ✓ |
| 3 | T2 Alternative branches | branches ✓ | branches ✓ |
| 4 | T3 Guarded alternative | branches ✓ | branches ✓ |
| 5 | Loop with bounds and guard | legacy ✓ | legacy ✓ |
| 6 | Decision with an empty branch | branches ✓ | branches ✓ |
| 7 | T4 Parallel execution | branches ✓ | branches ✓ |
| 8 | T5 Fork and join (3 branches) | branches ✓ | branches ✓ |
| 9 | T6 Conditional join | branches ✓ | branches ✓ |
| 10 | T13 Nested expressions | branches ✓ | branches ✓ |
| 11 | Flow final vs activity final | branches ✓ | branches ✓ |
| 12 | T7 Swimlanes | partitions ✓ | partitions ✓ |
| 13 | Lanes with decision and parallel work | partitions ✓ | partitions ✓ |
| 14 | Nested partitions (named group) | partitions ✓ | partitions ✓ |
| 15 | Object partitions: swimlanes[object] | partitions ✓ | partitions ✓ |
| 16 | notinlane restriction | partitions ✓ | partitions ✓ |
| 17 | Partition dimensions (Role × Phase) | partitions ✓ | partitions ✓ |
| 18 | Partition dimensions with notinlane | partitions ✓ | partitions ✓ |
| 19 | Object node between pins | legacy ✓ | legacy ✓ |
| 20 | Several pins and object flows | legacy ✓ | legacy ✓ |
| 21 | Data store and central buffer | data ✓ | data ✓ |
| 22 | T11 Process reference | legacy ✓ | legacy ✓ |
| 23 | Accept, send, call, time event | legacy ✓ | legacy ✓ |
| 24 | T9 Accept event | legacy ✓ | legacy ✓ |
| 25 | T8 Interruptible region | legacy ✓ | legacy ✓ |
| 26 | T10 Exception handling | legacy ✓ | legacy ✓ |
| 27 | Exception handlers (two exceptions) | legacy ✓ | legacy ✓ |
| 28 | T12 Activity final attribute | semantic ✓ | semantic ✓ |
| 29 | Interrupt around a loop | legacy ✓ | legacy ✓ |
| 30 | Notes attached to actions | legacy ✓ | legacy ✓ |
