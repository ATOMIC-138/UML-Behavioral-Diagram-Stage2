# Assignment 4 GHIP 12 月 26 日複驗

教師評估的 f7482794675e 為 Partial。認可迴圈界限、展開區域、中斷、使用位置、分支、Pin 與物件流進展。主要缺口是 AD 弱序、部分結構修改會讓 PA 失效，以及任意編輯後的重生成缺乏證據。此判斷合理。以下只列實測範圍。

## Finding 4 與 5.6

原始 TaskActivityDiagram--GHIP 第 5 節要求使用提供的相依、保留 seq 和運算元邊界，不得額外加入全域屏障。解析與相容判斷由 Parser 組負責。Assignment 2 轉換範圍不能免除 Assignment 4 的需求。

共用 parseProcess 能保留巢狀 AST 及 span。processCompatibility 的 seq 只接受 SD。weakSequenceInspection 只讀取運算元，不能生成相依。互動的 from/to 與角色資料不足以判斷相依是整個 Action 還是特定 send/receive 事件。正式入口沒有經議定的 occurrence 相依對、方向與粒度。兩個教師案例均在原生與 Inspector 拒絕，既有圖形保持不變。5.6 維持阻擋，需 R 與 C 確認資料來源與識別、AD 專用檢查、儲存及更新規則。未變更 Assignment 2 或正式語法。

## Finding 5 語意比對

使用 Chrome 對 production preview 執行 [activity-phase6.cjs](../../tests/browser/activity-phase6.cjs) 的 --regeneration、--edit、--advanced、--decision、--upgraded、--references、--mixed 和無參數矩陣。另執行 [活動圖整合驗收](../../tests/browser/activity-semantic-integration.cjs)。--edit 使用可接收指標事件的 SVG 路徑，取代可能因重新繪製失效的 60% 座標。保留原時限、原手動折線及所有拒絕案例。

A 為更新後 PA 可單獨重建。B 為正式語意模型或 PA 加綁定資料可 Fresh，未證明 PA 文字單獨足夠。C 僅保證保存幾何。D 為不支援且有保護。E 為不應失效而失效。未提供操作的項目另列未驗，不強行歸類。

|操作|判定|修改、重開及重建證據|
|---|---|---|
|Activity Target|B|--regeneration 把 e2 的 n2 與 e1 的 n1 對調。重開後 Smart、Structured 都保留交換的目標、Guard、來源、ID 和 SVG。清空工作區只重送舊 PA 時恢復原目標|
|Action|B|--edit 把 n2 改為 Pack amended order。重開和 Fresh 後比對節點 ID、usageId、interaction、Pin、上下文及文字。未將 local label 視為共用 operation 改名|
|Guard|B|--edit 將 e2 的 [g2] 改為 [ready]。原 PA 仍為 g2，sourceStale 為真。Fresh 和 SVG 保留 ready|
|Pin|B|semantic-persistence 修改 invoice 與 Receipt，專案重開、雙版面重建比對完整 document 及 SVG|
|Object Flow|B|建立物件流並修改名稱、限制與所接 Pin。以 document、Pin ID、線端幾何及 SVG 複核。未涵蓋每種重接組合|
|Exception Handler|B|情境 B 把 PaymentError 改為 CardError，核對保護範圍、Typed Pin、事件、Undo/Redo、折疊與兩版面。另以 --mixed 複核專案重開|
|Decision Input|B|--decision 修改 classify(order) 與輸入綁定，重建後檢查控制邊目的地和 Guard|
|Loop Bound|B|--upgraded 改為 2..4，另設權重 3。新頁面還原與 Fresh 比對記錄及線段|
|增減合法分支|A|--regeneration 透過 PA 視窗依序輸入 2、3、2 支。每次儲存、重開、Fresh，再清空並只用保存的 PA 及原上下文重建。未證明直接拉線能反寫 PA|
|重接 Control Flow|B|--regeneration 改 i1→i2 為 i1→i3。重開及 Fresh 比對完整語意文件、端點與 stale|
|Shared Process Reference|B|--advanced 與 --references 修改共用 Prepare 內容，保存、重開、刷新同一引用的不同使用位置。依賴庫內定義|
|Activity Parameter|B|6.8 及 9.9 測試方向、型別、Streaming、重綁、歷史、專案及雙版面|
|獨立移動標籤|未驗|未找到可獨立拖曳 Guard 的控制項。自動避讓與修改文字不等同拖曳標籤|
|移動節點|C 幾何|--regeneration 拖動 n2，儲存還原位置，Fresh 捨棄位置，分支資料及來源狀態不變|
|手動折線|C 幾何|--edit 重開保留 manual，Fresh 去除手動幾何，保留編輯後的動作與 Guard|

不支援的結構編輯保留來源過期保護，拒絕無效輸入時保留原圖。未確認 E 類失效。不同情境的原生 JSON、Smart Open、專案及 Fresh 覆蓋程度各異，表中依實測列出。未宣稱任意編輯可逆寫 PA。端點按穩定 ID 比對，繪製陣列次序可因目標互換而不同。測試資料的參與者 OrderService、Billing、Warehouse 和互動端點在 Fresh 前後相同，未驗證所有外部多載操作。

## 需求複核

[既有 68 列及逐項責任](PHASE6-remaining-limitations.md) 經重新對照，各列關聯的測試檔在本次完整套件通過。維持 57 項既有範圍已驗證、10 項有限、1 項阻擋。此為覆蓋稽核，不代表教師給分。尤其 4.2、4.8 需正式參數及多載規則，7.3、7.5 需共用子句、元素型別與基數，8.2–8.6 需跨來源事件、範圍和例外分派，9.3 需完整動作與變數型別契約。

獨立工作樹 npm ci、typecheck、build、171 檔 2,193 項 Vitest 通過。A–E、60 組版面、130 項 Guard 定位、264 筆幾何、18 組混合投影、16 支相容性腳本分開核對。新增 Chrome 測試不列入 Vitest。
