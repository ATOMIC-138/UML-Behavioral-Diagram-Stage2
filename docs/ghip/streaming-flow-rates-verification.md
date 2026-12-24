# GHIP 活動圖串流與速率驗收

倉庫 [zty0508/UML-Behavioral-Diagram-Stage2](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2.git)。工作樹 C:\Users\ichit\Desktop\GHIP-Streaming-Rates，分支 `ghip/streaming-and-flow-rates`。基準為 origin/ghip/complete-activity-diagram 的 `7b93cb1cb0518582600f1b4ebe40487259651543`。已確認 Scenario A–E 的分支均為祖先，包含 E 合併 dc5a978。檢查時 Julie 的遠端分支也在這個基準，無法看到她尚未發布的修改。已依使用者確認局部整合物件流速率。未變更 6.14、9.4、9.12、6.8 或共享矩陣、交接文件。基準沒有 remaining-work-plan.md。

## 建議矩陣

|項目|建議|可重現結果與界線|
|---|---|---|
|9.9 Streaming Parameters and Pins|PARTIAL|輸入、輸出、連線及未連線 pin 可獨立保存旗標。call 的 ProcessOrder 參數可由 context 生成並雙版重建。正式活動邊界參數仍依賴 6.8，尚未驗收其 GUI。|
|9.10 Continuous Rate|VERIFIED|現有 action/call pin 與物件流可保存 «continuous»、可選值及單位。已驗 GUI、重開、SVG 及純模型重建。|
|9.11 Discrete Rate|VERIFIED|相同適用範圍。已驗 «discrete»、四種切換、八種方向與旗標組合及無效檔回復。|
|6.8 Activity Parameter Node|MISSING|本次沒有新增節點或更動其歸屬。|

速率的驗收範圍依老師文件與現有可綁定的資料元素。沒有推定一般控制流、整個動作、例外處理器或將來的 6.8 節點具有速率。正式參數節點可沿用 FlowProperties、validFlow 與 flowProperties，另須由 6.8 提供 parameter ID、邊界位置與綁定。

## 操作與資料

1. 用 Smart Open 開啟 [可編輯範例](streaming-flow-rates/edited.json)。點 iWork，在 Inspector 選 item 的 Streaming。Off 與 On 獨立於方向，On 顯示 `{stream}`。同一個動作的 unused 不會跟著變更。改名用單一 pin 欄位。批次編輯按方向及名稱辨認既有 pin，已連線 pin 不允許在批次欄位改名。
2. 在 pin 或物件流選 Rate。可選 «continuous»、«discrete» 或 Unspecified。Value 和 Units 為可選字串，允許表達式，無數值範圍限制。兩種模式互換保留值與單位。切回 Unspecified 一併刪除三個速率欄位，可 Undo。模式不改 streaming、方向及端點。
3. 分別執行 Smart 與 Structured 的 Fresh Projection。比對下方圖檔與匯出結果。

以下為縮短 ID 的模型片段，第一行為原始 pin，第二行為編輯後 pin，第三行為另一個獨立綁定的物件流。

```json
{"id":"p","direction":"in","name":"ticket","type":"Ticket"}
{"id":"p","direction":"in","name":"item","type":"Crate","streaming":true,"rateKind":"discrete","rate":"n / Δt","units":"kg/s"}
{"id":"f","kind":"object","source":{"nodeId":"A","pinId":"q"},"target":{"nodeId":"B","pinId":"p"},"rateKind":"continuous","rate":"f(t)","units":"Hz"}
```

streaming 為可省略的 boolean。未提供時顯示 Off。rateKind 只接受 continuous 或 discrete，沒有模式時不接受孤立的 rate 或 units。舊檔毋須補值。針對 activitySemantic 使用既有 replace-pins 和新增 object-rate 交易，維持穩定 ID。activityData 和 activityPartitions 共用 dataGraph，pin 保留原屬性，物件流新增三個速率欄位。activityBranches 不接受帶 pin 的節點。activityHandlers 仍由來源重建，保留宣告的 pin 屬性，未開放來源鎖定的例外 pin 編輯。legacy 只驗圖形讀寫，沒有新增純模型投影。Expansion Region 的 stream 不變。

## 驗證

```powershell
py -3 scripts/run_checks.py
npm.cmd test -- tests/activity/semanticFlowRates.test.js
npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort
# 在另一個 PowerShell 視窗執行
$env:CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node tests/browser/activity-semantic-integration.cjs
node tests/browser/activity-flow-rates.cjs
$env:FLOW_MODE = 'continuous'
node tests/browser/activity-flow-rates.cjs
```

|階段|完整測試|型別及正式建置|共用 Chrome|30 範例 × 2|獨立 Chrome|
|---|---:|---|---:|---:|---|
|基準|1330|通過|23|60|未加入|
|9.9|1335|通過|23|60|Streaming 通過|
|9.10|1344|通過|23|60|Continuous 通過|
|9.11|1352|通過|23|60|Discrete 與混合模式通過|

加入兩項實際匯出純模型測試後，最終完整回歸 1,354 項通過，包含 24 項專用測試，型別與正式建置均通過。

9.9 的新測試找出白名單拒絕 streaming 的問題，修正後重跑。9.10 曾有一次 Chrome 輸入後欄位空白，重跑成功。最終獨立測試以 Chrome 的 Inspector input/change 事件設定速率，名稱與型別用 CDP 文字輸入。9.11 的共用 Chrome 第一次在 A 下載 JSON 逾時，建置後單獨重跑全數通過。未修改任何舊測試。Vite 仍有大於 500 kB 的分塊警告。

獨立測試核對 Undo/Redo、單一與批次編輯、JSON 匯出及 Open JSON、Smart Open、Save Project 後隔離工作階段重開、瀏覽器儲存與還原、Named Views 快照與返回、兩種 Fresh Projection、SVG 文字和未捕捉例外。無效 rateKind 匯入遭拒，原有變更仍可 Undo。共用 Chrome 涵蓋 A–E。60 次排版為既有範例回歸，沒有逐張人工檢視。

[純模型](streaming-flow-rates/model-only.json) 只取 activitySemantic.document，測試使用空 source 與 context，無座標、舊路徑或版面快取。它是測試輸入，Smart Open 請使用 edited.json。另有 activityData 的 deskFlow 測試，會移除手動路徑後比對限制、名稱、來源 pin 和速率。兩種版面的截圖已檢視，輸入與輸出標記和速率可辨識，沒有看到端點脫離。相同 side、offset 的標籤分列，pin 方框仍依原座標。密集路線、極長字串及多人新增標籤的碰撞仍須整合後檢查。

|Smart|Structured|
|---|---|
|[匯出 SVG](streaming-flow-rates/fresh-smart-svg.svg)|[匯出 SVG](streaming-flow-rates/fresh-structured-svg.svg)|
|![Smart](streaming-flow-rates/smart.png)|![Structured](streaming-flow-rates/structured.png)|

## 檔案與整合順序

- 新增 src/activity/semanticFlowRates.ts、tests/activity/semanticFlowRates.test.js、tests/browser/activity-flow-rates.cjs、本報告及 streaming-flow-rates/ 內上述六個證據檔。
- 修改 src/activity/ 下的 semanticDocument.ts、semanticEditing.ts、semanticData.ts、semanticIntegration.ts、semanticPersistence.ts、semanticProjection.ts，分別涵蓋欄位驗證、交易、圖資料、來源與預覽、讀檔、投影。
- 修改 public/activity-lib/ 下的 editor.js、uml-bridge.js、pad/builder.js、pad/symbols.js、pad/renderer.js、pad/geometry.js，負責 Inspector、格式轉換、宣告、pin 標記、邊線標籤與 SVG 邊界。
- 先與 Julie 核對 editor.js 的 renderProps 與 change、renderer.js 的 edgeLabels、geometry.js 的 bounds、semanticData.ts 的 dataGraph、semanticDocument.ts 的欄位白名單與 semanticProjection.ts 的 projectActivitySemantics。沿用各自欄位，避免單方覆蓋。未宣告的語意鍵仍受原有嚴格白名單約束，尚未發布的欄位無法實測。
- 再核對其他開發者的 pinFields、parsePins、cleanPin、來源參數契約及 6.8 歸屬。建議依序整合語意欄位、編輯交易、Inspector、SVG，再以同一物件流同時帶有多種標籤驗收。未經新授權不提交、不推送、不合併。
