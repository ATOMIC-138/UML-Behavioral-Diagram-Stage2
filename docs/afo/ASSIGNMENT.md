# Generate and Edit Complete Sequence Diagrams

依老師 TaskSequenceDiagram--AFO.docx 整理。原檔僅供本機核對，不加入版本控制。以下列號與 [基準盤點](BASELINE_INVENTORY.md)、[驗收矩陣](ACCEPTANCE_MATRIX.md) 一致。組員依 [分工](WORK_ALLOCATION.md) 找到負責列，再讀 [共用契約](SHARED_CONTRACT.md)。

## 完成條件

從 Parser 已接受的 PA 方程式及關聯模型出發，在沒有預存配置時直接生成可讀且可立即編輯的 SD。使用者不需先做跨圖轉換或補畫元素。每一列都要驗證生成、直接建立與編輯、保存、重開及再生。已有功能也要通過新版文法回歸。只有繪圖或只有手動編輯的功能都需補齊另一條路徑。

Parser 組負責文法辨識與相容性診斷。AFO 負責 SD 模型、投影、配置、繪製、互動編輯、保存與再生，並與 IOD 組共用相同的 Inline SD 實作。排除跨圖轉換、模擬、軌跡檢查與時間驗證，但要保留後續所需的模型資訊。

## 功能與驗收要求（第 2–5 頁）

### 生命線與訊息

|列|功能|須可生成、編輯並再生的結果|
|---|---|---|
|1|Participant lifeline|每個參與者身分對應一條生命線，能新增、改名、重排與刪除。|
|2|Actor, boundary, control, entity, database|原生投影保留角色，沿用 actor 符號及各類 stereotype 標頭。|
|3|object : Type|實例與型別分欄保存，從結構綁定產生顯示名稱。|
|4|Synchronous call|實線配實心箭頭，可改兩端及操作。|
|5|Asynchronous call|實線配開放箭頭，保留操作 ID。|
|6|Asynchronous signal|即使與非同步呼叫外觀相同，仍保留獨立 signal ID 和 payload。|
|7|Reply / return|使用虛線，保存所回覆的呼叫與回傳值。|
|8|Self-message|兩端相同時畫回圈，保留底層呼叫或訊號種類。|
|9|Create / destroy|建立時生命線始於標頭，銷毀時止於 X，編輯後重算。|
|10|Found / lost|未知端保持缺省，實心圓畫在正確一端，不新增虛構參與者。|

### 組合片段與定序

|列|功能|須可生成、編輯並再生的結果|
|---|---|---|
|11|alt|每個分支保留自己的可選 guard，與訊息條件分開。|
|12|opt|保留條件及範圍，辨識帶延續分支的選擇結構。|
|13|par|即使標籤或參與者相同，平行分支仍各自獨立。|
|14|loop|繪出框與條件，可編輯內容及 guard。|
|15|Loop bounds|最小及最大次數分別存取、編輯，允許省略。|
|16|break|移動時保留條件和所在範圍。|
|17|critical|保留原區域與涵蓋的生命線。|
|18|strict|一致處理合法的 >>、.、strict 寫法，複合運算元和 ref 也要保持嚴格順序。|
|19|seq|任意合法運算元都可弱序組合，結尾無 strict 仍須保留弱序。|
|20|neg / assert|區分兩個運算子，保存所含互動及 assert 條件。|
|21|ignore / consider|保留運算子，可編輯互動 ID 清單，即使該互動未在內容中出現。|
|22|Guards, dividers and nesting|修改 guard、拖曳分隔線或調整巢狀框後維持歸屬，支援合法空分支及純 ref 分支。|
|23|Coregion|在單一生命線上顯示及編輯無序區段，保存涵蓋事件與表示法，即使語意來自 par。|

### 互動框、引用與事件

|列|功能|須可生成、編輯並再生的結果|
|---|---|---|
|24|sd Name frame|以互動名稱產生外框，改名不改 ID。|
|25|Formal parameters|可宣告及編輯名稱、方向、型別與回傳資訊。|
|26|Message labels and guards|訊息標籤、訊息條件及分支條件分開保存。|
|27|Signatures, arguments and results|沿用共用互動編輯器，從結構欄位投影操作、實參及結果綁定。|
|28|Interaction use (ref)|按順序生成 ref 框，可改指向的定義及標籤，改名不丟失目標。|
|29|ref inside an operand|保留父框、分支及相對於訊息和其他 ref 的位置。|
|30|Lifeline mappings, arguments and returns|各次使用分別保存生命線映射、形式參數對實參與結果目的地。|
|31|Expand, collapse and navigate|沿用階層工具連接定義，各視圖保留使用身分與綁定。|
|32|Send and receive occurrences|可分別選取及附著至實際存在的發送端與接收端。|
|33|Activation bars|由執行紀錄產生，可新增、調整長度與端點。|
|34|Nested or overlapping activations|沿用深度偏移，同線重疊或巢狀執行各自獨立。|
|35|Execution start and finish|起訖指向精確事件，跨列移動仍保留身分。僅在模型有依據時推導執行區間。|

### 進階表示法

|列|功能|須可生成、編輯並再生的結果|
|---|---|---|
|36|GeneralOrdering|以有方向的點線連接先後事件，兩端可重接並保留範圍，不新增訊息。|
|37|StateInvariant|將可編輯條件放在指定生命線位置，包含第一則訊息之前，與 SMD invariant、guard 區分。|
|38|Continuation|跨涵蓋的生命線繪出具名延續點，保存分支及配對關係。PA 的 C 與 © 為控制標記。|
|39|Formal and actual gates|沿用 gate 座標工具，連接互動、ref 或片段邊界上的訊息，適用時配對正式與實際 gate。|
|40|Time observation|命名觀察時刻，精確附著到發送或接收事件。|
|41|Time constraint|保存事件允許的時間或區間、運算式、單位與觀察引用。|
|42|Duration observation|命名經過時間，保存兩端事件及其次序。|
|43|Duration constraint|可繪製及編輯兩點間的限制，界限與單位須和實測期間區分。|
|44|General constraints|分開保存運算式、受限制的元素及顯示文字。|
|45|Explanatory notes|支援新增、改文字、移動、刪除，持久保存對正確元素的附著。|

## 模型與投影（第 6 頁）

- Process Library 提供結構、巢狀、運算元順序、片段屬性、互動定義及引用。Interaction 與 Condition Libraries 提供訊息種類、簽章及條件。Structure Library 提供參與者及型別。
- 依程序位置查 Interaction Usage Table（IUT）。同一定義的每次使用有獨立 ID、綁定、所屬分支與事件。插入其他訊息後，原有附著仍指向原事件。分支按順序保存訊息、片段、ref、註解等完整內容。
- 執行邊界、排序、gate、約束與附著使用穩定身分及範圍。圖上可選取並改接端點。刪除目標時明確修復或移除相依連結。
- 修改單次使用只影響該次，修改定義則反映至其使用。將語意編輯寫回共用模型，結構變更透過約定介面更新程序。再生須還原語意，無須重現原始空白。
- 預留標籤、guard、執行條、側註和巢狀框空間。拖曳、縮放框、重排及展開後重算附著點，盡量保留手動位置。移動標籤不可改變目標。

## 驗收與交付（第 7 頁）

依 [六項驗收案例與操作步驟](ACCEPTANCE_MATRIX.md#六項案例) 執行定序、分支條件、重複引用、穩定排序端點、同外觀的呼叫與訊號、密集互動。每案從有效 PA 與模型、無保存配置開始，檢查生成結構與畫面，編輯後保存、重開、再生，再手動建立等價元素，比對身分、屬性與關係。

交付整合後的投影及編輯器、模型與保存變更、新欄位和共用介面說明。逐列附生成、直接編輯、再生結果及測試或例子，明列限制。提交生成紀錄與保存資料的自動化測試、可重現輸入及六例現場示範，保留既有範例回歸。截圖只能證明外觀。

## 程式定位與回歸（第 8 頁）

以下路徑相對於 src/。老師的盤點來自舊 ZIP，當前能力須以原始碼、測試與執行中介面確認。

- sequence/pretty/parser.js、adapter.js 處理原生輸入。參考 conversion/sequenceDocument.ts、convertDiagram.ts 的共用映射。
- sequence/editor/ 下的 interactionModal.js、svgEditor.js、editorState.js 處理本機操作。ui/SequenceWorkspace.tsx、ui/InteractionEditor.tsx 與 shared/interaction/ 處理共用定義編輯。兩條路徑都要驗證。
- sequence/renderer/ 下的 umlPrimitives.js、sequenceSvgRenderer.js 處理圖元及選取。追查 sequence/layout/ 與 sequence/persistence/ 是否在配置、階層切換、保存及匯出時漏掉欄位。
- 以 prettyToRaw 和 computeInitialLayout 重跑 fragments.json、workflow.json、messages.json。舊版三例共涵蓋 12 種運算子，workflow 有 4 個 activation，messages 有 3 個 activation 與 2 個 note。另測弱序、嚴格順序、角色及分支內 ref，舊版限制不作為驗收目標。
