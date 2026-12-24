# GHIP 整合後的 40 項待辦清單

依 [68 項需求矩陣](GHIP-requirement-matrix.md)整理，基準為 `ghip/complete-activity-diagram` 的 `dc5a978`。已驗證 28 項，以下列出部分完成的 29 項與尚未實作的 11 項。編號沿用原矩陣，方便查閱驗收標準。

## 建議順序

1. [6.4、6.5、6.7](object-store-verification.md) 已通過。[6.8 活動參數節點](parameters/README.md) 與 [6.14 自動與手動註解](notes/README.md) 已通過整份專案跨工作階段重開。
2. [9.4 邊權重](edge-weight/README.md) 已通過，接著開發 9.12 機率。
3. 正式資料到齊後，優先驗證 7.5、8.1～8.6，並回測已通過本機驗收的 7.13 外部配置。

## 按功能分類

### 第 4 節　動作與參數（8 項）

| 編號 | 功能 | 狀態 | 目前缺口 | 下一步 |
| --- | --- | --- | --- | --- |
| 4.2 | Call Behavior Action | 部分完成 | 有 ref、rake 與呼叫標籤，缺參數綁定。 | 加入參數與被呼叫行為的對照。 |
| 4.3 | Process reference | 部分完成 | 可保留 processId，未整合 GUI 導航與重綁。 | 接上 Process Library 選擇器。 |
| 4.4 | Send Signal Action | 部分完成 | 缺 signal、payload、target 的獨立記錄。 | 定義 signal reference 與 payload pins。 |
| 4.5 | Accept Event Action | 部分完成 | B 保存普通事件及處理範圍。 | 補正式使用位置及一般 Accept 編輯。 |
| 4.6 | Accept Time Event Action | 部分完成 | 只有圖形及文字，沒有相對或絕對觸發欄位。 | 加入時間運算式及模式。 |
| 4.7 | Raise Exception Action | 部分完成 | 例外名稱及 handler pin 有圖形資料，缺 raise 值綁定。 | 連結 exception type 與 value pin。 |
| 4.8 | Operation call | 部分完成 | 共用操作資訊尚未成為 AD operation reference。 | 分離 operation 與 behavior 的 ID。 |
| 4.9 | Action labels and parameters | 部分完成 | 共用名稱與個別標籤可分開，缺 argument、result 綁定。 | 連接參數至共用 Inspector。 |

### 第 5 節　控制流程（9 項）

| 編號 | 功能 | 狀態 | 目前缺口 | 下一步 |
| --- | --- | --- | --- | --- |
| 5.1 | Initial node | 部分完成 | 基本入口及子活動成員可保留，未驗證嵌套入口完整生成。 | 加入多層入口 fresh 驗收。 |
| 5.4 | Continuation | 部分完成 | 支援簡單 C，未驗證所有複合 continuation 及 ©。 | 保存 enclosing continuation 的參照。 |
| 5.5 | Strict sequence | 部分完成 | 線性圖可重建，未保存全部 strict 運算與複合邊界。 | 保留原運算子與 operand ID。 |
| 5.6 | Weak sequence | 尚未實作 | 共用符號不足以表示弱序依賴。 | 與 parser 組確認 seq 的依賴輸入。 |
| 5.7 | Decision | 部分完成 | Guard 與 operand 入邊已連結，含空分支往返。 | 補空分支改接及混合區域。 |
| 5.9 | Parallel branches | 部分完成 | par 成員與同步節點可重新生成。 | 補平行分支成員編輯。 |
| 5.10 | Explicit fork | 部分完成 | fork 與 par 分別保存指定目標及成員。 | 補 Fork 目標編輯。 |
| 5.13 | Combined join / fork | 部分完成 | 沒有同一 bar 的兩種角色紀錄。 | 定義雙角色、條件與出口 ID。 |
| 5.14 | Loop control flow | 部分完成 | 迴路可畫，無完整單元交易。 | 保存測試、回邊、退出與 bounds。 |

### 第 6 節　物件流、活動參數與註解（2 項）

| 編號 | 功能 | 狀態 | 目前缺口 | 下一步 |
| --- | --- | --- | --- | --- |
| 6.8 | Activity Parameter Node | 部分完成 | 本機宣告可重綁、改名、重開專案與重建。 | 接正式活動宣告。 |
| 6.13 | Edge constraint | 部分完成 | dispatch、[ready]、{batch} 分欄重建。loop bounds 未語意化。 | 加入 bounds 的型別與標籤。 |

### 第 7 節　結構節點與展開區域（4 項）

| 編號 | 功能 | 狀態 | 目前缺口 | 下一步 |
| --- | --- | --- | --- | --- |
| 7.1 | Structured Activity Node | 部分完成 | 有區域框及階層，缺結構節點完整邊界語意。 | 保存巢狀區域、邊界 pin 和外部連結。 |
| 7.2 | Structured Loop Node | 部分完成 | 回邊未表示 setup、test、body 與 loop variables。 | 建立 Loop Node 子結構。 |
| 7.3 | Conditional Node | 部分完成 | 無獨立 clause、body 和結果綁定。 | 新增條件子句及輸出。 |
| 7.5 | Expansion Nodes | 部分完成 | 一進一出跨界四格符號、集合、元素型別與端點可重建。輸出集合仍用本機 ID。 | 接正式集合與元素型別 ID。 |

### 第 8 節　中斷與例外處理（6 項）

| 編號 | 功能 | 狀態 | 目前缺口 | 下一步 |
| --- | --- | --- | --- | --- |
| 8.1 | Interruptible region | 部分完成 | 已保存區域 ID、節點集合與區外處理節點，測試涵蓋兩次使用。 | 核對正式輸入與複雜排版的區域範圍。 |
| 8.2 | Event-triggered interrupt | 部分完成 | 已綁定本機使用位置、區域、出口及處理節點。PA 的 accept 仍由舊流程建立。 | 串接正式事件紀錄及重用 accept。 |
| 8.3 | Existing edge as interrupt | 部分完成 | GUI 重用既有控制流，兩條出口切換後 ID、端點與數量不變。觸發來源使用本機 usageId。 | 以正式 IUT 對照第二次使用及來源版本。 |
| 8.4 | Region-level indicator | 部分完成 | 指定本機條件後，閃電位於區域端點，無內部來源節點。 | 核對正式 Condition ID 及重複事件。 |
| 8.5 | Noninterrupting accept | 部分完成 | 普通接收保留 scope、控制流及處理端點。 | 補 GUI 重綁及正式事件對照。 |
| 8.6 | Exception handler | 部分完成 | 已保存受保護區域、例外邊與具型別的輸入 Pin。 | 確認共用型別 ID 與作用範圍編輯。 |

### 第 9 節　特殊動作與 SysML 流屬性（11 項）

| 編號 | 功能 | 狀態 | 目前缺口 | 下一步 |
| --- | --- | --- | --- | --- |
| 9.1 | Structural feature actions | 尚未實作 | 一般 action 無結構特徵操作欄位。 | 定義操作種類、feature、object 和 value。 |
| 9.2 | Link actions | 尚未實作 | 沒有 association end 綁定。 | 建立 link action 及兩端 ID。 |
| 9.3 | Other specialized actions | 部分完成 | 現有 action 種類未涵蓋物件、變數與值。 | 與 library 組列舉 kind 和 typed pin。 |
| 9.5 | Selection behavior | 尚未實作 | 無選擇行為 reference。 | 設定節點或物件流的選擇行為。 |
| 9.6 | Transformation behavior | 尚未實作 | 無轉換與前後型別。 | 保存 transformation ID 和型別。 |
| 9.7 | Decision input behavior | 尚未實作 | decision 計算與 guard 未區分。 | 定義 decision input behavior。 |
| 9.8 | Decision input flow | 尚未實作 | 缺專用輸入流角色。 | 重接時保留 decision input edge ID。 |
| 9.9 | Streaming parameters and pins | 尚未實作 | 方向與型別未表示 streaming。 | 新增參數及 pin streaming 旗標。 |
| 9.10 | Continuous rate | 尚未實作 | 無 continuous rate。 | 保存連續率與單位。 |
| 9.11 | Discrete rate | 尚未實作 | 無 discrete rate。 | 保存離散率與單位。 |
| 9.12 | Probability | 尚未實作 | 無機率欄位。 | 加入獨立於 guard 和 weight 的 probability。 |

## 6.8 活動參數節點驗收清單

先用同一個活動的一個輸入與一個輸出建立可重現範例，兩個參數使用同一型別及不同 ID。將使用者看得到的名稱與綁定分開保存。

1. 先確認活動宣告的來源及參數清單。記錄活動 ID、參數 ID、方向、型別 ID，以及節點與物件流端點的關係。共用範例尚未取得時，使用明確標記的本機測試資料。
2. 在活動外框畫出具型別的參數節點，讓使用者選擇已宣告的參數。檢查重綁、改名、缺少 ID、方向不相容和復原。不要用同名或相同型別猜測綁定。
3. 以 [semanticData.ts](../../src/activity/semanticData.ts) 的物件流為參考，區分活動外框與展開區域。先寫獨立測試，再接入 [semanticIntegration.ts](../../src/activity/semanticIntegration.ts)、[semanticPersistence.ts](../../src/activity/semanticPersistence.ts) 及 [editor.js](../../public/activity-lib/editor.js)。
4. 兩個同型別參數改名後，重開 JSON 和專案並分別執行 Smart、Structured Fresh Projection。核對方向、型別、參數 ID、連線端點與 SVG 中的邊界位置。另測模型供應的其他合法方向。

## 優先向跨組確認的資料

| 對象 | 請對方提供的最小案例 | 可驗證的行為 |
| --- | --- | --- |
| IUT、Process | 同一互動在同一流程出現兩次，含流程 ID、來源版本、兩個使用位置 ID、事件與出口對照 | 8.1～8.3 只中斷第二次，保留既有出口 |
| Process、Structure | 一筆展開區域的輸入和輸出，逐方向列出集合 ID、元素型別 ID、參數及 Pin ID | 7.5 重新投影後兩端仍指向正確集合。現行輸出集合使用本機 ID |
| Structure、BDD | 活動的正式參數宣告及結構零件改名前後的記錄，含擁有者、型別與配置來源 | 6.8 和 7.13 的外部資料可追溯。7.13 已通過 Station 驗收，不重複計入 40 項 |
| Condition、事件及型別 | 條件、事件、例外型別的穩定 ID，以及缺失與改名案例 | 8.4～8.6 不以顯示文字替代引用 |
| Parser | 一筆弱順序 seq 與一筆嚴格順序對照，附語法樹、運算元及依賴資訊 | 5.5、5.6 可重建不同的順序關係 |

## 每次整合後

用 `py -3 scripts/run_checks.py` 執行型別、測試與建置。依[交接手冊](HANDOFF-Scenarios-A-E.md)重跑 Chrome，核對既有 30 個範例的兩種排版、專案跨工作階段重開與 A～E 專項。基準為 105 個測試檔、1,356 項通過。新增功能應有新增案例。更新矩陣時逐列附上測試、操作步驟、編輯前後 JSON、重建圖與尚存限制。
