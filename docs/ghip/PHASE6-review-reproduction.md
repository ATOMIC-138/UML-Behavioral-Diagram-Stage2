# Phase 6A　重現與差異

驗收依據為 TaskActivityDiagram--GHIP.docx 第 4–9 節與示範 A–E。2026-12-25 的 UML-Software-Review.html 評的是 main (3).zip。此次另外抓取 ATOMIC-138 的 main，fetch 與 ls-remote 均得到 `000bda0de7dcbb8a97ea7b907eedb4038a06282d`。從這個提交另建工作樹，沒有以 #35 的舊分支代替。舊 ZIP 的結果只作歷史對照。

## 同一套 48 個檢查

[原有矩陣](../../tests/integration/revisedPaGeneration.test.ts) 複製 `fixtures/rs-order-conversion.smd.json` 的 meta.context，保留 participants、interactions，逐列替換 source。參照使用 `definitions: {Prepare: {kind: target, source: 'i1 . C'}}`。先呼叫 `checkProcessDocument(source, target, diagramCheckOptions(project))`，相容後才呼叫 `generateProcessDiagram(project, kind)`。目標依序為 SD / SMD / AD，kind 依序為 sequence / state-machine / activity。未提供舊圖。

三字碼同樣按 SD、SMD、AD 排列。G 表示檢查通過且有產物，F 表示通過後拋錯，R 表示檢查按相容表或分組規則拒絕。G 只證明生成。後三欄另用 [Phase 6 測試](../../tests/activity/phase6.test.js) 與 [Chrome](../../tests/browser/activity-phase6.cjs) 查 AD 語意。末欄為候選原生與預覽一致的路徑，每一個非 R 的 AD 都通過兩路 JSON 重開及 smart、structured Fresh。破折號表示該欄無獨立 GUI 投影測試。

|原始表達式|ZIP|main|候選|main 原生|main Inspector|候選 AD|
|---|---|---|---|---|---|---|
|`i1`|GGG|GGG|GGG|semantic|semantic|semantic|
|`i1 >> i2 >> i3`|GGG|GGG|GGG|semantic|semantic|semantic|
|`i1 . i2 . C`|GGG|GGG|GGG|semantic|semantic|semantic|
|`i1 alt[g1,g2] i2`|GGG|GGG|GGG|前綴錯誤|無投影|branches|
|`i1 alt[g1,g2] i2 alt[g3] i3`|FFF|GGG|GGG|branches|branches|branches|
|`i1 seq (i2 par i3)`|FRR|GRR|GRR|—|—|R|
|`(loop(2,4)[ok]: i1 . C)`|FRF|GRG|GRG|branches|branches|branches|
|`(opt[ok]: i1 . C)`|FRR|GRR|GRR|—|—|R|
|`(ignore[i1]: i2 . C)`|FRR|GRR|GRR|—|—|R|
|`(["Check"]: i1 . C)`|GGG|GGG|GGG|名稱錯誤|無投影|data|
|`([expansion[parallel]]: i1 . C)`|RRF|RRG|RRG|缺 Pin|無投影|data|
|`([interrupt[i2:i3 . C]]: i1 . C)`|RRF|RRG|RRG|legacy|legacy|handlers|
|`entry(i1 >> i2 : i3 . C)`|RFR|RGR|RGR|—|—|R|
|`pseudo(deepH:i1 . C)`|RGR|RGR|RGR|—|—|R|
|`ref Prepare`|FFF|GGG|GGG|data|data|data|
|`i1 alt i2 >> i3`|RRR|RRR|RRR|—|—|R|

歷史為 G16、F14、R18。main 與候選均為 G30、F0、R18，相容表內誤拒 0。AD 的十個 G 在 main 的共用輸出均無可供 restoreActivity 還原的投影記錄。即使部分拓撲正確，也未達獨立再生的驗收。候選 AD 正確生成 10，拒絕 6，已接受卻失敗 0，當次斷言發現語意錯誤 0。SD 與 SMD 僅依既有斷言查產物、三路分支、參照等，未全面驗證 GUI 或語意等價。

## 失敗證據

在 `1f736e9` 的測試提交執行 `npm test -- tests/activity/phase6.test.js`，20 項有 14 項失敗。共用 API 十項回讀均得不到記錄。原生投影六項可重建，另四項分別是二路 alt 的 `Expected '.' or 'strict' after the interaction`、Check 的 `is not part of activity diagrams`、parallel 的 `Missing typed expansion in pin`，以及 interrupt 僅 legacy。Chrome 的原生對話框在後續成功時還會留有上一次錯誤，因此用獨立 API 結果交叉判讀。Inspector 有三例只開出一般圖，另有一例 legacy。開檔競態另用 `--startup` 阻擋 editor.js，匯入歷史版本時出現 `The Activity editor is still loading or could not start.`。

|評審關切|main 或修正前|候選及證據|
|---|---|---|
|五個 F 與原生差異|上游已解共用拋錯，仍有上述記錄缺口|十例共用、原生與預覽一致，見[生成](PHASE6-generation-fixes.md)|
|語意修改與 stale|分支局部改名、具名來源重播有缺口|動作、guard 與手動路線分離，見[再生](PHASE6-fresh-projection.md)|
|同一程序被引用兩次|無呼叫端的 library-only 輸入報找不到 Prepare，舊快照可能沿用舊內容|以穩定 ID 重新解析與導覽兩處|
|特殊動作|可匯入與改 target，沒有建立及改綁面板|新增圖形綁定、驗方向、刪除、復原及重開|
|多維及巢狀泳道|屬驗證缺口，未重現資料流失|沿用既有模型，情境 E、lanes、partition-demo|
|Rate、物件流、Pin|直接輸入同一物件流時 name、constraint、guard 會遺失|離散及連續值、六種屬性、重接及 SVG 均有測試|
|Exception|原生簡單 handler 缺可重建記錄|改走 handlers，驗多 catch、型別、輸入 Pin 與改派|
|中斷邊|情境 A 已能指定，PA handler 無法換到另一現有出口|兩路都驗證，閃電隨選擇移動，無新增邊|
|無效輸入|混合運算顯示前綴語法錯誤，對話框可能殘留舊訊息|六例顯示原因，保留原圖與手動路線|
|開機、鍵盤|重現競態與單獨 iframe 缺主程式服務|等待掛載、失敗可重試，鍵盤 13/13|
|Named / Portable|原始資料等值錯誤在 main 未重現，首次 named 導航逾時，原樣重跑通過|不改 fixture、遷移或門檻，詳見[回歸](PHASE6-regression-report.md)|
