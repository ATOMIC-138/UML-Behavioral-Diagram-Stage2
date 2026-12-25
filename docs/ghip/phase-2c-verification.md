# GHIP Phase 2C 驗證紀錄

基準 9db59e0cb7388e2a26df07bc69a75fdf514353cc。工作分支 ghip/phase-2c-semantic-persistence。持久化 f5150e9，編輯器整合 003ff28，測試 3ff3f2c。既有依賴已安裝，未修改套件或鎖定檔。

| 驗證 | 基準重跑 | Phase 2C |
| --- | --- | --- |
| py -3 scripts/run_checks.py | typecheck、93 檔 1178 項、build 通過 | typecheck、95 檔 1199 項、build 通過 |
| Chrome CDP 整合腳本 | 16 組 PASS | 17 組 PASS，未捕捉的 runtime exception 為 0 |
| Smart | 30/30，3 semantic、27 legacy | 30/30，3 semantic、27 legacy |
| Structured | 30/30，3 semantic、27 legacy | 30/30，3 semantic、27 legacy |
| 範例 JSON 與 SVG 下載 | 各 60 | 各 60。6 次 semantic 另驗證重開與 Fresh，54 次 legacy 未宣稱語意儲存 |

Vite 提示部分壓縮後區塊大於 500 kB，建置成功。啟動及完整重現步驟見[交接文件](HANDOFF-Phase2C.md)。

## 儲存與失敗處理

- 原來的 M.serialize 只輸出圖形，state.projection 在重開時消失。新 snapshotForSave 於快照加入 activitySemantic v1。原 activity-diagram-layout v2、瀏覽器儲存、Smart Open、專案與 Named Views 共用相同入口。舊版測試使用另存的無新欄位副本，驗證不會沿用前一份圖的語意。
- 被標為 stale 的模型保留最後語意及實際 layout，禁止 Fresh。缺少 activitySemantic 時按原方式處理。新格式驗證版本、文件欄位、重複 ID、已退役 ID、使用綁定、pin 所有者、邊端點和 guard 引用。同步圖在 prepare 前後核對投影。專案歷史版本亦走 prepareProjectSnapshot。
- 失敗案例包含破損的邊目標、使用 ID、重複記錄、版本、缺失定義、未知欄位和投影不一致。Chrome 上傳另存的無效檔後，原圖語意仍一致。Vitest 模擬投影引擎遺失全部元素，驗證原模型不變。Chrome 在 T8 嘗試 Fresh 時收到明示拒絕，畫布狀態不變。
- 載入新文件會清空 Undo/Redo。暫存工作仍可在原工作階段取回自己的歷史。新工作階段開啟舊 Named View 時不會取得最新文件的編輯歷史。

## 跨工作階段驗收

[Chrome 主腳本](../../tests/browser/activity-semantic-integration.cjs) 呼叫 [Phase 2C 流程](../../tests/browser/activity-semantic-persistence.cjs)。從 iNextDiagram . C 建立節點與 pin、建立及重接流、刪除和復原，修改標籤為 Issued、guard 為 approved、輸出為 invoice : Receipt，再建立及重接具名控制流 accepted，限制為 {limit}。檢查瀏覽器儲存還原，下載含 Linked flow 歷史視圖的 v2 專案。

關閉原分頁與預覽，建立隔離的 Chrome BrowserContext。經 Smart Open 上傳專案，比對原座標及語意，開啟已保存的舊視圖後再返回最新版本。兩種 Fresh 都要維持語意。修改標籤為 Reopened，執行 Undo、Redo 及再次下載。銷毀該 context，用另一個空白 context 經 Smart Open 重開第二次存檔，確認新編輯存在且無跨文件復原。Chrome 可能在銷毀私密 context 時移除下載，因此以已讀取的 JSON 建立獨立測試副本。另建立子活動、重新匯入及 Fresh，核對入口、父層及成員 ID。

## 重新投影及視覺驗證

[semanticPersistence.test.js](../../tests/activity/semanticPersistence.test.js) 的 16 項測試含兩次 iIssue 的不同使用 ID，只有第二次的輸出改名、改型並接上物件流。另存只含 activitySemantic 和 source 的副本，直接呼叫 readActivityPayload、freshActivity。無座標、路徑、畫布或歷史，兩種排版均可恢復指定綁定。保存後還可再編輯。測試另驗證 Flow Final、Activity Final 與 C 的終點角色。

[semanticSnapshot.cjs](../../tests/activity/semanticSnapshot.cjs) 按 ID 和物件鍵正規化，保留有意義的順序。SVG 比對文字、pin、邊種類、來源與目的 ID 及箭頭，忽略 layout 位置和自動產生的 marker 名稱。拒絕 NaN、Infinity。Chrome 取得 before-save.png、fresh-smart.png、fresh-structured.png，存於每次測試的暫存資料夾。人工檢視代表圖及 SVG 發現 Structured 原路徑從錯側穿過目標，實際 pin ID 正確。改為保留節點位置並用 M.resetEdge 依障礙物重算。重拍確認輸入箭頭回到左側。自動檢查節點框不重疊、路徑非零、不穿過圖形內部、箭頭存在、兩端落在指定 pin 範圍。

原手動圖可見邊名與 pin 標籤擁擠，密集圖仍可能出現文字靠近路徑或線段共用。未對所有 60 張做逐像素或全部文字碰撞檢查。中斷符號與例外路徑只驗證相容輸出，未驗收精確閃電交點。

## 60 次 Chrome 實測

✓ 表示生成、畫布節點與邊數核對、JSON 及 SVG 下載通過。Vitest 的 semanticIntegration.test.js 另有相同 60 組 prepare、序列化往返和既有投影比較。

| 序 | 有效範例 | Smart | Structured | 語意檢查 |
| --- | --- | --- | --- | --- |
| 1 | T1 Basic sequential flow | semantic ✓ | semantic ✓ | 兩次重開與 Fresh 通過 |
| 2 | Sequence continuing into the enclosing process (C) | semantic ✓ | semantic ✓ | 兩次重開與 Fresh 通過 |
| 3 | T2 Alternative branches | legacy ✓ | legacy ✓ | 僅圖形 |
| 4 | T3 Guarded alternative | legacy ✓ | legacy ✓ | 僅圖形 |
| 5 | Loop with bounds and guard | legacy ✓ | legacy ✓ | 僅圖形 |
| 6 | Decision with an empty branch | legacy ✓ | legacy ✓ | 僅圖形 |
| 7 | T4 Parallel execution | legacy ✓ | legacy ✓ | 僅圖形 |
| 8 | T5 Fork and join (3 branches) | legacy ✓ | legacy ✓ | 僅圖形 |
| 9 | T6 Conditional join | legacy ✓ | legacy ✓ | 僅圖形 |
| 10 | T13 Nested expressions | legacy ✓ | legacy ✓ | 僅圖形 |
| 11 | Flow final vs activity final | legacy ✓ | legacy ✓ | 僅圖形 |
| 12 | T7 Swimlanes | legacy ✓ | legacy ✓ | 僅圖形 |
| 13 | Lanes with decision and parallel work | legacy ✓ | legacy ✓ | 僅圖形 |
| 14 | Nested partitions (named group) | legacy ✓ | legacy ✓ | 僅圖形 |
| 15 | Object partitions: swimlanes[object] | legacy ✓ | legacy ✓ | 僅圖形 |
| 16 | notinlane restriction | legacy ✓ | legacy ✓ | 僅圖形 |
| 17 | Partition dimensions (Role × Phase) | legacy ✓ | legacy ✓ | 僅圖形 |
| 18 | Partition dimensions with notinlane | legacy ✓ | legacy ✓ | 僅圖形 |
| 19 | Object node between pins | legacy ✓ | legacy ✓ | 僅圖形 |
| 20 | Several pins and object flows | legacy ✓ | legacy ✓ | 僅圖形 |
| 21 | Data store and central buffer | legacy ✓ | legacy ✓ | 僅圖形 |
| 22 | T11 Process reference | legacy ✓ | legacy ✓ | 僅圖形 |
| 23 | Accept, send, call, time event | legacy ✓ | legacy ✓ | 僅圖形 |
| 24 | T9 Accept event | legacy ✓ | legacy ✓ | 僅圖形 |
| 25 | T8 Interruptible region | legacy ✓ | legacy ✓ | 僅圖形 |
| 26 | T10 Exception handling | legacy ✓ | legacy ✓ | 僅圖形 |
| 27 | Exception handlers (two exceptions) | legacy ✓ | legacy ✓ | 僅圖形 |
| 28 | T12 Activity final attribute | semantic ✓ | semantic ✓ | 兩次重開與 Fresh 通過 |
| 29 | Interrupt around a loop | legacy ✓ | legacy ✓ | 僅圖形 |
| 30 | Notes attached to actions | legacy ✓ | legacy ✓ | 僅圖形 |

## 作業驗收界線

[68 項矩陣](GHIP-requirement-matrix.md) 為 8 VERIFIED、43 PARTIAL、17 MISSING、0 IMPLEMENTED BUT UNVERIFIED、0 BLOCKED。[五組示範](GHIP-five-scenario-acceptance.md) 皆為 PARTIAL，ghipScenarios.test.js 通過 5 項子測試。此階段未改 parser，未實作正式 IUT、進階 PA 全語意、跨物件節點的物件流、區域觸發、擴展及配置分區。
