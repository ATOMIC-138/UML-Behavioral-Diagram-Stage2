# 驗收追蹤

每列均須符合 [作業要求](ASSIGNMENT.md) 的同列驗收條件。證據代碼見 [基準](BASELINE_INVENTORY.md)。P 表示尚待端到端驗收。案例為待執行的例子，契約測試只驗資料。

|列|功能|負責|生成|直接編輯|再生|例／相關測試|狀態|限制|
|---|---|---|---|---|---|---|---|---|
|1|Participant lifeline|A1|P|P|P|M / 5|PENDING|參與者 id 與 label 投影|
|2|Actor, boundary, control, entity, database|A1|P|P|P|M / 5|PENDING|Native 遺漏 role，Shared 讀取 role|
|3|object : Type|A1|P|P|P|M / 5|PENDING|未分開保留 instance 和 type|
|4|Synchronous call|A1|P|P|P|M / 5|PENDING|sync 映射 synchronous|
|5|Asynchronous call|A1|P|P|P|M / 5|PENDING|async 映射 asynchronous，操作身分待驗|
|6|Asynchronous signal|A1|P|P|P|M / 5|PENDING|signal 與 async 共用 type|
|7|Reply / return|A1|P|P|P|M / 5|PENDING|reply 無明確 call 關聯|
|8|Self-message|A1|P|P|P|M / 5|PENDING|同端點在繪製時推斷 self|
|9|Create / destroy|A1|P|P|P|M / 5|PENDING|create/delete 映射存在，重排後生命週期待驗|
|10|Found / lost|A1|P|P|P|M / 5|PENDING|空端以空字串表示|
|11|alt|A2|P|P|P|F / 2|PENDING|guards 來自 AST，案例 2 被拒|
|12|opt|A2|P|P|P|F / 1|PENDING|opt 路徑存在，scope 編輯待驗|
|13|par|A2|P|P|P|F / 1|PENDING|分支 messageIds 分開，重複名稱待驗|
|14|loop|A2|P|P|P|F / 1|PENDING|有 guard，迴圈條件重建待驗|
|15|Loop bounds|A3|P|P|P|F / 1|PENDING|bounds 轉成 headerNote|
|16|break|A2|P|P|P|F / 1|PENDING|frame 有 parentId，搬移後待驗|
|17|critical|A2|P|P|P|F / 1|PENDING|覆蓋範圍依訊息推斷|
|18|strict|A3|P|P|P|F / 1|PENDING|strict 或 strictDots 產生框，案例 4 被拒|
|19|seq|A3|P|P|P|F / 1|PENDING|WeakSequence 僅映射 interactions，案例 1 被拒|
|20|neg / assert|A2|P|P|P|F / 1|PENDING|保留 op，assert 條件待驗|
|21|ignore / consider|A2|P|P|P|F / 1|PENDING|filter 驗證 model.interactions|
|22|Guards, dividers and nesting|A3|P|P|P|F / 2|PENDING|messageIds 無完整順序|
|23|Coregion|A3|P|P|P|F / 1|PENDING|未見單線無序區段資料|
|24|sd Name frame|F1|P|P|P|D / 3|PENDING|來自 title，名稱編輯身分待驗|
|25|Formal parameters|F1|P|P|P|D / 3|PENDING|未見 SD 形式參數投影|
|26|Message labels and guards|F1|P|P|P|D / 3|PENDING|Pretty 遺漏獨立訊息 guard|
|27|Signatures, arguments and results|F1|P|P|P|D / 3|PENDING|共用 signature 可解析，Pretty 僅帶 label|
|28|Interaction use (ref)|F2|P|P|P|R / 3|PENDING|ref 有 targetDiagramId，id 依位置|
|29|ref inside an operand|F2|P|P|P|R / 3|PENDING|Pretty 有 parentOperandIndex，Shared 拒絕|
|30|Lifeline mappings, arguments and returns|F2|P|P|P|R / 3|PENDING|來源按名稱查詢 bindings，缺個別實參|
|31|Expand, collapse and navigate|F2|P|P|P|R / 3|PENDING|階層導航存在，獨立綁定待驗|
|32|Send and receive occurrences|F3|P|P|P|E / 4|PENDING|occ 前綴使用位置，缺獨立端點|
|33|Activation bars|F3|P|P|P|E / 6|PENDING|依數字 start/end 對應訊息|
|34|Nested or overlapping activations|F3|P|P|P|E / 6|PENDING|有 depth 轉 level，無獨立執行識別|
|35|Execution start and finish|F3|P|P|P|E / 6|PENDING|只有訊息 ID，未區分收發|
|36|GeneralOrdering|O1|P|P|P|N / 4|PENDING|缺可重接 before/after|
|37|StateInvariant|O3|P|P|P|N / 6|PENDING|缺生命線位置與獨立語意|
|38|Continuation|O3|P|P|P|N / 6|PENDING|缺 matching point，不能以 C 代替|
|39|Formal and actual gates|O1|P|P|P|N / 6|PENDING|只有 getGatePosition|
|40|Time observation|O2|P|P|P|N / 6|PENDING|未見命名觀察與事件關係|
|41|Time constraint|O2|P|P|P|N / 6|PENDING|未見事件界限與單位|
|42|Duration observation|O2|P|P|P|N / 6|PENDING|未見有序事件對|
|43|Duration constraint|O2|P|P|P|N / 6|PENDING|未見區間界限與重接|
|44|General constraints|O3|P|P|P|N / 6|PENDING|轉為大括號文字|
|45|Explanatory notes|O3|P|P|P|N / 6|PENDING|可移動，完整 CRUD 與附著待驗|

## 六項案例

每次用有效 PA 與關聯紀錄、清除該例保存的配置，在 Native 生成後比對結構及可讀性，操作生成元素，保存、重開、重新投影。另在編輯器直接建立等價物，核對身分、屬性、範圍與關係。記錄輸入、操作、實際與預期、測試位置及 SVG。保留舊範例。

1. i1 seq (i2 par i3) — The right operand is a complete parallel fragment. No extra strict boundary appears. Compare with (i1 seq i2) strict i3 and test the other strict spellings. 比對 >>、.、strict 的合法形式。
2. i1 alt[g1,g2] i2 alt[g3] i3 — Change only g3. Leave the first two guards and each message’s own condition intact. Repeat with an unguarded operand. 再測無 guard 分支。
3. ref Pay alt ref Pay — Bind each use to a different participant. Expand one, edit its bindings, collapse and reopen. Neither branch loses its reference or acquires the other’s bindings. 收合後保存並重新生成。
4. i1 >> i2 >> i1 — Attach GeneralOrdering from the send of i2 to the final receipt of i1. Insert a new first message. The link must retain the same two endpoints. 再重接兩端並跨保存重建核對。
5. Two identical open arrows — Use an asynchronous call and a signal with the same visible label. Reopen their property dialogs after regeneration and recover the two different kinds. 核對操作 ID、signal ID 與 payload。
6. Dense interaction — Combine a gate, nested executions, a timed interval, an invariant and a note. Reorder lifelines and expand a nested ref. Inspect both the editor and exported SVG. 重排與展開後重新計算所有附著，檢查遮擋。
