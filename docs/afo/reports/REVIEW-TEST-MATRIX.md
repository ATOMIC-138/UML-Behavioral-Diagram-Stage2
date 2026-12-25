# AFO Review • 可重現驗收矩陣

## 限定修正的補充驗收

[extensionReferences.test.js](../../../tests/afo/integration/extensionReferences.test.js) 共 30 項。每次 build 均只給 PA 與模型資料。資料來源是 rs-order-conversion 的模型及正式格式 officialLibrary.js。

|範圍|驗證方式|結果|
|---|---|---|
|11 項合法 PA 及額外 operand ref|每項遍歷三種空集合的七個非空組合，比對訊息、框、引用與目錄鍵，共 84 組|PASS|
|同一組 12 個來源加非空記錄|stateInvariant 配空 usage 及 coregions，重開後核對記錄、訊息與適用的 region、ref|PASS|
|刪除最後 coregion|實際 setRegion 建立、生成、刪除、無 geometry 再生，核對 usageId|PASS|
|兩個 Wrap 引用 Prepare|獨立修改 binding、arguments 及 returns，收合第一支，重開並導覽兩層|PASS|
|正式 Process Library 重複使用|共享一個 Pay 定義，兩個 binding ID 和不同實參、回傳及參與者，重新生成再次核對，拒絕失效目標|PASS|
|失敗保護|缺少定義及子圖端點不完整均拒絕|PASS|
|複合記錄|operand ref、穩定 usage、coregion 及 GeneralOrdering 一起重開及再生|PASS|
|多條具名方程式|Start → Outer → Inner 只保留可達子定義|PASS|

原 commonReview.test.js 的 IUT、成對 gates、四種時間記錄及排序仍保留。第 11 列補充正式 guard 編輯證據見 tests/afo/integration/review.cjs。上表不取代 45 列中個別手動操作的 PENDING。

## Common Generator

[測試腳本](../../../scripts/review-afo.mjs) 在指定 checkout 的 Vite SSR 載入 source、processDocument、convertDiagram。只傳入 rs-order-conversion.smd.json 的 meta 資料及替換後 PA。#15、17 加入 definitions.Prepare = {kind: 'SD', source: 'i1 . C'}。每列先 checkProcessDocument，後 generateProcessDiagram，即使 checker 拒絕也呼叫 generator。無 saved geometry。

[H 中午近似](../../../fixtures/afo/review/history.json) • [L 開工時 bc359ba](../../../fixtures/afo/review/latest.json) • [N 官方 15:17 c224b35](../../../fixtures/afo/review/official-c224b35.json) • [F 修正後](../../../fixtures/afo/review/after.json)。檔案陣列索引為列號減一，含精確 PA、compatible、diagnostics、error 或完整 model。H/L 的 JSON 相同，不能據此推斷其他功能也相同。B 表示 built，F 表示 checker 接受但 generator 失敗，R 表示拒絕。C 欄在四版結果一致。P 為舊 converter 的 Revised process algebra check passed / preview converter does not support this syntax yet。U 為 SEMANTIC_UNDEFINED_REFERENCE。

|#|PA|C|H|L|N|F|語意檢查／失敗診斷|程式位置|
|---|---|---|---|---|---|---|---|---|
|1|i1|Y|B|B|B|B|OrderService → Billing，單訊息|S102|
|2|i1 >> i2 >> i3|Y|B|B|B|B|strict 三個 operand，依序 i1 i2 i3|S134|
|3|i1 . i2 . C|Y|B|B|B|B|strict 兩個訊息，C 無額外箭頭|S134|
|4|i1 alt[g1,g2] i2|Y|B|B|B|B|兩支 guard 分別為 g1、g2|S167|
|5|i1 alt[g1,g2] i2 alt[g3] i3|Y|F|F|B|B|P → alt 三支，g1 g2 g3|C93、T17|
|6|i1 seq (i2 par i3)|Y|F|F|B|B|P → seq 第二支指向 par，內有 i2、i3|C93、T17|
|7|(loop(2,4)[ok]: i1 . C)|Y|F|F|B|B|P → loopBounds 2..4，guard ok|C93、T17|
|8|(opt[ok]: i1 . C)|Y|F|F|B|B|P → opt 單支 i1，guard ok|C93、T17|
|9|(ignore[i1]: i2 . C)|Y|F|F|B|B|P → interactions=[i1]，唯一訊息 i2|C93、T17|
|10|(["Check"]: i1 . C)|Y|B|B|B|B|strict headerNote Check，i1|S165|
|11|([expansion[parallel]]: i1 . C)|N|R|R|R|R|第 3 欄 expansion 不適用 SD|C50|
|12|([interrupt[i2:i3 . C]]: i1 . C)|N|R|R|R|R|第 3 欄 interrupt 不適用 SD|C50|
|13|entry(i1 >> i2 : i3 . C)|N|R|R|R|R|第 1 欄 state entry|C50|
|14|pseudo(deepH:i1 . C)|N|R|R|R|R|第 1 欄 pseudo|C50|
|15|ref Prepare|Y|F|F|B|B|U → root ref，子定義含 i1|C64、S19|
|16|i1 alt i2 >> i3|N|R|R|R|R|第 11 欄 Mixed chain operators require parentheses|C50|
|17 補測|(ref Prepare) alt (i2 . C)|Y|F|F|F|B|L 報 U，N 在 S120 拒絕 ref → operand 0 的 ref 成員與子圖重開仍在|S115、T28|

S = src/conversion/sequenceDocument.ts，C = src/conversion/convertDiagram.ts，T = tests/afo/integration/commonReview.test.js。行號以修正版為準。H/L 原本拒絕 ref 的位置為 S117，N 為 S120。N 已生成 #5–9、15，#6 的 par 有 parentId，但尚缺 parentOperandIndex 和直接成員。修正版新增這兩者。T35 另用 officialLibrary.js 提供三個 site、四種時間記錄、兩個 gate、ordering 和 coregion，兩次從相同 context 獨立生成再重開，另測無效端點拒絕。T55 驗證只回寫第三個 guard，混入其他訊息修改則拒絕回寫。

## 六案例

|案例|本輪已測|未涵蓋|
|---|---|---|
|1 定序|T17、tests/sequence/afoProcess.test.js、group-a/sequencing/orderedBands.test.js，含 strict、點、>>|逐一手動畫等價圖 PENDING|
|2 分支|T17、T55、afo-modal-contract.mjs，含省略 guard 與獨立修改|任意巢狀 PA 回寫 PENDING|
|3 重複引用|group-f/hierarchy/uses.test.js 與 Group F 正式 Edge Case 3，獨立使用與 binding；另有 #17|任意跨庫重新綁定 PENDING|
|4 穩定事件|integration/crossGroup.test.js、libraryProjection.test.js 前插 site，T35 核對端點|完整拖拉重接後更新所有來源 PENDING|
|5 同外觀 async|tests/sequence/asyncKinds.test.js、tests/browser/afo-a.cjs，屬性、重開、SVG|所有 IUT 呼叫變體 PENDING|
|6 密集圖|integration/crossGroup.test.js 與 crossGroup.cjs，F3、O2、coregion、重開與匯出|所有展開及重排組合的遮擋檢查 PENDING|

## 45 列

下列索引對應本輪通過的 suite，標記代表執行範圍。沒有將 suite 成功推算為每列所有操作通過。G/E/R 分別是從 PA 生成、直接編輯、重開再生。每列只列明實際核對範圍，未列出的 G/E/R 與手動對照均為 PENDING。舊證據另見 AFO-Final-Acceptance.md。

- A = tests/sequence/groupAAcceptance、objectType、asyncKinds、replyUsage、coregion。P = tests/sequence/afoProcess、afoExistingContract、tests/afo/integration/baseline、commonReview 及 scripts/review-afo-verify.mjs。F1/F2/F3 = tests/afo/group-f 下 interaction、hierarchy、occurrences。O1/O2/O3 = tests/afo/group-o 下 ordering、timing、annotations。X = tests/afo/integration/crossGroup、libraryProjection。
- Edge A/F/O/X 分別對應 group-a、group-f、group-o、crossGroup 的 PNG 和 SVG。IUT、Inline 見 officialLibrary.png、inline.png。圖檔位於 fixtures/afo/review。Edge 欄只標示相關場景，不表示完整 CRUD。

|列|Inventory|本輪測試|Edge 場景|本輪核對內容與缺口|
|---|---|---|---|---|
|1|Participant lifeline|A|PENDING|角色與參與者 ID 保存。改名後同步所有來源待驗|
|2|Actor / boundary / control / entity / database|A|PENDING|五類角色與一般 lifeline 顯示，覆核 groupAAcceptance|
|3|object : Type|A|PENDING|objectType 的結構 ID 和型別名，跨庫改名待驗|
|4|Synchronous call|A|PENDING|同步箭頭與端點，任意換端後回寫待驗|
|5|Asynchronous call|A|A|operationRefId 與 arguments，和 signal 分開|
|6|Asynchronous signal|A|A|signalRefId 與 payload，和 call 分開|
|7|Reply / return|A|PENDING|replyUsage 以 replyToUsageId 定位重複呼叫|
|8|Self-message|A|PENDING|自呼叫 send／receive 位置不同，含 signal 和 return|
|9|Create / destroy|A|PENDING|messages 範例 create／destroy 與壽命邊界|
|10|Found / lost|A|PENDING|messages 範例外部端，手動畫等價圖待驗|
|11|alt|P|review.cjs|三個 guard 獨立。正式 UI 修改第三個後保存並由來源再生|
|12|opt|P|PENDING|單一 operand 的 ok 與 i1，UI 改 guard 待驗|
|13|par|P|PENDING|seq 第二支直接含 par，兩個 operand 各一訊息|
|14|loop|P|PENDING|loop 保留 ok 與迴圈內 i1|
|15|Loop bounds|P|PENDING|區分 max-only 與 min/max，拒絕最小值超過上限|
|16|break|P|PENDING|native.json 的 break 經重開再生，手動編輯待驗|
|17|critical|P|PENDING|native.json 的 critical 經重開再生，手動編輯待驗|
|18|strict|P|PENDING|三種 strict 拼法與重複 i1 的獨立成員|
|19|seq|P|PENDING|seq 與 par 邊界，orderedBands 檢查排列|
|20|neg / assert|P|PENDING|native.json 的 neg、assert 重開再生，手動編輯待驗|
|21|ignore / consider|P|PENDING|ignore 清單含未出現在 body 的 i1，consider 另由 fragments 測試|
|22|Guards / dividers / nesting|P|PENDING|guard 含分隔字元、空值、divider 與巢狀成員|
|23|Coregion|A X|A|同一 lifeline 兩個不同使用事件，UI 建立及重開|
|24|sd Name Frame|F1 X|F|F1 frame 的名稱保存及投影，另見 group-f/combined|
|25|Formal Parameters|F1 X|F|F1 型別與參數，跨 Process 定義變更待驗|
|26|Message Labels / Guards|F1 X|F|officialLibrary 的個別 guard 更新，不污染其他使用|
|27|Signatures / Arguments / Results|F1 X|F|官方 site 的 arguments 更新，所有回傳綁定待驗|
|28|Interaction Use|F2 P|F|兩個 Pay 共用定義，個別 ref ID 與展開狀態|
|29|Reference Inside Operand|F2 P|F|Prepare 在第一 operand，另測第二 par 分支與巢狀 Wrap|
|30|Mappings / Arguments / Returns|F2 P|F|獨立 participantBindings、arguments、returns 及拒絕無效綁定|
|31|Expand / Collapse / Navigate|F2 P|F|展開、收合、子視窗、外部上下文切換和重開|
|32|Send / Receive Occurrences|F3 X|X|同一訊息有 send 與 receive，前插後保留事件身分|
|33|Activation Bars|F3 X|F|執行區間在正式工作區建立和刪除|
|34|Nested / Overlapping Activations|F3 X|F|重疊區間與層級由 group-f/combined 和 crossGroup 核對|
|35|Execution Start / Finish|F3 X|F|開始與結束事件需解析，移除被引用事件應拒絕|
|36|GeneralOrdering|O1 X|PENDING|穩定 s2.send → s3.receive，失效 ID 拒絕|
|37|StateInvariant|O3 X|X|invariant 隨 lifeline 重排和事件移動重新定位|
|38|Continuation|O3 X|PENDING|配對 continuation 所屬範圍、解配與刪除|
|39|Formal / Actual Gates|O1 X|O|formal 和 actual 配對，檢查 frameSites 及重新附著|
|40|Time Observation|O2 X|O|timeObservation 綁定 send，正式 UI 新增重接刪除|
|41|Time Constraint|O2 X|O|timeConstraint 綁定 receive，保留 expression、unit|
|42|Duration Observation|O2 X|O|durationObservation 保存兩個事件|
|43|Duration Constraint|O2 X|O|durationConstraint 保存 lower、upper 和 ms|
|44|General Constraints|O3 X|X|附著目標與巢狀範圍，通用 PA 約束語法待驗|
|45|Explanatory Notes|O3 X|X|註解可指向時間與 gate，保護被引用目標|

限定修正後 Edge review.cjs 已通過含有效擴充的 operand ref 預覽、收合、展開、存檔及全新生成。inline 和 officialLibrary 亦通過。版本及測試總數見 [交接紀錄](REVIEW-RESUME.md) 文末。
